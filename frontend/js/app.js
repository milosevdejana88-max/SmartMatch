/*
 * Mnjenje – aplikacija (administracija, graditelj upitnika, analiza, izvoz i upitnik za ispitanike)
 */
{
  const S = window.Stats, M = window.Model;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = v => String(v === null || v === undefined ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const f2 = v => (v === null || v === undefined || isNaN(v)) ? "–" : Number(v).toFixed(2);
  const f3 = v => (v === null || v === undefined || isNaN(v)) ? "–" : Number(v).toFixed(3).replace(".", ",");
  const pFmt = p => p === null || p === undefined || isNaN(p) ? "–" : p < 0.001 ? "< 0,001" : p.toFixed(3).replace(".", ",");
  const num = v => (v === null || v === undefined || isNaN(v)) ? "–" : String(Number(v).toFixed(2)).replace(".", ",");
  const pct = v => isNaN(v) ? "–" : (v * 100).toFixed(1).replace(".", ",") + "%";
  const app = $("#app");
  const lc = t => { t = String(t || ""); return /^[A-ZČĆŽŠĐ][a-zčćžšđ]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t; };
  const VIEWS = ["pregled", "upitnik", "odgovori", "analiza", "izvestaj", "izvoz", "istrazivanja"];
  const state = { store: null, studies: [], study: null, responses: [], analysis: null, view: "pregled", draft: null, page: 0, settings: { B: 1000, perms: 5000 }, client: false, groupBy: null };

  // ---------- obaveštenja, dijalozi, preuzimanje ----------
  function toast(msg) { $$(".toast").forEach(x => x.remove()); const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3200); }
  function dialog(html, onReady) {
    const d = $("#dlg"); $("#dlgIn").innerHTML = html; if (!d.open) d.showModal(); if (onReady) onReady(d);
    return d;
  }
  function closeDialog() { const d = $("#dlg"); if (d.open) d.close(); }
  function confirmDlg(title, text, okLabel) {
    return new Promise(res => {
      dialog(`<h3>${esc(title)}</h3><p>${esc(text)}</p><div class="row end"><button id="dNo">Otkaži</button><button class="pri" id="dYes">${esc(okLabel || "Potvrdi")}</button></div>`);
      $("#dNo").onclick = () => { closeDialog(); res(false); }; $("#dYes").onclick = () => { closeDialog(); res(true); };
    });
  }
  async function download(filename, text, mime) {
    if (window.claude && window.claude.use) {
      try { const dl = await window.claude.use("downloads"); if (dl) { await dl.save({ filename, data: new Blob([text], { type: mime || "text/plain" }) }); return; } } catch (e) { /* pada na prikaz */ }
      showText(filename, text); return;
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: (mime || "text/plain") + ";charset=utf-8" }));
    a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function showText(title, text) {
    dialog(`<h3>${esc(title)}</h3><p class="mute">Preuzimanje nije dostupno u ovom prikazu. Kopirajte sadržaj:</p><textarea id="dTxt" style="min-height:260px;font-family:ui-monospace,monospace;font-size:13px">${esc(text)}</textarea><div class="row end" style="margin-top:12px"><button id="dCopy" class="sec">Kopiraj</button><button id="dClose">Zatvori</button></div>`);
    $("#dCopy").onclick = () => copy(text); $("#dClose").onclick = closeDialog;
  }
  async function copy(text) { try { await navigator.clipboard.writeText(text); toast("Kopirano."); } catch (e) { toast("Kopiranje nije dozvoljeno – označite tekst i kopirajte ručno."); } }

  // ---------- pokretanje i rutiranje ----------
  const syncHeader = () => document.documentElement.style.setProperty("--hh", ($("header.top").offsetHeight || 60) + "px");
  new ResizeObserver(syncHeader).observe($("header.top"));
  async function boot() {
    state.store = await MnjenjeStore.detectStore();
    $("#storeBadge").textContent = state.store.label;
    $("#studySelect").onchange = async e => { await selectStudy(e.target.value); render(); };
    window.addEventListener("hashchange", route);
    route();
  }
  async function route() {
    const h = location.hash.replace(/^#\/?/, "");
    if (h.startsWith("klijent-")) return renderClient(h.slice(8));
    if (h.startsWith("anketa-")) return renderSurvey(h.slice(7));
    document.body.classList.remove("survey", "client"); if (state.client) { state.client = false; state.study = null; state.studies = []; state.analysis = null; }
    state.view = VIEWS.includes(h) ? h : "pregled";
    $$("nav.tabs a").forEach(a => a.setAttribute("aria-current", a.dataset.view === state.view ? "page" : "false"));
    if (!(await state.store.checkAuth())) return renderLogin();
    if (!state.studies.length || !state.study) await loadStudies();
    render();
  }
  async function loadStudies() {
    state.studies = await state.store.listStudies();
    let last = null; try { last = localStorage.getItem("mnjenje_last"); } catch (e) {}
    const pick = state.studies.find(s => s.id === last) || state.studies[0];
    if (pick) await selectStudy(pick.id); else { state.study = null; state.responses = []; }
    fillSelect();
  }
  function fillSelect() {
    const sel = $("#studySelect");
    sel.innerHTML = state.studies.length ? state.studies.map(s => `<option value="${esc(s.id)}">${esc(s.name)}${s.demo ? " (demo)" : ""}</option>`).join("") : `<option>Nema istraživanja</option>`;
    if (state.study) sel.value = state.study.id;
  }
  async function selectStudy(id) {
    state.study = await state.store.getStudy(id); state.analysis = null; state.draft = null; state.page = 0;
    state.responses = state.study ? await state.store.listResponses(state.study) : [];
    try { localStorage.setItem("mnjenje_last", id); } catch (e) {}
  }
  async function refreshResponses() { state.responses = await state.store.listResponses(state.study); state.analysis = null; }
  function countUp() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    $$(".kpi b").forEach(el => {
      const txt = el.textContent, m = txt.match(/^(\d+(?:,\d+)?)/); if (!m) return;
      const end = parseFloat(m[1].replace(",", ".")), dec = (m[1].split(",")[1] || "").length, rest = txt.slice(m[1].length), t0 = performance.now();
      const step = now => { const k = Math.min(1, (now - t0) / 1100), e = 1 - (1 - k) ** 3; el.textContent = (end * e).toFixed(dec).replace(".", ",") + rest; if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }
  function render() {
    const fn = { pregled: viewPregled, upitnik: viewUpitnik, odgovori: viewOdgovori, analiza: viewAnaliza, izvestaj: viewIzvestaj, izvoz: viewIzvoz, istrazivanja: viewIstrazivanja }[state.view];
    if (!state.study && state.view !== "istrazivanja") return viewEmpty();
    app.classList.remove("enter"); void app.offsetWidth; app.classList.add("enter"); clearTimeout(render._t); render._t = setTimeout(() => app.classList.remove("enter"), 1600);
    fn(); window.scrollTo(0, 0); countUp();
  }

  function renderLogin() {
    app.innerHTML = `<div class="grid g2" style="align-items:center;padding-top:30px"><div><h1>Prijava istraživača</h1><p class="mute">Administracija je zaštićena lozinkom koju ste postavili u promenljivoj okruženja <code>MNJENJE_ADMIN_PASSWORD</code>. Ispitanici ne vide ovaj deo – oni dobijaju samo link ka upitniku.</p></div>
      <form class="card" id="loginForm"><label class="f" for="pw">Lozinka</label><input type="password" id="pw" autocomplete="current-password" required><div class="err" id="loginErr"></div><div class="row end" style="margin-top:14px"><button class="pri" type="submit">Prijavi se</button></div></form></div>`;
    $("#loginForm").onsubmit = async e => { e.preventDefault(); try { await state.store.login($("#pw").value); route(); } catch (err) { $("#loginErr").textContent = "Pogrešna lozinka."; } };
  }

  // ---------- kreiranje istraživanja ----------
  async function createStudy(kind) {
    const st = kind === "blank" ? M.blankStudy() : M.sponsorshipTemplate();
    if (kind === "demo") { st.name = "Demo: efikasnost sponzorstva (650 sintetičkih odgovora)"; st.demo = true; st.demoN = 650; st.demoSeed = 4242; st.status = "closed"; }
    await state.store.saveStudy(st); state.studies = await state.store.listStudies(); await selectStudy(st.id); fillSelect();
    location.hash = kind === "demo" ? "#analiza" : "#upitnik"; if (location.hash === "#" + state.view) render();
    toast(kind === "demo" ? "Demo istraživanje je spremno – pokrenite analizu." : "Istraživanje je napravljeno.");
  }
  const heroArt = `<svg class="art" viewBox="0 0 520 380" role="img" aria-label="Ilustracija: od upitnika do modela">
    <rect x="14" y="44" width="180" height="264" rx="20" fill="#fff"/>
    <rect x="34" y="62" width="90" height="10" rx="5" fill="#12323d"/>
    ${[0, 1, 2, 3, 4].map(i => `<rect x="34" y="${92 + i * 42}" width="${120 - i * 12}" height="7" rx="3.5" fill="#dbe3e7"/>${[0, 1, 2, 3, 4].map(j => `<circle ${j === (i + 2) % 5 ? 'class="pp" style="animation-delay:' + (i * 0.35) + 's"' : ""} cx="${42 + j * 28}" cy="${113 + i * 42}" r="8" fill="${j === (i + 2) % 5 ? "#0f6e78" : "#e9eef0"}"/>`).join("")}`).join("")}
    <path class="flowline" d="M200 176 C236 176 240 112 274 112" stroke="#f2b880" stroke-width="3.5" fill="none"/><path class="flowline" d="M200 176 C236 176 240 236 274 236" stroke="#f2b880" stroke-width="3.5" fill="none"/>
    <rect x="274" y="88" width="104" height="48" rx="24" fill="#8fd3d9"/><text x="326" y="118" text-anchor="middle" fill="#08393f" font-weight="800" font-size="17">Svest</text>
    <rect x="274" y="212" width="104" height="48" rx="24" fill="#8fd3d9"/><text x="326" y="242" text-anchor="middle" fill="#08393f" font-weight="800" font-size="17">Stav</text>
    <path class="flowline" d="M378 112 C410 112 410 170 426 174 M378 236 C410 236 410 178 426 174" stroke="#fff" stroke-width="3.5" fill="none"/>
    <rect x="426" y="148" width="90" height="52" rx="26" fill="#f2b880"/><text x="471" y="180" text-anchor="middle" fill="#12323d" font-weight="800" font-size="16">Namera</text>
    <path d="M276 340 L276 296 L310 296 L310 318 L344 318 L344 304 L392 304 L392 340 Z" fill="rgba(242,184,128,.25)"/><path d="M276 296 L310 296 L310 318 L344 318 L344 304 L392 304" stroke="#f2b880" stroke-width="3" fill="none"/>
    <text x="402" y="330" fill="rgba(255,255,255,.8)" font-size="14" font-weight="600">plafon (NCA)</text></svg>`;
  const flowIcons = [
    `<svg viewBox="0 0 54 54"><rect x="8" y="6" width="38" height="42" rx="8" fill="var(--teal)"/><rect x="15" y="16" width="24" height="4" rx="2" fill="#fff"/><rect x="15" y="25" width="18" height="4" rx="2" fill="#fff" opacity=".7"/><rect x="15" y="34" width="21" height="4" rx="2" fill="#fff" opacity=".7"/></svg>`,
    `<svg viewBox="0 0 54 54"><ellipse cx="27" cy="14" rx="18" ry="7" fill="var(--claret)"/><path d="M9 14v24c0 4 8 7 18 7s18-3 18-7V14" fill="var(--claret)" opacity=".75"/><ellipse cx="27" cy="26" rx="18" ry="7" fill="none" stroke="#fff" stroke-width="2" opacity=".6"/></svg>`,
    `<svg viewBox="0 0 54 54"><rect x="8" y="30" width="8" height="16" rx="2" fill="var(--teal)"/><rect x="21" y="20" width="8" height="26" rx="2" fill="var(--claret)"/><rect x="34" y="10" width="8" height="36" rx="2" fill="var(--teal)"/><path d="M6 24 L22 14 L32 18 L48 6" stroke="var(--ink)" stroke-width="2.5" fill="none"/></svg>`];
  function viewEmpty() {
    app.innerHTML = `<section class="hero"><div class="empty"><div><h1>Saznajte šta javnost <em>zaista</em> misli</h1>
      <p class="lead">Napravite upitnik, prikupite odgovore u integrisanu bazu i odmah dobijte stručnu analizu: pouzdanost skala, model putanja, indirektne efekte i uska grla (NCA).</p>
      <div class="row" style="margin-top:22px"><button class="pri" id="cTpl">Novo istraživanje iz šablona</button><button class="sec" id="cDemo">Pogledaj demo sa 650 odgovora</button><button id="cBlank">Prazno istraživanje</button></div>
      <div class="ticker"><span>Likertove skale</span><span>Prepoznavanje i prisećanje brendova</span><span>Bootstrap</span><span>NCA uska grla</span><span>R skripta za lavaan</span></div></div>
      <div>${heroArt}</div></div></section>
      <div class="flow">
        <div class="st">${flowIcons[0]}<b>Napravite upitnik</b><span class="mute">Gotov šablon modela efikasnosti sponzorstva ili sopstveni konstrukti i hipoteze.</span></div>
        <div class="st">${flowIcons[1]}<b>Prikupite odgovore</b><span class="mute">Link za ispitanike, prilagođen telefonu. Svaki odgovor odmah ide u bazu.</span></div>
        <div class="st">${flowIcons[2]}<b>Pročitajte nalaze</b><span class="mute">Ko pokreće stav, gde pucaju konverzije i šta je preduslov za nameru kupovine.</span></div>
      </div>
      <p class="hint" style="margin-top:16px">Šablon sadrži model efikasnosti sponzorstva sportskog događaja: uključenost, izloženost, uticaj influensera, prisustvo na mrežama, stav i namera kupovine, uz mere prepoznavanja i prisećanja. Sve se može menjati.</p>`;
    $("#cTpl").onclick = () => createStudy("template"); $("#cBlank").onclick = () => createStudy("blank"); $("#cDemo").onclick = () => createStudy("demo");
  }

  // ---------- PREGLED ----------
  function scored() { return state.responses.map(r => ({ r, s: M.scoreResponse(state.study, r) })); }
  function qsplit() { return M.qualitySplit(state.study, state.responses); }
  function cleanResponses() { return qsplit().kept; }
  function qrSvg(text, size) {
    if (!window.qrcode) return "";
    const q = window.qrcode(0, "M"); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }).replace("<svg ", `<svg width="${size}" height="${size}" role="img" aria-label="QR kod" `);
  }
  const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
  function bars(items, opts) {
    opts = opts || {}; const max = opts.max || Math.max(1, ...items.map(i => i.v));
    return `<div class="bars">${items.map(i => `<div class="bar ${i.c ? "c" : ""}"><span title="${esc(i.l)}">${esc(i.l)}</span><span class="t"><i style="width:${Math.max(0, Math.min(100, i.v / max * 100))}%"></i></span><span class="v">${esc(opts.fmt ? opts.fmt(i.v) : i.v)}</span></div>`).join("")}</div>`;
  }
  function viewPregled() {
    const st = state.study, sc = scored(), ds = M.buildDataset(st, cleanResponses()), n = state.responses.length;
    const aw = st.awareness && st.awareness.enabled, nSp = aw ? st.awareness.recognition.filter(b => b.sponsor).length : 0;
    const avgDur = S.mean(state.responses.map(r => r.durationSec || 0).filter(Boolean)) / 60;
    let finding = "Prikupite prve odgovore da biste videli nalaze.";
    if (ds.n > 30 && st.paths.length) {
      const fit = S.fitPathModel(ds.data, st.paths), sig = fit.coefs.filter(c => c.p < 0.05).sort((a, b) => Math.abs(b.beta) - Math.abs(a.beta));
      if (sig.length) finding = `${M.varName(st, sig[0].from)} najjače je povezan sa ishodom „${M.varName(st, sig[0].to)}“ (β = ${num(sig[0].beta)})`;
    }
    const kpis = [{ v: n, l: "ukupno odgovora" }, { v: ds.n, l: "ulazi u analizu posle kontrole kvaliteta" }, { v: isNaN(avgDur) ? "–" : num(avgDur), l: "min prosečno trajanje" }];
    if (aw) {
      const rec = sc.map(x => x.s.REC), rcl = sc.map(x => x.s.RCL);
      kpis.push({ v: n ? num(S.mean(rec)) + " / " + nSp : "–", l: "prosečno prepoznatih sponzora", acc: 1 });
      kpis.push({ v: n ? num(S.mean(rcl)) + " / " + st.awareness.recall.length : "–", l: "prosečno potpomognuto prisećanje", acc: 1 });
      kpis.push({ v: n ? pct(rcl.filter(v => v > 0).length / n) : "–", l: "se seća bar jednog sponzora" });
    }
    // trajanje popunjavanja
    const durs = state.responses.map(r => Number(r.durationSec)).filter(v => v > 0);
    const durB = [["do 5 min", 0, 300], ["5–8 min", 300, 480], ["8–10 min", 480, 600], ["preko 10 min", 600, Infinity]].map(([l, a, b]) => ({ l, v: durs.length ? durs.filter(v => v >= a && v < b).length / durs.length : 0 }));
    const demoCards = st.demographics.slice(0, 3).map(d => {
      const cnt = d.options.map(o => ({ l: o, v: state.responses.filter(r => r.demo && r.demo[d.id] === o).length }));
      return `<div class="card"><h3>${esc(d.label)}</h3>${n ? bars(cnt.map(c => ({ l: c.l, v: c.v / n })), { max: 1, fmt: pct }) : `<p class="mute">Još nema odgovora.</p>`}</div>`;
    }).join("");
    const tp = (st.touchpoints || []).map((t, i) => ({ l: t, v: n ? state.responses.filter(r => (r.touchpoints || []).includes(i)).length / n : 0 }));
    let brandCard = "";
    if (aw) {
      const recB = st.awareness.recognition.map((b, i) => ({ l: b.name + (b.sponsor ? "" : " (distraktor)"), v: n ? state.responses.filter(r => (r.recognition || []).includes(i)).length / n : 0, c: !b.sponsor }));
      const rclB = st.awareness.recall.map((q, i) => ({ l: q.answers[0], v: n ? state.responses.filter(r => M.recallMatch((r.recall || [])[i], q.answers)).length / n : 0 }));
      brandCard = `<div class="card"><h3>Prepoznavanje po brendu</h3><p class="hint">Udeo ispitanika koji su označili brend na listi. Bordo su distraktori – ako su visoki, ispitanici pogađaju.</p>${bars(recB, { max: 1, fmt: pct })}</div>
        <div class="card"><h3>Potpomognuto prisećanje po kategoriji</h3><p class="hint">Udeo ispitanika koji su tačno naveli brend uz zadatu kategoriju.</p>${bars(rclB, { max: 1, fmt: pct })}</div>`;
    }
    app.innerHTML = `<section class="band"><p class="mute" style="margin-bottom:6px">${esc(st.name)} · ${st.status === "open" ? "upitnik je otvoren" : "upitnik je zatvoren"}${st.demo ? " · sintetički demo podaci" : ""}</p>
      <h1 style="max-width:30ch">${esc(finding)}</h1>
      <div class="grid g3" style="margin-top:22px">${kpis.map(k => `<div class="kpi ${k.acc ? "acc" : ""}"><b>${esc(k.v)}</b><span>${esc(k.l)}</span></div>`).join("")}</div></section>
      <div class="grid g2">
        <div class="card"><h3>Trajanje popunjavanja</h3>${durs.length ? bars(durB, { max: 1, fmt: pct }) : `<p class="mute">Još nema odgovora. Podelite link ka upitniku iz kartice Upitnik.</p>`}</div>
        ${tp.length ? `<div class="card"><h3>Gde su ispitanici videli logotipe</h3>${bars(tp, { max: 1, fmt: pct })}</div>` : ""}
        ${brandCard}${demoCards}
      </div>`;
  }

  // ---------- UPITNIK (graditelj) ----------
  function draft() { if (!state.draft) state.draft = JSON.parse(JSON.stringify(state.study)); return state.draft; }
  function viewUpitnik() {
    const d = draft(), vars = M.modelVariables(d), link = state.store.surveyUrl(d.id), hasResp = state.responses.some(r => !r.synthetic);
    const recallTxt = d.awareness.recall.map(q => q.cue + " = " + q.answers.join(" | ")).join("\n");
    const spTxt = d.awareness.recognition.filter(b => b.sponsor).map(b => b.name).join("\n"), diTxt = d.awareness.recognition.filter(b => !b.sponsor).map(b => b.name).join("\n");
    const demTxt = d.demographics.map(x => x.label + ": " + x.options.join("; ")).join("\n"), qc = M.qualityCfg(d);
    app.innerHTML = `<section class="band"><div class="row" style="justify-content:space-between;align-items:flex-end">
        <div><h1>Upitnik</h1><p class="mute" style="max-width:62ch">Definišite pitanja, mere svesti o brendovima i hipoteze modela. Ispitanici vide pitanja redom: demografija → prediktori → prisećanje → prepoznavanje → dodirne tačke → ishodi.</p></div>
        <div class="row"><button id="openSv">Pogledaj kao ispitanik</button><button class="pri" id="saveSt">Sačuvaj izmene</button></div></div>
        <div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between;align-items:center"><div style="flex:1;min-width:240px"><b>Link za ispitanike</b><div class="mute" style="overflow-wrap:anywhere">${esc(link)}</div>
          <div class="row" style="margin-top:10px"><button class="sec" id="copyLink">Kopiraj link</button>${state.store.canPublicSurvey ? `<button id="dlQr">Preuzmi QR kod (SVG)</button>` : ""}</div>${state.store.canPublicSurvey ? `<p class="hint" style="margin:8px 0 0">QR kod se štampa na plakatima, majicama i letcima na događaju – skeniranjem se otvara anketa.</p>` : ""}</div>
          ${state.store.canPublicSurvey ? `<div class="qr">${qrSvg(link, 132)}</div>` : ""}</div>
        ${state.store.canPublicSurvey ? "" : `<p class="hint" style="margin-top:8px">U ovoj radnoj verziji upitnik mogu da popune samo osobe sa pristupom ovoj stranici. Za javno anketiranje postavite isporučeni kod na server – tada link radi za svakoga.</p>`}</div></section>
      ${hasResp ? `<div class="notice w">Ovo istraživanje već ima odgovore. Ne menjajte redosled i broj stavki postojećih konstrukata – stari odgovori se vezuju za pozicije stavki.</div>` : ""}
      <div class="grid g2">
        <div class="card"><h3>Osnovni podaci</h3>
          <label class="f" for="stName">Naziv istraživanja</label><input type="text" id="stName" value="${esc(d.name)}">
          <label class="f" for="stDesc">Opis (vidi ga samo istraživač)</label><textarea id="stDesc" style="min-height:70px">${esc(d.description)}</textarea>
          <label class="f" for="stIntro">Uvodni tekst za ispitanike</label><textarea id="stIntro" style="min-height:80px">${esc(d.intro)}</textarea>
          <label class="f" for="stThanks">Poruka zahvalnosti</label><input type="text" id="stThanks" value="${esc(d.thanks)}">
          <label class="f" for="stStatus">Status</label><select class="f" id="stStatus"><option value="open" ${d.status === "open" ? "selected" : ""}>Otvoren – prima odgovore</option><option value="closed" ${d.status !== "open" ? "selected" : ""}>Zatvoren</option></select></div>
        <div class="card"><h3>Skala i demografija</h3>
          <label class="f" for="stScale">Oznake Likertove skale (jedna po redu, 5 ili 7)</label><textarea id="stScale" style="min-height:120px">${esc(d.scale.labels.join("\n"))}</textarea>
          <label class="f" for="stDem">Demografska pitanja</label><textarea id="stDem" style="min-height:150px">${esc(demTxt)}</textarea><p class="hint">Format: <code>Pitanje: opcija 1; opcija 2; opcija 3</code></p></div>
      </div>
      <div class="section"><h2>Konstrukti</h2><p class="mute">Latentne promenljive merene višestavkovnim Likertovim skalama. Uloga određuje gde se pitanja pojavljuju: prediktori pre mera svesti, ishodi posle njih (smanjuje pristrasnost zajedničkog metoda).</p>
        <div id="cList">${d.constructs.map((c, i) => constructHtml(c, i)).join("")}</div>
        <button id="addC">Dodaj konstrukt</button></div>
      <div class="section"><h2>Svest o brendovima</h2><p class="mute">Potpomognuto prisećanje (uz kategoriju) i prepoznavanje (sa liste sa distraktorima). Skorovi su brojevi tačnih odgovora.</p>
        <label class="opt" style="max-width:420px"><input type="checkbox" id="awOn" ${d.awareness.enabled ? "checked" : ""}> Uključi mere prepoznavanja i prisećanja</label>
        <div class="grid g3" style="margin-top:12px">
          <div><label class="f" for="awRecall">Prisećanje: kategorija = tačan odgovor</label><textarea id="awRecall" style="min-height:220px">${esc(recallTxt)}</textarea><p class="hint">Više prihvatljivih odgovora razdvojite znakom |. Sistem prepoznaje i manje greške u kucanju.</p></div>
          <div><label class="f" for="awSp">Prepoznavanje: sponzori</label><textarea id="awSp" style="min-height:220px">${esc(spTxt)}</textarea></div>
          <div><label class="f" for="awDi">Prepoznavanje: distraktori</label><textarea id="awDi" style="min-height:220px">${esc(diTxt)}</textarea><p class="hint">Brendovi bez veze sa događajem; mere pogađanje.</p></div>
        </div>
        <label class="f" for="tps">Dodirne tačke (gde su ispitanici mogli da vide logotipe)</label><textarea id="tps" style="min-height:110px">${esc((d.touchpoints || []).join("\n"))}</textarea></div>
      <div class="section"><h2>Kontrola kvaliteta odgovora</h2><p class="mute">Aplikacija označava nepouzdane odgovore: prebrzo popunjavanje, isti odgovor na svim tvrdnjama i pogrešan odgovor na kontrolno pitanje pažnje. Označeni odgovori se mogu automatski isključiti iz analize.</p>
        <div class="grid g3"><label class="opt"><input type="checkbox" id="qAttn" ${qc.attention ? "checked" : ""}> Kontrolno pitanje pažnje u upitniku</label>
          <div><label class="f" for="qMin">Najkraće prihvatljivo trajanje (sekundi)</label><input type="number" id="qMin" min="10" max="3600" value="${esc(qc.minSec)}"></div>
          <label class="opt"><input type="checkbox" id="qExcl" ${qc.exclude ? "checked" : ""}> Isključi označene odgovore iz analize</label></div>
        <p class="hint">Kontrolno pitanje glasi „${esc(M.ATTN_TEXT)}“ i pojavljuje se među tvrdnjama prvog prediktora.</p></div>
      <div class="section"><h2>Hipoteze modela</h2><p class="mute">Svaki red je jedna putanja (prediktor → ishod). Na osnovu ovoga se računaju model, indirektni efekti i NCA.</p>
        <div id="pList">${d.paths.map((p, i) => pathHtml(p, i, vars)).join("")}</div><button id="addP">Dodaj putanju</button></div>
      <div class="row end section"><button class="pri" id="saveSt2">Sačuvaj izmene</button></div>`;
    bindBuilder();
  }
  function constructHtml(c, i) {
    return `<div class="construct" data-i="${i}"><div class="hd">
      <div><label class="f" for="cc${i}">Šifra</label><input type="text" id="cc${i}" data-k="code" value="${esc(c.code)}" maxlength="8"></div>
      <div><label class="f" for="cn${i}">Naziv</label><input type="text" id="cn${i}" data-k="name" value="${esc(c.name)}"></div>
      <div><label class="f" for="cr${i}">Uloga</label><select class="f" id="cr${i}" data-k="role"><option value="predictor" ${c.role === "predictor" ? "selected" : ""}>Prediktor</option><option value="outcome" ${c.role === "outcome" ? "selected" : ""}>Ishod</option></select></div>
      <button class="ghost danger" data-del="${i}" aria-label="Ukloni konstrukt ${esc(c.code)}">Ukloni</button></div>
      <label class="f" for="ci${i}">Stavke (jedna tvrdnja po redu)</label><textarea id="ci${i}" data-k="items" rows="${Math.max(4, c.items.length + 1)}" style="min-height:0">${esc(c.items.join("\n"))}</textarea></div>`;
  }
  function pathHtml(p, i, vars) {
    const opt = sel => vars.map(v => `<option value="${esc(v.code)}" ${v.code === sel ? "selected" : ""}>${esc(v.code)} – ${esc(v.name)}</option>`).join("");
    return `<div class="pathrow" data-i="${i}"><select class="f" id="pf${i}" aria-label="Prediktor">${opt(p.from)}</select><span aria-hidden="true">→</span><select class="f" id="pt${i}" aria-label="Ishod">${opt(p.to)}</select><input type="text" id="pl${i}" value="${esc(p.label || "")}" placeholder="H1" aria-label="Oznaka hipoteze"><button class="ghost danger" data-pdel="${i}" aria-label="Ukloni putanju">✕</button></div>`;
  }
  function readBuilder() {
    const d = draft(), lines = id => $("#" + id).value.split("\n").map(s => s.trim()).filter(Boolean);
    d.name = $("#stName").value.trim() || "Bez naziva"; d.description = $("#stDesc").value; d.intro = $("#stIntro").value; d.thanks = $("#stThanks").value; d.status = $("#stStatus").value;
    const labels = lines("stScale"); d.scale = { points: labels.length, labels };
    d.demographics = lines("stDem").map((l, i) => { const k = l.indexOf(":"); const label = (k > 0 ? l.slice(0, k) : l).trim(); const opts = (k > 0 ? l.slice(k + 1) : "").split(";").map(s => s.trim()).filter(Boolean); const id = M.norm(label).slice(0, 20) || "d" + i; return { id, label, options: opts }; });
    d.constructs = $$("#cList .construct").map(el => ({ code: $("[data-k=code]", el).value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""), name: $("[data-k=name]", el).value.trim(), role: $("[data-k=role]", el).value, items: $("[data-k=items]", el).value.split("\n").map(s => s.trim()).filter(Boolean) }));
    d.awareness = { enabled: $("#awOn").checked, recall: lines("awRecall").map(l => { const k = l.indexOf("="); return { cue: (k > 0 ? l.slice(0, k) : l).trim(), answers: (k > 0 ? l.slice(k + 1) : "").split("|").map(s => s.trim()).filter(Boolean) }; }).filter(q => q.answers.length), recognition: lines("awSp").map(n => ({ name: n, sponsor: true })).concat(lines("awDi").map(n => ({ name: n, sponsor: false }))) };
    d.touchpoints = lines("tps");
    d.quality = { minSec: Math.min(3600, Math.max(10, Math.round(Number($("#qMin").value)) || 120)), attention: $("#qAttn").checked, exclude: $("#qExcl").checked };
    d.paths = $$("#pList .pathrow").map(el => { const i = el.dataset.i; return { from: $("#pf" + i).value, to: $("#pt" + i).value, label: $("#pl" + i).value.trim() }; });
    return d;
  }
  function validate(d) {
    const errs = [], codes = d.constructs.map(c => c.code), reserved = ["REC", "RCL", "TP", "FA"];
    d.constructs.forEach((c, i) => { if (!c.code) errs.push(`Konstrukt ${i + 1} nema šifru.`); if (reserved.includes(c.code)) errs.push(`Šifra ${c.code} je rezervisana.`); if (c.items.length < 1) errs.push(`Konstrukt ${c.code} nema stavki.`); });
    if (new Set(codes).size !== codes.length) errs.push("Šifre konstrukata moraju biti jedinstvene.");
    if (d.scale.points < 3 || d.scale.points > 10) errs.push("Skala mora imati između 3 i 10 oznaka.");
    const vars = M.modelVariables(d).map(v => v.code);
    d.paths.forEach(p => { if (!vars.includes(p.from) || !vars.includes(p.to)) errs.push(`Putanja ${p.from} → ${p.to} koristi nepostojeću promenljivu.`); if (p.from === p.to) errs.push(`Putanja ${p.from} → ${p.to} vodi u samu sebe.`); });
    if (d.awareness.enabled && !d.awareness.recognition.some(b => b.sponsor)) errs.push("Uključene su mere svesti, ali nema nijednog sponzora.");
    return errs;
  }
  function bindBuilder() {
    const rerender = () => { readBuilder(); viewUpitnik(); };
    $("#addC").onclick = () => { readBuilder(); state.draft.constructs.push({ code: "K" + (state.draft.constructs.length + 1), name: "Novi konstrukt", role: "predictor", items: ["Prva tvrdnja.", "Druga tvrdnja.", "Treća tvrdnja."] }); viewUpitnik(); };
    $("#addP").onclick = () => { readBuilder(); const v = M.modelVariables(state.draft); state.draft.paths.push({ from: v[0] ? v[0].code : "", to: v[1] ? v[1].code : "", label: "H" + (state.draft.paths.length + 1) }); viewUpitnik(); };
    $$("[data-del]").forEach(b => b.onclick = () => { readBuilder(); state.draft.constructs.splice(+b.dataset.del, 1); viewUpitnik(); });
    $$("[data-pdel]").forEach(b => b.onclick = () => { readBuilder(); state.draft.paths.splice(+b.dataset.pdel, 1); viewUpitnik(); });
    $$("#cList [data-k=code], #awOn, #awSp, #awDi, #tps").forEach(el => el.addEventListener("change", rerender));
    const save = async () => {
      const d = readBuilder(), errs = validate(d);
      if (errs.length) return dialog(`<h3>Proverite upitnik</h3><ul>${errs.map(e => `<li>${esc(e)}</li>`).join("")}</ul><div class="row end"><button id="dOk">U redu</button></div>`, () => $("#dOk").onclick = closeDialog);
      await state.store.saveStudy(d); state.study = JSON.parse(JSON.stringify(d)); state.draft = null; state.analysis = null;
      state.studies = await state.store.listStudies(); fillSelect(); await refreshResponses(); toast("Upitnik je sačuvan."); viewUpitnik();
    };
    $("#saveSt").onclick = save; $("#saveSt2").onclick = save;
    $("#copyLink").onclick = () => copy(state.store.surveyUrl(state.study.id));
    if ($("#dlQr")) $("#dlQr").onclick = () => download(fileBase() + "-qr-kod.svg", qrSvg(state.store.surveyUrl(state.study.id), 600).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '), "image/svg+xml");
    $("#openSv").onclick = () => { location.hash = "#anketa-" + state.study.id; };
  }

  // ---------- ODGOVORI ----------
  function viewOdgovori() {
    const st = state.study, all = scored().slice().reverse(), per = 50, pages = Math.max(1, Math.ceil(all.length / per));
    state.page = Math.min(state.page, pages - 1); const rows = all.slice(state.page * per, state.page * per + per);
    const dem = st.demographics.slice(0, 2), cols = M.modelVariables(st);
    const synth = state.responses.filter(r => r.synthetic).length, qs = qsplit(), qlab = { brzo: "prebrzo", isto: "isti odgovori", paznja: "kontrolno pitanje" };
    const qCard = state.responses.length ? `<div class="card qcard"><div class="row" style="justify-content:space-between;align-items:center"><div style="flex:1;min-width:260px"><h3 style="margin:0 0 4px">Kontrola kvaliteta</h3><p class="mute" style="margin:0">${qs.flagged.length} od ${state.responses.length} odgovora označeno je kao nepouzdano: prebrzo popunjavanje (ispod ${qs.cfg.minSec} s) ${qs.counts.brzo} · isti odgovor na svim tvrdnjama ${qs.counts.isto} · netačno kontrolno pitanje ${qs.counts.paznja}. ${qs.cfg.exclude ? `Isključeni su iz analize; u analizu ulazi ${qs.kept.length} odgovora.` : "Trenutno ulaze u analizu."}</p></div><button class="${qs.cfg.exclude ? "" : "pri"}" id="qToggle">${qs.cfg.exclude ? "Uključi ih u analizu" : "Isključi ih iz analize"}</button></div></div>` : "";
    app.innerHTML = `<section class="band"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><h1>Odgovori</h1>
      <p class="mute">${state.responses.length} odgovora u bazi${synth ? `, od toga ${synth} sintetičkih (demo)` : ""}. Skorovi konstrukata su proseci stavki.</p></div>
      <div class="row"><label class="btn" for="csvIn">Uvezi CSV</label><input type="file" id="csvIn" accept=".csv,text/csv" hidden><button id="tplCsv">Prazan CSV šablon</button><button class="sec" id="expCsv">Izvezi CSV</button></div></div></section>
      ${qCard}
      ${state.responses.length ? `<div class="scroll card" style="padding:0"><table class="stack"><thead><tr><th class="num">Br.</th>${dem.map(d => `<th>${esc(d.label)}</th>`).join("")}${cols.map(c => `<th class="num" title="${esc(c.name)}">${esc(c.code)}</th>`).join("")}<th>Kvalitet</th><th></th></tr></thead><tbody>
      ${rows.map(({ r, s }, i) => { const fl = M.qualityFlags(st, r); return `<tr class="${fl.length ? "flag" : ""}"><td class="num">${state.page * per + i + 1}${r.synthetic ? ` <span class="pill n">demo</span>` : ""}</td>${dem.map(d => `<td>${esc((r.demo || {})[d.id] || "")}</td>`).join("")}${cols.map(c => `<td class="num">${esc(s[c.code] === null || s[c.code] === undefined ? "–" : (Number.isInteger(s[c.code]) ? s[c.code] : num(s[c.code])))}</td>`).join("")}<td>${fl.length ? fl.map(f => `<span class="pill no">${esc(qlab[f])}</span>`).join(" ") : `<span class="pill ok">u redu</span>`}</td><td>${r.synthetic ? "" : `<button class="ghost danger" data-rdel="${esc(r.id)}">Obriši</button>`}</td></tr>`; }).join("")}
      </tbody></table></div>
      <div class="row" style="justify-content:space-between;margin-top:12px"><span class="mute">Strana ${state.page + 1} od ${pages}</span><div class="row"><button id="pgPrev" ${state.page === 0 ? "disabled" : ""}>Prethodna</button><button id="pgNext" ${state.page >= pages - 1 ? "disabled" : ""}>Sledeća</button></div></div>`
      : `<div class="card"><h3>Još nema odgovora</h3><p>Podelite link iz kartice Upitnik, popunite upitnik sami da proverite tok, ili uvezite postojeće podatke iz CSV fajla (npr. iz Google Forms, prilagođene šablonu).</p></div>`}`;
    $("#expCsv").onclick = () => download(fileBase() + "-odgovori.csv", toCsv(st, state.responses), "text/csv");
    $("#tplCsv").onclick = () => download(fileBase() + "-sablon.csv", toCsv(st, []), "text/csv");
    $("#csvIn").onchange = e => importCsv(e.target.files[0]);
    if ($("#qToggle")) $("#qToggle").onclick = async () => { state.study.quality = { ...M.qualityCfg(st), exclude: !qs.cfg.exclude }; await state.store.saveStudy(state.study); state.analysis = null; viewOdgovori(); toast(state.study.quality.exclude ? "Nepouzdani odgovori su isključeni iz analize." : "Svi odgovori ulaze u analizu."); };
    $$("[data-rdel]").forEach(b => b.onclick = async () => { if (await confirmDlg("Brisanje odgovora", "Odgovor će biti trajno obrisan iz baze.", "Obriši")) { await state.store.deleteResponse(st.id, b.dataset.rdel); await refreshResponses(); viewOdgovori(); toast("Odgovor je obrisan."); } });
    if ($("#pgPrev")) { $("#pgPrev").onclick = () => { state.page--; viewOdgovori(); }; $("#pgNext").onclick = () => { state.page++; viewOdgovori(); }; }
  }
  function fileBase() { return M.norm(state.study.name).slice(0, 40) || "istrazivanje"; }

  // ---------- CSV ----------
  function csvCell(v) { const s = String(v === null || v === undefined ? "" : v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function toCsv(st, list) {
    const vars = M.modelVariables(st).map(v => v.code), items = []; st.constructs.forEach(c => c.items.forEach((_, i) => items.push(c.code + "_" + (i + 1))));
    const aw = st.awareness && st.awareness.enabled;
    const head = ["id", "synthetic", "durationSec", "attn", "quality"].concat(st.demographics.map(d => "demo_" + d.id), items, aw ? st.awareness.recall.map((_, i) => "recall_" + (i + 1)) : [], aw ? ["recognition"] : [], st.touchpoints.length ? ["touchpoints"] : [], vars.map(v => "score_" + v));
    const rows = list.map(r => { const s = M.scoreResponse(st, r); return [r.id, r.synthetic ? 1 : 0, r.durationSec || "", r.attn === undefined || r.attn === null ? "" : r.attn, M.qualityFlags(st, r).join("|")].concat(st.demographics.map(d => (r.demo || {})[d.id] || ""), items.map(k => (r.items || {})[k] || ""), aw ? st.awareness.recall.map((_, i) => (r.recall || [])[i] || "") : [], aw ? [(r.recognition || []).map(i => st.awareness.recognition[i] ? st.awareness.recognition[i].name : "").join("|")] : [], st.touchpoints.length ? [(r.touchpoints || []).map(i => st.touchpoints[i]).join("|")] : [], vars.map(v => s[v] === null || s[v] === undefined ? "" : (Number.isInteger(s[v]) ? s[v] : s[v].toFixed(4)))); });
    return "\ufeff" + [head].concat(rows).map(r => r.map(csvCell).join(",")).join("\n");
  }
  function parseCsv(text) {
    text = text.replace(/^\ufeff/, ""); const delim = (text.split("\n")[0].match(/;/g) || []).length > (text.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true; else if (ch === delim) { row.push(cell); cell = ""; } else if (ch === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; } else cell += ch;
    }
    if (cell || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim() !== ""));
  }
  function csvToResponses(st, text) {
    const rows = parseCsv(text); if (rows.length < 2) throw new Error("CSV nema redova sa podacima.");
    const h = rows[0].map(s => s.trim()), ix = k => h.indexOf(k), out = [], aw = st.awareness && st.awareness.enabled;
    const items = []; st.constructs.forEach(c => c.items.forEach((_, i) => items.push(c.code + "_" + (i + 1))));
    const missing = items.filter(k => ix(k) < 0); if (missing.length === items.length) throw new Error("Nijedna kolona stavki (npr. " + items[0] + ") nije pronađena. Koristite CSV šablon.");
    for (const r of rows.slice(1)) {
      const g = k => ix(k) >= 0 ? (r[ix(k)] || "").trim() : "";
      const resp = { id: g("id") || M.uid("r-"), studyId: st.id, createdAt: g("createdAt") || new Date().toISOString(), demo: {}, items: {}, recall: [], recognition: [], touchpoints: [], durationSec: Number(g("durationSec")) || null };
      if (g("attn") !== "" && !isNaN(Number(g("attn")))) resp.attn = Number(g("attn"));
      st.demographics.forEach(d => resp.demo[d.id] = g("demo_" + d.id));
      items.forEach(k => { const v = Number(g(k).replace(",", ".")); if (v >= 1 && v <= st.scale.points) resp.items[k] = v; });
      if (aw) {
        resp.recall = st.awareness.recall.map((_, i) => g("recall_" + (i + 1)));
        const names = g("recognition").split("|").map(s => M.norm(s)).filter(Boolean);
        st.awareness.recognition.forEach((b, i) => { if (names.includes(M.norm(b.name))) resp.recognition.push(i); });
      }
      const tps = g("touchpoints").split("|").map(s => M.norm(s)).filter(Boolean); st.touchpoints.forEach((t, i) => { if (tps.includes(M.norm(t))) resp.touchpoints.push(i); });
      out.push(resp);
    }
    return out;
  }
  async function importCsv(file) {
    if (!file) return;
    try {
      const list = csvToResponses(state.study, await file.text());
      if (!(await confirmDlg("Uvoz odgovora", `Pronađeno je ${list.length} redova. Da li da ih dodam u bazu ovog istraživanja?`, "Uvezi"))) return;
      dialog(`<h3>Uvoz u toku</h3><div class="progress"><i id="impBar" style="width:0%"></i></div><p class="mute" id="impTxt" style="margin-top:8px">0 / ${list.length}</p>`);
      await state.store.importResponses(state.study.id, list, (n, t) => { const b = $("#impBar"); if (b) { b.style.width = (n / t * 100) + "%"; $("#impTxt").textContent = n + " / " + t; } });
      closeDialog(); await refreshResponses(); viewOdgovori(); toast(`Uvezeno ${list.length} odgovora.`);
    } catch (e) { closeDialog(); dialog(`<h3>Uvoz nije uspeo</h3><p>${esc(e.message)}</p><div class="row end"><button id="dOk">U redu</button></div>`, () => $("#dOk").onclick = closeDialog); }
  }

  // ---------- ANALIZA ----------
  function runAnalysis() {
    const st = state.study, qs = qsplit(), ds = M.buildDataset(st, qs.kept), out = { n: ds.n, excluded: ds.excluded, qExcluded: qs.cfg.exclude ? qs.excluded : 0, time: Date.now() };
    out.reliability = st.constructs.map(c => ({ code: c.code, name: c.name, k: c.items.length, ...(c.items.length > 1 ? S.reliability(c.items.map((_, i) => ds.itemCols[c.code + "_" + (i + 1)])) : { alpha: NaN, cr: NaN, ave: NaN }) }));
    out.desc = M.modelVariables(st).map(v => ({ code: v.code, name: v.name, ...S.describe(ds.data[v.code]) }));
    if (st.paths.length) {
      out.fit = S.fitPathModel(ds.data, st.paths);
      out.indirect = S.bootstrapIndirect(ds.data, st.paths, { B: state.settings.B, seed: 4242 });
      out.nca = st.paths.map(p => ({ ...p, ...S.nca(ds.data[p.from], ds.data[p.to], { permutations: state.settings.perms, seed: 99 }) }));
    }
    out.data = ds.data; out.ms = Date.now() - out.time; return out;
  }
  function viewAnaliza() {
    const st = state.study, ds = M.buildDataset(st, cleanResponses()), a = state.analysis;
    const ctrl = `<section class="band"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><h1>${a ? esc(headline(a)) : "Analiza modela"}</h1>
      <p class="mute" style="max-width:70ch">${a ? `Analizirano ${a.n} potpunih odgovora${a.excluded ? ` (${a.excluded} nepotpunih izostavljeno)` : ""}${a.qExcluded ? `; ${a.qExcluded} ${plural(a.qExcluded, "odgovor isključen", "odgovora isključena", "odgovora isključeno")} kontrolom kvaliteta` : ""}. Računanje je trajalo ${(a.ms / 1000).toFixed(1).replace(".", ",")} s.` : `Spremno za analizu: ${ds.n} potpunih odgovora. Preporučuje se najmanje 150–200 za stabilne procene.`}</p></div>
      <div class="row"><label class="badge" style="background:var(--card)" for="setB">Bootstrap</label><select class="f" id="setB" style="width:auto">${[500, 1000, 2000, 5000].map(v => `<option ${v === state.settings.B ? "selected" : ""}>${v}</option>`).join("")}</select>
      <label class="badge" style="background:var(--card)" for="setP">Permutacije (NCA)</label><select class="f" id="setP" style="width:auto">${[1000, 5000, 10000].map(v => `<option ${v === state.settings.perms ? "selected" : ""}>${v}</option>`).join("")}</select>
      <button class="pri" id="run" ${ds.n < 10 ? "disabled" : ""}>${a ? "Ponovi analizu" : "Pokreni analizu"}</button></div></div></section>`;
    if (!a) { app.innerHTML = ctrl + (ds.n < 10 ? `<div class="card"><h3>Premalo podataka</h3><p>Za analizu je potrebno najmanje 10 potpunih odgovora. Možete napraviti demo istraživanje u kartici „Sva istraživanja“ da biste videli kako izgleda izveštaj.</p></div>` : `<div class="card"><h3>Šta se računa</h3><ul><li>Pouzdanost i konvergentna validnost skala: Cronbach α, kompozitna pouzdanost (CR) i prosečna izdvojena varijansa (AVE).</li><li>Model putanja: standardizovani koeficijenti (β), p-vrednosti i R² za svaki ishod.</li><li>Indirektni efekti sa bootstrap 95% intervalima poverenja.</li><li>Analiza nužnih uslova (NCA): veličina efekta d (CE-FDH i CR-FDH), permutacioni test i tabela uskih grla.</li><li>Pregled hipoteza i automatski zaključci.</li></ul></div>`); bindRun(); return; }
    const vn = c => M.varName(st, c);
    const rel = `<div class="section"><h2>Pouzdanost i validnost skala</h2><p class="mute">Prag: α i CR ≥ 0,70; AVE ≥ 0,50. Opterećenja su iz prve glavne komponente svake skale.</p>
      <div class="scroll card" style="padding:0"><table class="stack"><thead><tr><th>Konstrukt</th><th class="num">Stavki</th><th class="num">α</th><th class="num">CR</th><th class="num">AVE</th><th>Ocena</th></tr></thead><tbody>
      ${a.reliability.map(r => { const ok = r.alpha >= 0.7 && r.cr >= 0.7 && r.ave >= 0.5; return `<tr><td><b>${esc(r.code)}</b> ${esc(r.name)}</td><td class="num">${r.k}</td><td class="num">${num(r.alpha)}</td><td class="num">${num(r.cr)}</td><td class="num">${num(r.ave)}</td><td>${r.k < 2 ? `<span class="pill n">jedna stavka</span>` : ok ? `<span class="pill ok">zadovoljava</span>` : `<span class="pill no">ispod praga</span>`}</td></tr>`; }).join("")}</tbody></table></div></div>`;
    let model = "";
    if (a.fit) {
      model = `<div class="section"><h2>Model putanja</h2><p class="mute">Puna linija: značajna putanja (p < 0,05); isprekidana: nije značajna. Brojevi su standardizovani koeficijenti β (tačne vrednosti po putanjama su u tabeli ispod); R² je ispod naziva ishoda.</p>
        <div class="card"><svg class="diagram" id="diag" role="img" aria-label="Dijagram modela putanja"></svg></div>
        <div class="scroll card" style="padding:0;margin-top:16px"><table class="stack"><thead><tr><th>Hipoteza</th><th>Putanja</th><th class="num">β</th><th class="num">b</th><th class="num">SE</th><th class="num">t</th><th class="num">p</th><th class="num">R² ishoda</th></tr></thead><tbody>
        ${a.fit.coefs.map(c => `<tr class="${c.p < 0.05 ? "hl" : ""}"><td>${esc(c.label)}</td><td>${esc(vn(c.from))} → ${esc(vn(c.to))}</td><td class="num"><b>${num(c.beta)}</b></td><td class="num">${f3(c.b)}</td><td class="num">${f3(c.se)}</td><td class="num">${num(c.t)}</td><td class="num">${pFmt(c.p)}</td><td class="num">${num(a.fit.equations[c.to].r2)}</td></tr>`).join("")}</tbody></table></div></div>`;
      model += `<div class="section"><h2>Indirektni efekti</h2><p class="mute">Zbir proizvoda koeficijenata duž svih posrednih putanja, sa percentilnim bootstrap 95% intervalom (${a.indirect[0] ? a.indirect[0].B : 0} uzoraka). Efekat je značajan ako interval ne obuhvata nulu.</p>
        <div class="card">${a.indirect.length ? `<div class="bars">${a.indirect.map(e => `<div class="bar ${e.significant ? "" : "m"}"><span>${esc(e.from)} → ${esc(e.to)}</span><span class="t"><i style="width:${Math.min(100, Math.abs(e.effect) / Math.max(0.05, ...a.indirect.map(x => Math.abs(x.effect))) * 100)}%"></i></span><span class="v">${num(e.effect)}</span></div><div class="hint" style="margin:-4px 0 4px">95% CI [${f3(e.ciLow)}, ${f3(e.ciHigh)}] · ${e.significant ? "značajan" : "nije značajan"}</div>`).join("")}</div>` : `<p class="mute">Model nema posrednih putanja.</p>`}</div></div>`;
      model += `<div class="section"><h2>Analiza nužnih uslova (NCA)</h2><p class="mute">Uslov je nužan ako je d ≥ 0,10 i permutacioni p < 0,05 (Dul, 2016). d meri koliki deo prostora opažanja je prazan iznad plafon-linije: visok ishod se ne javlja bez dovoljnog nivoa uslova.</p>
        <div class="scroll card" style="padding:0"><table class="stack"><thead><tr><th>Uslov → ishod</th><th class="num">d (CE-FDH)</th><th class="num">d (CR-FDH)</th><th class="num">p</th><th>Veličina</th><th>Nužan uslov</th></tr></thead><tbody>
        ${a.nca.map((r, i) => `<tr><td>${esc(r.from)} → ${esc(r.to)} <span class="mute">${esc(r.label || "")}</span></td><td class="num"><b>${num(r.d)}</b></td><td class="num">${num(r.dCR)}</td><td class="num">${pFmt(r.p)}</td><td>${esc(r.sizeLabel)}</td><td>${r.necessary ? `<span class="pill ok">da</span>` : `<span class="pill n">ne</span>`}</td></tr>`).join("")}</tbody></table></div>
        <div class="grid g2" style="margin-top:16px"><div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Plafon-linija</h3><select class="f" id="ncaSel" style="width:auto">${a.nca.map((r, i) => `<option value="${i}">${esc(r.from)} → ${esc(r.to)}</option>`).join("")}</select></div><svg class="diagram" id="ncaPlot" role="img" aria-label="Dijagram rasipanja sa plafon-linijom" style="margin-top:10px"></svg><div class="legend"><span><i style="background:var(--claret)"></i>CE-FDH</span><span><i style="background:var(--teal)"></i>CR-FDH</span><span><i style="background:var(--claretsoft)"></i>zona bez opažanja</span></div></div>
        <div class="card"><h3>Tabela uskih grla</h3><p class="hint">Minimalni nivo uslova (% opsega) potreban za dati nivo ishoda. NN = nije potreban.</p><div id="btl" class="scroll"></div></div></div></div>`;
      model += hypothesesHtml(a) + conclusionsHtml(a) + groupsSection();
    }
    app.innerHTML = ctrl + rel + model;
    bindRun();
    if (a.fit) { drawDiagram(); drawNca(0); $("#ncaSel").onchange = e => drawNca(+e.target.value); }
    if ($("#grpSel")) { $("#grpSel").onchange = e => drawGroups(e.target.value); drawGroups($("#grpSel").value); }
  }
  function bindRun() {
    $("#setB").onchange = e => state.settings.B = +e.target.value; $("#setP").onchange = e => state.settings.perms = +e.target.value;
    $("#run").onclick = () => { const b = $("#run"); b.disabled = true; b.textContent = "Računam…"; setTimeout(() => { try { state.analysis = runAnalysis(); } catch (e) { console.error(e); toast("Greška u analizi: " + e.message); } app.classList.add("enter"); viewAnaliza(); countUp(); setTimeout(() => app.classList.remove("enter"), 1600); }, 30); };
  }
  function headline(a) {
    if (!a.fit) return "Pouzdanost skala";
    const st = state.study, nec = a.nca.filter(r => r.necessary).sort((x, y) => y.d - x.d), sig = a.fit.coefs.filter(c => c.p < 0.05).sort((x, y) => Math.abs(y.beta) - Math.abs(x.beta));
    if (nec.length && sig.length) return `${M.varName(st, sig[0].from)} najjače pokreće ishod „${M.varName(st, sig[0].to)}“, a ${lc(M.varName(st, nec[0].from))} je najveće usko grlo`;
    if (sig.length) return `${M.varName(st, sig[0].from)} najjače pokreće ishod „${M.varName(st, sig[0].to)}“`;
    return "Nijedna putanja nije statistički značajna";
  }
  function hypothesesHtml(a, bare) {
    const st = state.study;
    return `${bare ? "" : `<div class="section"><h2>Pregled hipoteza</h2><p class="mute">SEM pokazuje da li prediktor u proseku prati ishod; NCA pokazuje da li je prediktor preduslov bez kojeg visok ishod izostaje.</p>`}
      <div class="scroll card" style="padding:0"><table class="stack"><thead><tr><th>Hipoteza</th><th>Putanja</th><th>Prosečan efekat (model)</th><th>Nužan uslov (NCA)</th><th>Uloga</th></tr></thead><tbody>
      ${a.fit.coefs.map(c => { const n = a.nca.find(x => x.from === c.from && x.to === c.to) || {}; const sup = c.p < 0.05 && c.beta > 0, neg = c.p < 0.05 && c.beta < 0; const role = sup && n.necessary ? "pokretač i usko grlo" : sup ? "pokretač" : n.necessary ? "samo usko grlo" : "bez uloge"; return `<tr><td><b>${esc(c.label || "–")}</b></td><td>${esc(M.varName(st, c.from))} → ${esc(M.varName(st, c.to))}</td><td>${sup ? `<span class="pill ok">podržana</span>` : neg ? `<span class="pill no">suprotan smer</span>` : `<span class="pill n">nije podržana</span>`} <span class="mute">β = ${num(c.beta)}</span></td><td>${n.necessary ? `<span class="pill ok">da</span>` : `<span class="pill n">ne</span>`} <span class="mute">d = ${num(n.d)}</span></td><td>${esc(role)}</td></tr>`; }).join("")}</tbody></table></div>${bare ? "" : "</div>"}`;
  }
  function conclusionsHtml(a, bare) {
    const st = state.study, vn = c => M.varName(st, c), out = [];
    for (const [o, eq] of Object.entries(a.fit.equations)) {
      if (eq.error) continue;
      const cs = a.fit.coefs.filter(c => c.to === o), sig = cs.filter(c => c.p < 0.05 && c.beta > 0).sort((x, y) => y.beta - x.beta), ns = cs.filter(c => c.p >= 0.05);
      let t = `<b>${esc(vn(o))}</b>: prediktori objašnjavaju ${pct(eq.r2)} varijanse.`;
      if (sig.length) t += ` Najjači pokretač je ${esc(lc(vn(sig[0].from)))} (β = ${num(sig[0].beta)}).`;
      if (ns.length) t += ` Bez značajne veze: ${ns.map(c => esc(lc(vn(c.from)))).join(", ")}.`;
      const nec = a.nca.filter(r => r.to === o && r.necessary);
      if (nec.length) t += ` Nužni uslovi: ${nec.map(r => { const b = r.bottleneck.find(x => x.level === 80); return `${esc(lc(vn(r.from)))} (d = ${num(r.d)}${b && b.required !== null ? `; za 80% ishoda potrebno je bar ${b.label === "NN" ? "0" : b.label.replace(".", ",")}% opsega` : ""})`; }).join(", ")}.`;
      else t += ` Nijedan prediktor nije nužan uslov – ishod može biti visok i kada je pojedinačni prediktor nizak.`;
      out.push(t);
    }
    const ind = (a.indirect || []).filter(e => e.significant && Math.abs(e.effect) >= 0.05).sort((x, y) => Math.abs(y.effect) - Math.abs(x.effect));
    if (ind.length) out.push(`<b>Indirektni efekti</b>: ${ind.slice(0, 4).map(e => `${esc(lc(vn(e.from)))} → ${esc(lc(vn(e.to)))} (${num(e.effect)})`).join("; ")}.`);
    const weak = a.fit.coefs.filter(c => (c.from === "REC" || c.from === "RCL") && c.p >= 0.05 || ((c.from === "REC" || c.from === "RCL") && Math.abs(c.beta) < 0.1));
    if (weak.length) out.push(`<b>Usko grlo konverzije</b>: svest o sponzorima slabo se prevodi u stav (${weak.map(c => `${esc(c.from)} → ${esc(c.to)}: β = ${num(c.beta)}`).join(", ")}). Vidljivost sama po sebi ne gradi naklonost.`);
    const list = `<div class="card"><ul style="margin:0;padding-left:20px;display:grid;gap:10px">${out.map(t => `<li>${t}</li>`).join("")}</ul></div>`;
    return bare ? list : `<div class="section"><h2>Zaključci</h2><p class="mute">Automatski generisani iz rezultata – proverite ih pre upotrebe u izveštaju.</p>${list}</div>`;
  }
  // dijagram modela (slojevi po dubini)
  function drawDiagram() {
    const svg = $("#diag"); if (!svg) return; const a = state.analysis, st = state.study, paths = st.paths;
    const draw = () => {
      const W = Math.max(320, svg.clientWidth || 800), nodes = [...new Set(paths.flatMap(p => [p.from, p.to]))], lvl = {};
      const depth = v => { if (lvl[v] !== undefined) return lvl[v]; lvl[v] = 0; const pre = paths.filter(p => p.to === v); lvl[v] = pre.length ? 1 + Math.max(...pre.map(p => depth(p.from))) : 0; return lvl[v]; };
      nodes.forEach(depth); const L = Math.max(...Object.values(lvl)) + 1, cols = []; for (let i = 0; i < L; i++) cols.push(nodes.filter(n => lvl[n] === i));
      const rowH = 74, H = Math.max(...cols.map(c => c.length)) * rowH + 40, bw = Math.min(118, (W - 20) / L - 36), bh = 44, pos = {};
      cols.forEach((c, i) => c.forEach((n, j) => { pos[n] = { x: 10 + (i + 0.5) * (W - 20) / L, y: 20 + (j + 0.5) * (H - 40) / c.length }; }));
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("height", H);
      const coef = (f, t) => a.fit.coefs.find(c => c.from === f && c.to === t);
      let g = `<defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--ink)"/></marker></defs>`;
      const labels = [];
      paths.forEach(p => {
        const A = pos[p.from], B = pos[p.to], c = coef(p.from, p.to); if (!A || !B || !c) return;
        const x1 = A.x + bw / 2, x2 = B.x - bw / 2 - 4, sig = c.p < 0.05, mx = (x1 + x2) / 2;
        g += `<path class="ln ${sig ? "" : "ns"}" ${sig ? 'pathLength="1"' : ""} d="M${x1},${A.y} C${mx},${A.y} ${mx},${B.y} ${x2},${B.y}" fill="none" stroke="${sig ? "var(--ink)" : "var(--mute)"}" stroke-width="${sig ? 1.2 + Math.min(3, Math.abs(c.beta) * 5) : 1.2}" ${sig ? "" : 'stroke-dasharray="5 4"'} marker-end="url(#ar)" opacity="${sig ? 0.9 : 0.6}"/>`;
        const t = 0.72, u = 1 - t; // tačka na Bezijeovoj krivoj, bliže ishodu
        const bx = u * u * u * x1 + 3 * u * u * t * mx + 3 * u * t * t * mx + t * t * t * x2, by = u * u * u * A.y + 3 * u * u * t * A.y + 3 * u * t * t * B.y + t * t * t * B.y;
        labels.push({ x: bx, y: by, sig, txt: num(c.beta) });
      });
      // razmicanje oznaka koje se preklapaju
      for (let it = 0; it < 60; it++) {
        let moved = false;
        for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i], b = labels[j];
          if (Math.abs(a.x - b.x) < 46 && Math.abs(a.y - b.y) < 21) { const d = (21 - Math.abs(a.y - b.y)) / 2 + 0.5, s = a.y <= b.y ? 1 : -1; a.y -= s * d; b.y += s * d; moved = true; }
        }
        if (!moved) break;
      }
      labels.forEach(l => { g += `<g class="lb"><rect x="${l.x - 21}" y="${l.y - 10}" width="42" height="19" rx="6" fill="var(--card)" stroke="var(--line)"/><text x="${l.x}" y="${l.y + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="${l.sig ? "var(--claret)" : "var(--mute)"}">${esc(l.txt)}</text></g>`; });
      nodes.forEach(n => {
        const P = pos[n], eq = a.fit.equations[n], latent = st.constructs.some(c => c.code === n);
        g += `<g class="nd">`;
        g += latent ? `<ellipse cx="${P.x}" cy="${P.y}" rx="${bw / 2}" ry="${bh / 2}" fill="${eq ? "var(--teal)" : "var(--band)"}" stroke="var(--teal)" stroke-width="2"/>` : `<rect x="${P.x - bw / 2}" y="${P.y - bh / 2}" width="${bw}" height="${bh}" rx="8" fill="${eq ? "var(--teal)" : "var(--band)"}" stroke="var(--teal)" stroke-width="2"/>`;
        g += `<text x="${P.x}" y="${P.y + (eq ? 0 : 5)}" text-anchor="middle" font-size="15" font-weight="800" fill="${eq ? "#fff" : "var(--ink)"}">${esc(n)}</text>`;
        if (eq && !eq.error) g += `<text x="${P.x}" y="${P.y + 16}" text-anchor="middle" font-size="11" fill="#fff">R² = ${esc(num(eq.r2))}</text>`;
        g += `</g>`;
      });
      svg.innerHTML = g;
    };
    draw(); const ro = new ResizeObserver(draw); ro.observe(svg);
  }
  function drawNca(i) {
    const svg = $("#ncaPlot"), r = state.analysis.nca[i], data = state.analysis.data; if (!svg || !r) return;
    const x = data[r.from], y = data[r.to], sc = r.scope;
    const draw = () => {
      const W = Math.max(300, svg.clientWidth || 520), H = Math.round(W * 0.68), m = { l: 44, r: 12, t: 12, b: 38 };
      const X = v => m.l + (v - sc.xmin) / ((sc.xmax - sc.xmin) || 1) * (W - m.l - m.r), Y = v => H - m.b - (v - sc.ymin) / ((sc.ymax - sc.ymin) || 1) * (H - m.t - m.b);
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("height", H);
      const steps = r.ceiling; let zone = `M${X(sc.xmin)},${Y(sc.ymax)}`, line = "";
      steps.forEach((s, k) => { const nx = k + 1 < steps.length ? steps[k + 1].x : sc.xmax; zone += ` L${X(s.x)},${Y(sc.ymax)} L${X(s.x)},${Y(s.c)} L${X(nx)},${Y(s.c)}`; line += (k ? " L" : "M") + `${X(s.x)},${Y(k ? steps[k - 1].c : s.c)} L${X(s.x)},${Y(s.c)} L${X(nx)},${Y(s.c)}`; });
      zone += ` L${X(sc.xmax)},${Y(sc.ymax)} Z`;
      const rnd = S.rng(7), jx = (sc.xmax - sc.xmin) * 0.006, jy = (sc.ymax - sc.ymin) * 0.012;
      const pts = x.map((v, k) => `<circle cx="${X(v + (rnd() - 0.5) * jx).toFixed(1)}" cy="${Y(y[k] + (rnd() - 0.5) * jy).toFixed(1)}" r="2.6" fill="var(--teal)" opacity=".35"/>`).join("");
      const cl = r.crLine, cx1 = sc.xmin, cx2 = sc.xmax, clip = v => Math.max(sc.ymin, Math.min(sc.ymax, v));
      const ticks = [0, 0.25, 0.5, 0.75, 1];
      svg.innerHTML = `<rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="none" stroke="var(--line)"/><path d="${zone}" fill="var(--claretsoft)"/>${pts}
        <path d="${line}" fill="none" stroke="var(--claret)" stroke-width="2.5"/><line x1="${X(cx1)}" y1="${Y(clip(cl.intercept + cl.slope * cx1))}" x2="${X(cx2)}" y2="${Y(clip(cl.intercept + cl.slope * cx2))}" stroke="var(--teal)" stroke-width="2" stroke-dasharray="6 4"/>
        ${ticks.map(t => { const xv = sc.xmin + t * (sc.xmax - sc.xmin), yv = sc.ymin + t * (sc.ymax - sc.ymin); return `<text x="${X(xv)}" y="${H - m.b + 16}" text-anchor="middle" font-size="11" fill="var(--mute)">${esc(num(xv))}</text><text x="${m.l - 6}" y="${Y(yv) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${esc(num(yv))}</text>`; }).join("")}
        <text x="${(W + m.l) / 2}" y="${H - 6}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">${esc(r.from)} (uslov)</text><text x="12" y="${(H - m.b) / 2}" font-size="12" font-weight="700" fill="var(--ink)" transform="rotate(-90 12 ${(H - m.b) / 2})" text-anchor="middle">${esc(r.to)} (ishod)</text>
        <text x="${W - m.r - 6}" y="${m.t + 18}" text-anchor="end" font-size="13" font-weight="800" fill="var(--claret)">d = ${esc(num(r.d))}</text>`;
    };
    draw(); if (svg._ro) svg._ro.disconnect(); svg._ro = new ResizeObserver(draw); svg._ro.observe(svg);
    $("#btl").innerHTML = `<table><thead><tr><th class="num">${esc(r.to)} (%)</th><th class="num">${esc(r.from)} potrebno (%)</th></tr></thead><tbody>${r.bottleneck.map(b => `<tr><td class="num">${b.level}</td><td class="num">${b.label === "NN" ? `<span class="mute">NN</span>` : b.label === "NA" ? "NA" : `<b>${esc(b.label.replace(".", ","))}</b>`}</td></tr>`).join("")}</tbody></table>`;
  }

  // ---------- POREĐENJE GRUPA ----------
  function groupsSection() {
    const st = state.study, dems = st.demographics.filter(d => d.options.length >= 2);
    if (!dems.length || !st.paths.length) return "";
    if (!dems.some(d => d.id === state.groupBy)) state.groupBy = dems[0].id;
    return `<div class="section"><h2>Poređenje grupa</h2><p class="mute">Da li model deluje isto u različitim grupama ispitanika? Za svaku grupu se posebno računa model; razlika koeficijenata dve najveće grupe testira se z-testom, a razlika proseka Velčovim t-testom. U poređenje ulaze grupe sa najmanje 30 potpunih odgovora.</p>
      <div class="row" style="margin-bottom:12px"><label class="badge" style="background:var(--card)" for="grpSel">Uporedi po</label><select class="f" id="grpSel" style="width:auto">${dems.map(d => `<option value="${esc(d.id)}" ${d.id === state.groupBy ? "selected" : ""}>${esc(d.label)}</option>`).join("")}</select></div><div id="grpOut"></div></div>`;
  }
  function drawGroups(id) {
    state.groupBy = id; const st = state.study, d = st.demographics.find(x => x.id === id), el = $("#grpOut"); if (!d || !el) return;
    const resp = cleanResponses();
    const groups = d.options.map(o => ({ label: o, ds: M.buildDataset(st, resp.filter(r => r.demo && r.demo[d.id] === o)) })).filter(g => g.ds.n >= 30).sort((x, y) => y.ds.n - x.ds.n).slice(0, 4);
    if (groups.length < 2) { el.innerHTML = `<div class="card"><p class="mute" style="margin:0">Za poređenje po ovom pitanju potrebne su bar dve grupe sa po najmanje 30 potpunih odgovora.</p></div>`; return; }
    groups.forEach(g => g.fit = S.fitPathModel(g.ds.data, st.paths));
    const [A, B] = groups, vars = M.modelVariables(st);
    const head = groups.map(g => `<th class="num">${esc(g.label)}<br><span class="mute" style="font-weight:400">n = ${g.ds.n}</span></th>`).join("");
    let nDiff = 0;
    const pathRows = A.fit.coefs.map(c => {
      const cb = B.fit.coefs.find(x => x.from === c.from && x.to === c.to), t = cb ? S.coefDiff(c.b, c.se, cb.b, cb.se) : { p: NaN };
      if (t.p < 0.05) nDiff++;
      return `<tr class="${t.p < 0.05 ? "hl" : ""}"><td><b>${esc(c.label || "")}</b></td><td>${esc(M.varName(st, c.from))} → ${esc(M.varName(st, c.to))}</td>${groups.map(g => { const x = g.fit.coefs.find(k => k.from === c.from && k.to === c.to); return `<td class="num">${x ? (x.p < 0.05 ? `<b>${num(x.beta)}</b>` : `<span class="mute">${num(x.beta)}</span>`) : "–"}</td>`; }).join("")}<td class="num">${pFmt(t.p)}</td><td>${t.p < 0.05 ? `<span class="pill ok">razlikuje se</span>` : `<span class="pill n">ista</span>`}</td></tr>`;
    }).join("");
    let nMean = 0;
    const meanRows = vars.map(v => {
      const w = S.welch(A.ds.data[v.code], B.ds.data[v.code]); if (w.p < 0.05) nMean++;
      return `<tr><td><b>${esc(v.code)}</b> ${esc(v.name)}</td>${groups.map(g => `<td class="num">${num(S.mean(g.ds.data[v.code]))}</td>`).join("")}<td class="num">${num(w.diff)}</td><td class="num">${pFmt(w.p)}</td><td>${w.p < 0.05 ? `<span class="pill ok">razlikuju se</span>` : `<span class="pill n">nema razlike</span>`}</td></tr>`;
    }).join("");
    const pair = `„${esc(A.label)}“ i „${esc(B.label)}“`;
    el.innerHTML = `<div class="notice">${nDiff ? `Između grupa ${pair} statistički se razlikuje ${nDiff} ${plural(nDiff, "putanja", "putanje", "putanja")} modela – efekat komunikacije nije isti u obe grupe.` : `Model deluje isto u grupama ${pair}: nijedna putanja se ne razlikuje značajno.`} Proseci se razlikuju kod ${nMean} od ${vars.length} promenljivih.</div>
      <h3 style="margin-top:16px">Putanje modela po grupama (β)</h3><p class="hint">Podebljano: značajna putanja u toj grupi (p < 0,05). Test razlike poredi grupe ${pair}.</p>
      <div class="scroll card" style="padding:0"><table class="stack"><thead><tr><th>Hipoteza</th><th>Putanja</th>${head}<th class="num">p razlike</th><th>Razlika</th></tr></thead><tbody>${pathRows}</tbody></table></div>
      <h3 style="margin-top:18px">Proseci po grupama</h3>
      <div class="scroll card" style="padding:0"><table class="stack"><thead><tr><th>Promenljiva</th>${head}<th class="num">Razlika</th><th class="num">p</th><th>Ocena</th></tr></thead><tbody>${meanRows}</tbody></table></div>`;
  }

  // ---------- IZVEŠTAJ ZA KLIJENTA ----------
  function ensureAnalysis(then) {
    if (state.analysis) return then();
    const ds = M.buildDataset(state.study, cleanResponses());
    if (ds.n < 10) { app.innerHTML = (state.client ? clientBar() : reportBar()) + `<div class="card"><h3>Premalo podataka za izveštaj</h3><p>Izveštaj se pravi kada istraživanje ima najmanje 10 potpunih odgovora.</p></div>`; bindReportBar(); return; }
    app.innerHTML = `<div class="card"><p class="mute" style="margin:0">Pripremam izveštaj…</p></div>`;
    setTimeout(() => { try { state.analysis = runAnalysis(); } catch (e) { console.error(e); toast("Greška u analizi: " + e.message); return; } then(); }, 30);
  }
  function viewIzvestaj() {
    ensureAnalysis(() => {
      app.innerHTML = (state.client ? clientBar() : reportBar()) + reportHtml();
      bindReportBar(); if (state.analysis.fit) drawDiagram(); countUp();
    });
  }
  function reportBar() {
    const st = state.study, tok = st.share && st.share.token, can = !!state.store.canShare, url = tok ? state.store.clientUrl(tok) : "";
    return `<section class="band noprint"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><h1>Izveštaj za klijenta</h1><p class="mute" style="max-width:66ch">Gotov izveštaj sa ključnim nalazima, modelom i zaključcima. Sačuvajte ga kao PDF ili ga podelite klijentu preko linka samo za pregled.</p></div><button class="pri" id="printRep">Sačuvaj kao PDF</button></div>
      <div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between;align-items:center"><div style="flex:1;min-width:240px"><b>Link za klijenta</b>${can ? (tok ? `<div class="mute" style="overflow-wrap:anywhere">${esc(url)}</div><p class="hint" style="margin:6px 0 0">Klijent vidi samo ovaj izveštaj, uživo, bez pristupa upitniku, pojedinačnim odgovorima i administraciji. Link radi dok ga ne ukinete.</p>` : `<p class="mute" style="margin:4px 0 0">Napravite link preko kog klijent prati rezultate uživo, samo za pregled.</p>`) : `<p class="hint" style="margin:4px 0 0">Link za klijenta radi kada je aplikacija postavljena na server.</p>`}</div>
      ${can ? `<div class="row">${tok ? `<button class="sec" id="copyCl">Kopiraj link</button><button class="ghost danger" id="revCl">Ukini link</button>` : `<button class="sec" id="mkCl">Napravi link za klijenta</button>`}</div>` : ""}</div></div></section>`;
  }
  function clientBar() {
    return `<section class="band noprint"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><p class="mute" style="margin:0 0 4px">Pristup za klijenta · samo za pregled</p><h1>Rezultati istraživanja</h1></div><button class="pri" id="printRep">Sačuvaj kao PDF</button></div></section>`;
  }
  function bindReportBar() {
    if ($("#printRep")) $("#printRep").onclick = () => { try { window.print(); } catch (e) { toast("Čuvanje kao PDF nije dostupno u ovom prikazu."); } };
    if ($("#mkCl")) $("#mkCl").onclick = async () => { try { const r = await state.store.createShare(state.study.id); state.study.share = { token: r.token }; toast("Link za klijenta je napravljen."); viewIzvestaj(); } catch (e) { toast("Link nije napravljen: " + e.message); } };
    if ($("#copyCl")) $("#copyCl").onclick = () => copy(state.store.clientUrl(state.study.share.token));
    if ($("#revCl")) $("#revCl").onclick = async () => { if (await confirmDlg("Ukidanje linka", "Klijent više neće moći da otvori izveštaj preko ovog linka.", "Ukini link")) { await state.store.revokeShare(state.study.id); delete state.study.share; toast("Link je ukinut."); viewIzvestaj(); } };
  }
  function reportHtml() {
    const st = state.study, a = state.analysis, vn = c => M.varName(st, c), qs = qsplit(), kept = qs.kept, kn = kept.length;
    const aw = st.awareness && st.awareness.enabled, sc = kept.map(r => M.scoreResponse(st, r)), nSp = aw ? st.awareness.recognition.filter(b => b.sponsor).length : 0;
    const kpis = [{ v: state.responses.length, l: "prikupljenih odgovora" }, { v: a.n, l: "ulazi u analizu" }, { v: a.qExcluded || 0, l: "isključeno kontrolom kvaliteta" }];
    if (aw) { const rec = sc.map(s => s.REC), rcl = sc.map(s => s.RCL); kpis.push({ v: num(S.mean(rec)) + " / " + nSp, l: "prosečno prepoznatih sponzora", acc: 1 }, { v: num(S.mean(rcl)) + " / " + st.awareness.recall.length, l: "prosečno potpomognuto prisećanje", acc: 1 }, { v: pct(rcl.filter(v => v > 0).length / (rcl.length || 1)), l: "se seća bar jednog sponzora" }); }
    const secs = [];
    secs.push(["Ključni nalaz", `<p class="rlead">${esc(headline(a))}.</p><div class="grid g3">${kpis.map(k => `<div class="kpi ${k.acc ? "acc" : ""}"><b>${esc(k.v)}</b><span>${esc(k.l)}</span></div>`).join("")}</div>`]);
    secs.push(["Struktura uzorka", `<div class="grid g3">${st.demographics.slice(0, 3).map(d => `<div class="card"><h3>${esc(d.label)}</h3>${bars(d.options.map(o => ({ l: o, v: kn ? kept.filter(r => r.demo && r.demo[d.id] === o).length / kn : 0 })), { max: 1, fmt: pct })}</div>`).join("")}</div>`]);
    if (aw) {
      const recB = st.awareness.recognition.map((b, i) => ({ l: b.name + (b.sponsor ? "" : " (distraktor)"), v: kn ? kept.filter(r => (r.recognition || []).includes(i)).length / kn : 0, c: !b.sponsor }));
      const rclB = st.awareness.recall.map((q, i) => ({ l: q.answers[0], v: kn ? kept.filter(r => M.recallMatch((r.recall || [])[i], q.answers)).length / kn : 0 }));
      secs.push(["Svest o sponzorima", `<div class="grid g2"><div class="card"><h3>Prepoznavanje</h3><p class="hint">Udeo ispitanika koji su brend označili kao sponzora. Distraktori nisu sponzori i mere pogađanje.</p>${bars(recB, { max: 1, fmt: pct })}</div><div class="card"><h3>Potpomognuto prisećanje</h3><p class="hint">Udeo ispitanika koji su sami tačno naveli sponzora uz zadatu kategoriju.</p>${bars(rclB, { max: 1, fmt: pct })}</div></div>`]);
    }
    if (a.fit) {
      secs.push(["Šta pokreće ishode", `<p class="mute">Strelice prikazuju uticaj jedne promenljive na drugu. Puna linija je statistički značajna veza; broj je jačina veze (β). R² pokazuje koliki deo ishoda model objašnjava.</p><div class="card"><svg class="diagram" id="diag" role="img" aria-label="Dijagram modela"></svg></div><h3 style="margin-top:16px">Pregled hipoteza</h3>${hypothesesHtml(a, true)}`]);
      secs.push(["Nužni uslovi i uska grla", `<p class="mute">Nužan uslov je faktor bez kog visok ishod ne može da se javi, koliko god ostali faktori bili jaki. To su prva mesta za ulaganje.</p><div class="scroll card" style="padding:0"><table class="stack"><thead><tr><th>Uslov → ishod</th><th class="num">Veličina efekta d</th><th class="num">p</th><th>Nužan uslov</th><th>Za 80% ishoda potrebno</th></tr></thead><tbody>${a.nca.map(r => { const b = r.bottleneck.find(x => x.level === 80); return `<tr class="${r.necessary ? "hl" : ""}"><td>${esc(vn(r.from))} → ${esc(vn(r.to))}</td><td class="num"><b>${num(r.d)}</b></td><td class="num">${pFmt(r.p)}</td><td>${r.necessary ? `<span class="pill ok">da</span>` : `<span class="pill n">ne</span>`}</td><td>${r.necessary && b && b.label !== "NN" && b.label !== "NA" ? `bar ${esc(b.label.replace(".", ","))}% opsega` : `<span class="mute">nije ograničenje</span>`}</td></tr>`; }).join("")}</tbody></table></div>`]);
      secs.push(["Zaključci i preporuke", conclusionsHtml(a, true)]);
    }
    secs.push(["Pouzdanost mernih skala", `<div class="scroll card" style="padding:0"><table class="stack"><thead><tr><th>Konstrukt</th><th class="num">α</th><th class="num">CR</th><th class="num">AVE</th><th>Ocena</th></tr></thead><tbody>${a.reliability.map(r => { const ok = r.alpha >= 0.7 && r.cr >= 0.7 && r.ave >= 0.5; return `<tr><td><b>${esc(r.code)}</b> ${esc(r.name)}</td><td class="num">${num(r.alpha)}</td><td class="num">${num(r.cr)}</td><td class="num">${num(r.ave)}</td><td>${r.k < 2 ? `<span class="pill n">jedna stavka</span>` : ok ? `<span class="pill ok">zadovoljava</span>` : `<span class="pill no">ispod praga</span>`}</td></tr>`; }).join("")}</tbody></table></div><p class="hint">Pragovi: α i CR ≥ 0,70; AVE ≥ 0,50.</p>`]);
    secs.push(["Metodologija", `<p>Podaci su prikupljeni onlajn upitnikom. ${a.qExcluded ? `Iz analize je isključeno ${a.qExcluded} nepouzdanih odgovora (prebrzo popunjavanje, isti odgovor na svim tvrdnjama ili netačan odgovor na kontrolno pitanje). ` : ""}Pouzdanost mernih skala proverena je Kronbahovom alfom, kompozitnom pouzdanošću (CR) i prosečnom izdvojenom varijansom (AVE). Model putanja procenjen je na kompozitnim skorovima (prosecima stavki); indirektni efekti testirani su bootstrap metodom (${a.indirect && a.indirect[0] ? a.indirect[0].B : state.settings.B} uzoraka), a nužni uslovi analizom nužnih uslova (NCA) sa permutacionim testom.</p>`]);
    return `<article class="report"><header class="rhead"><div class="rbrand">Mnjenje <span>by Smart Match Solutions</span></div><p class="rkick">Izveštaj o rezultatima istraživanja</p><h1>${esc(st.name)}</h1>${st.demo ? `<p class="rnote">Prikaz na sintetičkim demo podacima, radi ilustracije izveštaja.</p>` : ""}</header>
      ${secs.map(([t, b], i) => `<section class="rsec"><h2><span>${i + 1}</span>${esc(t)}</h2>${b}</section>`).join("")}
      <footer class="rfoot">Izveštaj je pripremljen u aplikaciji Mnjenje · Smart Match Solutions</footer></article>`;
  }
  async function renderClient(token) {
    document.body.classList.remove("survey"); document.body.classList.add("client"); state.client = true;
    app.innerHTML = `<div class="card"><p class="mute" style="margin:0">Učitavanje izveštaja…</p></div>`;
    if (!state.store.getClientView) { app.innerHTML = `<div class="card"><h1>Link za klijenta nije dostupan</h1><p>Ovaj prikaz radi kada je aplikacija postavljena na server.</p></div>`; return; }
    try { const v = await state.store.getClientView(token); state.study = v.study; state.responses = v.responses; state.analysis = null; state.settings = { B: 1000, perms: 2000 }; }
    catch (e) { app.innerHTML = `<div class="card"><h1>Link nije važeći</h1><p>Link za pregled rezultata nije važeći ili je ukinut. Obratite se agenciji Smart Match Solutions.</p></div>`; return; }
    viewIzvestaj(); window.scrollTo(0, 0);
  }

  // ---------- IZVOZ ----------
  function rScript(st) {
    const items = c => c.items.map((_, i) => c.code + "_" + (i + 1)).join(" + ");
    const meas = st.constructs.filter(c => c.items.length > 1).map(c => `  ${c.code} =~ ${items(c)}`).join("\n");
    const outs = [...new Set(st.paths.map(p => p.to))];
    const reg = outs.map(o => `  ${o} ~ ${st.paths.filter(p => p.to === o).map(p => "b_" + p.from + "_" + o + "*" + p.from).join(" + ")}`).join("\n");
    const ind = []; const srcs = [...new Set(st.paths.map(p => p.from))];
    srcs.forEach(s => outs.forEach(o => { const ch = S.enumeratePaths(st.paths, s, o).filter(c => c.length > 1); if (ch.length) ind.push(`  ind_${s}_${o} := ${ch.map(c => c.map(e => "b_" + e.from + "_" + e.to).join("*")).join(" + ")}`); }));
    const nca = outs.map(o => { const conds = st.paths.filter(p => p.to === o).map(p => `"${p.from}"`).join(", "); return `nca_${o} <- nca_analysis(scores, c(${conds}), "${o}", ceilings = c("ce_fdh", "cr_fdh"), test.rep = 10000)\nnca_output(nca_${o}, summaries = TRUE, bottlenecks = TRUE, plots = FALSE)`; }).join("\n\n");
    const lat = st.constructs.filter(c => c.items.length > 1).map(c => `"${c.code}"`).join(", ");
    return `# Mnjenje – R skripta za CB-SEM (lavaan) i NCA
# Istraživanje: ${st.name}
# Izvezite odgovore iz kartice "Odgovori" (CSV) i sačuvajte kao podaci.csv u istoj fascikli.
install.packages(c("lavaan", "NCA", "semTools"))  # samo prvi put
library(lavaan); library(NCA); library(semTools)

podaci <- read.csv("podaci.csv", fileEncoding = "UTF-8-BOM")
podaci <- subset(podaci, synthetic == 0)        # izbacite red ako analizirate i demo podatke
${st.awareness && st.awareness.enabled ? `podaci$REC <- podaci$score_REC\npodaci$RCL <- podaci$score_RCL\n` : ""}${st.touchpoints && st.touchpoints.length ? `podaci$TP <- podaci$score_TP\n` : ""}
model <- '
  # merni model
${meas}
  # strukturni model
${reg}
  # indirektni efekti
${ind.join("\n")}
'

fit <- sem(model, data = podaci, estimator = "ML", se = "bootstrap", bootstrap = 5000)
summary(fit, fit.measures = TRUE, standardized = TRUE, rsquare = TRUE)
fitMeasures(fit, c("chisq", "df", "cfi", "tli", "rmsea", "srmr"))
reliability(fit)                                  # alfa, omega (CR) i AVE
parameterEstimates(fit, boot.ci.type = "perc", standardized = TRUE)

# Skorovi latentnih varijabli za NCA
scores <- as.data.frame(lavPredict(fit))
${st.constructs.filter(c => c.items.length < 2).map(c => `scores$${c.code} <- podaci$score_${c.code}`).join("\n")}${st.awareness && st.awareness.enabled ? `\nscores$REC <- podaci$REC\nscores$RCL <- podaci$RCL` : ""}

${nca}
`;
  }
  function viewIzvoz() {
    const st = state.study, r = rScript(st);
    app.innerHTML = `<section class="band"><h1>Izvoz podataka i skripti</h1><p class="mute" style="max-width:70ch">Za konačnu potvrdu proverite model u AMOS-u ili R-u (lavaan): aplikacija računa model putanja na kompozitnim skorovima, a R skripta ispod pravi pun CB-SEM sa mernim modelom i NCA na latentnim skorovima.</p></section>
      <div class="grid g3">
        <div class="card"><h3>Sirovi podaci (CSV)</h3><p>Sve stavke, demografija, odgovori na prisećanje i prepoznavanje i izračunati skorovi. Otvara se u SPSS-u, Excelu i R-u.</p><button class="sec" id="xCsv">Preuzmi CSV</button></div>
        <div class="card"><h3>Definicija upitnika (JSON)</h3><p>Ceo upitnik sa konstruktima i hipotezama. Može se uvesti kao novo istraživanje.</p><div class="row"><button id="xJson">Preuzmi JSON</button><label class="btn" for="jsonIn">Uvezi JSON</label><input type="file" id="jsonIn" accept=".json,application/json" hidden></div></div>
        <div class="card"><h3>Izveštaj analize (CSV)</h3><p>Pouzdanost, koeficijenti, indirektni efekti i NCA iz poslednje analize.</p><button id="xRep" ${state.analysis ? "" : "disabled"}>${state.analysis ? "Preuzmi izveštaj" : "Prvo pokrenite analizu"}</button></div>
      </div>
      <div class="section"><div class="row" style="justify-content:space-between"><h2>R skripta: lavaan CB-SEM + NCA</h2><div class="row"><button class="sec" id="xRcopy">Kopiraj</button><button id="xR">Preuzmi .R</button></div></div>
      <pre class="card" style="font-size:13px;line-height:1.5;white-space:pre"><code>${esc(r)}</code></pre></div>`;
    $("#xCsv").onclick = () => download(fileBase() + "-podaci.csv", toCsv(st, state.responses), "text/csv");
    $("#xJson").onclick = () => download(fileBase() + "-upitnik.json", JSON.stringify({ ...st, createdAt: undefined, updatedAt: undefined }, null, 2), "application/json");
    $("#xR").onclick = () => download(fileBase() + "-analiza.R", r, "text/plain"); $("#xRcopy").onclick = () => copy(r);
    $("#jsonIn").onchange = async e => { try { const s = JSON.parse(await e.target.files[0].text()); if (!s.constructs) throw new Error("Fajl nije definicija upitnika."); s.id = M.uid("st-"); s.createdAt = new Date().toISOString(); s.demo = false; await state.store.saveStudy(s); state.studies = await state.store.listStudies(); await selectStudy(s.id); fillSelect(); toast("Upitnik je uvezen kao novo istraživanje."); location.hash = "#upitnik"; } catch (err) { toast("Uvoz nije uspeo: " + err.message); } };
    if (state.analysis) $("#xRep").onclick = () => download(fileBase() + "-izvestaj.csv", reportCsv(state.analysis), "text/csv");
  }
  function reportCsv(a) {
    const L = [["Sekcija", "Stavka", "Vrednost 1", "Vrednost 2", "Vrednost 3", "Vrednost 4", "Vrednost 5"]];
    a.reliability.forEach(r => L.push(["Pouzdanost", r.code, "alpha=" + f3(r.alpha), "CR=" + f3(r.cr), "AVE=" + f3(r.ave), "", ""]));
    if (a.fit) {
      a.fit.coefs.forEach(c => L.push(["Model", (c.label ? c.label + " " : "") + c.from + "->" + c.to, "beta=" + f3(c.beta), "b=" + f3(c.b), "SE=" + f3(c.se), "t=" + f3(c.t), "p=" + (c.p < 0.001 ? "<0.001" : f3(c.p))]));
      Object.entries(a.fit.equations).forEach(([o, e]) => L.push(["R2", o, f3(e.r2), "", "", "", ""]));
      a.indirect.forEach(e => L.push(["Indirektni", e.from + "->" + e.to, "efekat=" + f3(e.effect), "CI_low=" + f3(e.ciLow), "CI_high=" + f3(e.ciHigh), e.significant ? "znacajan" : "nije znacajan", ""]));
      a.nca.forEach(r => L.push(["NCA", r.from + "->" + r.to, "d_CE=" + f3(r.d), "d_CR=" + f3(r.dCR), "p=" + f3(r.p), r.necessary ? "nuzan" : "nije nuzan", ""]));
    }
    return "\ufeff" + L.map(r => r.map(csvCell).join(",")).join("\n");
  }

  // ---------- SVA ISTRAŽIVANJA ----------
  function viewIstrazivanja() {
    app.innerHTML = `<section class="band"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><h1>Sva istraživanja</h1><p class="mute">Svako istraživanje ima svoj upitnik, link i bazu odgovora.</p></div>
      <div class="row"><button class="pri" id="nTpl">Iz šablona modela</button><button id="nBlank">Prazno</button><button class="sec" id="nDemo">Demo (650 odgovora)</button></div></div></section>
      ${state.studies.length ? `<div class="grid g3">${state.studies.map(s => `<div class="card"><p class="mute" style="margin-bottom:4px">${s.status === "open" ? "otvoren" : "zatvoren"}${s.demo ? " · demo" : ""}</p><h3>${esc(s.name)}</h3><p class="mute">${esc((s.constructs || []).length)} konstrukata · ${esc((s.paths || []).length)} hipoteza</p>
        <div class="row"><button class="sec" data-open="${esc(s.id)}">Otvori</button><button data-dup="${esc(s.id)}">Kopiraj</button><button class="ghost danger" data-sdel="${esc(s.id)}">Obriši</button></div></div>`).join("")}</div>` : viewEmptyInline()}`;
    $("#nTpl").onclick = () => createStudy("template"); $("#nBlank").onclick = () => createStudy("blank"); $("#nDemo").onclick = () => createStudy("demo");
    $$("[data-open]").forEach(b => b.onclick = async () => { await selectStudy(b.dataset.open); fillSelect(); location.hash = "#pregled"; });
    $$("[data-dup]").forEach(b => b.onclick = async () => { const s = JSON.parse(JSON.stringify(await state.store.getStudy(b.dataset.dup))); s.id = M.uid("st-"); s.name += " (kopija)"; s.createdAt = new Date().toISOString(); s.demo = false; s.status = "open"; await state.store.saveStudy(s); state.studies = await state.store.listStudies(); fillSelect(); viewIstrazivanja(); toast("Napravljena je kopija bez odgovora."); });
    $$("[data-sdel]").forEach(b => b.onclick = async () => { if (await confirmDlg("Brisanje istraživanja", "Biće obrisani upitnik i svi njegovi odgovori. Ovo se ne može poništiti.", "Obriši")) { await state.store.deleteStudy(b.dataset.sdel); state.study = null; await loadStudies(); viewIstrazivanja(); toast("Istraživanje je obrisano."); } });
  }
  function viewEmptyInline() { return `<div class="card"><p>Još nema istraživanja. Napravite prvo pomoću dugmadi iznad.</p></div>`; }

  // ---------- UPITNIK ZA ISPITANIKE ----------
  async function renderSurvey(id) {
    document.body.classList.add("survey");
    app.innerHTML = `<div class="sv"><p class="mute">Učitavanje upitnika…</p></div>`;
    let st = null; try { st = await state.store.getPublicStudy(id); } catch (e) {}
    const wrap = () => $(".sv");
    if (!st) { wrap().innerHTML = `<h1>Upitnik nije pronađen</h1><p>Proverite link koji ste dobili.</p>`; return; }
    if (st.status !== "open") { wrap().innerHTML = `<h1>${esc(st.name)}</h1><p>Prikupljanje odgovora je završeno. Hvala na interesovanju.</p>${backLink()}`; return; }
    const pred = st.constructs.filter(c => c.role !== "outcome"), outc = st.constructs.filter(c => c.role === "outcome"), aw = st.awareness && st.awareness.enabled;
    const attnOn = !!(st.quality && st.quality.attention) && pred.length > 0, attnC = attnOn ? pred[0].code : null, attnAt = attnOn ? Math.max(0, pred[0].items.length - 1) : -1;
    const order = aw ? st.awareness.recognition.map((_, i) => i).sort(() => Math.random() - 0.5) : [];
    const steps = [{ t: "intro" }, { t: "demo" }].concat(pred.map(c => ({ t: "con", c })), aw && st.awareness.recall.length ? [{ t: "recall" }] : [], aw ? [{ t: "recog" }] : [], st.touchpoints.length ? [{ t: "tp" }] : [], outc.map(c => ({ t: "con", c })));
    const ans = { demo: {}, items: {}, recall: aw ? st.awareness.recall.map(() => "") : [], recognition: [], touchpoints: [] }, t0 = Date.now();
    const likRow = (key, text, cur) => `<div class="q"><p>${esc(text)}</p><div class="lik" style="--pts:${pts}" role="radiogroup" aria-label="${esc(text)}">${st.scale.labels.map((l, v) => `<button type="button" data-key="${esc(key)}" data-v="${v + 1}" aria-pressed="${cur === v + 1}" title="${esc(l)}">${v + 1}</button>`).join("")}</div><div class="likl"><span>${esc(st.scale.labels[0])}</span><span>${esc(st.scale.labels[pts - 1])}</span></div></div>`;
    let k = 0;
    const pts = st.scale.points;
    const draw = () => {
      const s = steps[k], prog = Math.round(k / (steps.length - 1) * 100);
      let body = "";
      if (s.t === "intro") body = `<h1>${esc(st.name)}</h1><p style="font-size:18px">${esc(st.intro)}</p><label class="opt" style="margin-top:18px"><input type="checkbox" id="consent"> Razumem svrhu istraživanja i dobrovoljno učestvujem.</label>`;
      if (s.t === "demo") body = `<h2>O vama</h2>${st.demographics.map(d => `<div class="q"><p id="ql_${esc(d.id)}">${esc(d.label)}</p><div class="opts" role="radiogroup" aria-labelledby="ql_${esc(d.id)}">${d.options.map((o, i) => `<label class="opt"><input type="radio" name="dm_${esc(d.id)}" value="${esc(o)}" ${ans.demo[d.id] === o ? "checked" : ""}> ${esc(o)}</label>`).join("")}</div></div>`).join("")}`;
      if (s.t === "con") body = `<h2>${esc(s.c.name)}</h2><p class="mute">Koliko se slažete sa sledećim tvrdnjama? (1 = ${esc(st.scale.labels[0])}, ${pts} = ${esc(st.scale.labels[pts - 1])})</p>${s.c.items.map((it, i) => { const key = s.c.code + "_" + (i + 1); return (s.c.code === attnC && i === attnAt ? likRow("__attn", M.ATTN_TEXT, ans.attn) : "") + likRow(key, it, ans.items[key]); }).join("")}`;
      if (s.t === "recall") body = `<h2>Ko su sponzori?</h2><p class="mute">Za svaku kategoriju napišite naziv brenda koji je sponzorisao događaj. Ako se ne sećate, ostavite prazno – nemojte pogađati niti tražiti na internetu.</p>${st.awareness.recall.map((q, i) => `<div class="q"><label class="f" for="rc${i}">${esc(q.cue)}</label><input type="text" id="rc${i}" value="${esc(ans.recall[i])}" autocomplete="off"></div>`).join("")}`;
      if (s.t === "recog") body = `<h2>Koje brendove ste primetili?</h2><p class="mute">Označite sve brendove koje ste primetili kao sponzore događaja.</p><div class="chips">${order.map(i => `<label class="opt"><input type="checkbox" data-rg="${i}" ${ans.recognition.includes(i) ? "checked" : ""}> ${esc(st.awareness.recognition[i].name)}</label>`).join("")}</div>`;
      if (s.t === "tp") body = `<h2>Gde ste videli logotipe sponzora?</h2><p class="mute">Označite sva mesta koja se sećate.</p><div class="opts">${st.touchpoints.map((t, i) => `<label class="opt"><input type="checkbox" data-tp="${i}" ${ans.touchpoints.includes(i) ? "checked" : ""}> ${esc(t)}</label>`).join("")}</div>`;
      wrap().innerHTML = `<div class="head"><svg width="26" height="26" viewBox="0 0 30 30" aria-hidden="true"><rect x="2" y="16" width="5" height="12" rx="1.5" fill="var(--teal)"/><rect x="9.5" y="9" width="5" height="19" rx="1.5" fill="var(--ink)"/><rect x="17" y="4" width="5" height="24" rx="1.5" fill="#e0995a"/></svg><div style="flex:1"><div class="progress" aria-label="Napredak"><i style="width:${prog}%"></i></div></div><span class="mute">${prog}%</span></div>
        ${body}<div class="err" id="svErr" role="alert"></div>
        <div class="svnav"><button id="svBack" ${k === 0 ? "style=visibility:hidden" : ""}>Nazad</button><button class="pri" id="svNext">${k === steps.length - 1 ? "Pošalji odgovore" : k === 0 ? "Započni" : "Dalje"}</button></div>`;
      $$(".lik button").forEach(b => b.onclick = () => { if (b.dataset.key === "__attn") ans.attn = +b.dataset.v; else ans.items[b.dataset.key] = +b.dataset.v; $$(`.lik button[data-key="${b.dataset.key}"]`).forEach(x => x.setAttribute("aria-pressed", x === b)); });
      $("#svBack").onclick = () => { collect(); k--; draw(); window.scrollTo(0, 0); };
      $("#svNext").onclick = next;
    };
    const collect = () => {
      const s = steps[k];
      if (s.t === "demo") st.demographics.forEach(d => { const c = $(`input[name="dm_${d.id}"]:checked`); if (c) ans.demo[d.id] = c.value; });
      if (s.t === "recall") st.awareness.recall.forEach((_, i) => ans.recall[i] = $("#rc" + i).value.trim());
      if (s.t === "recog") ans.recognition = $$("[data-rg]").filter(c => c.checked).map(c => +c.dataset.rg).sort((a, b) => a - b);
      if (s.t === "tp") ans.touchpoints = $$("[data-tp]").filter(c => c.checked).map(c => +c.dataset.tp);
    };
    const next = async () => {
      collect(); const s = steps[k], err = $("#svErr"); err.textContent = "";
      if (s.t === "intro" && !$("#consent").checked) return err.textContent = "Za nastavak potvrdite saglasnost.";
      if (s.t === "demo" && st.demographics.some(d => !ans.demo[d.id])) return err.textContent = "Molimo odgovorite na sva pitanja.";
      if (s.t === "con" && (s.c.items.some((_, i) => !ans.items[s.c.code + "_" + (i + 1)]) || (s.c.code === attnC && !ans.attn))) return err.textContent = "Molimo ocenite sve tvrdnje.";
      if (k < steps.length - 1) { k++; draw(); window.scrollTo(0, 0); return; }
      const btn = $("#svNext"); btn.disabled = true; btn.textContent = "Slanje…";
      try {
        await state.store.submitResponse(st.id, { ...ans, studyId: st.id, durationSec: Math.round((Date.now() - t0) / 1000) });
        try { localStorage.setItem("mnjenje_done_" + st.id, "1"); } catch (e) {}
        wrap().innerHTML = `<h1>${esc(st.thanks || "Hvala!")}</h1><p class="mute">Možete zatvoriti ovu stranicu.</p>${backLink()}`;
      } catch (e) { btn.disabled = false; btn.textContent = "Pošalji odgovore"; err.textContent = "Slanje nije uspelo: " + e.message + ". Pokušajte ponovo."; }
    };
    let done = false; try { done = localStorage.getItem("mnjenje_done_" + st.id) === "1"; } catch (e) {}
    if (done) { wrap().innerHTML = `<h1>${esc(st.name)}</h1><p>Već ste popunili ovaj upitnik sa ovog uređaja. Hvala!</p><button id="again">Popuni ponovo</button>${backLink()}`; $("#again").onclick = () => { try { localStorage.removeItem("mnjenje_done_" + st.id); } catch (e) {} draw(); }; return; }
    draw();
  }
  function backLink() { return state.store && state.store.kind !== "server" ? `<p style="margin-top:24px"><a href="#upitnik">← Nazad u administraciju</a></p>` : ""; }

  boot().catch(e => { console.error(e); app.innerHTML = `<div class="card"><h3>Aplikacija nije mogla da se pokrene</h3><p>${esc(e.message)}</p></div>`; });
}
