/*
 * Mnjenje – šablon istraživanja, bodovanje odgovora i demo podaci
 */
(function (root) {
  "use strict";
  const Stats = root.Stats || (typeof require !== "undefined" ? require("./stats.js") : null);

  function uid(prefix) { return (prefix || "") + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  // ---------- šablon: model efikasnosti sponzorstva (OCR) ----------
  function sponsorshipTemplate() {
    return {
      id: uid("st-"),
      name: "Efikasnost sponzorstva – Tribalion OCR",
      description: "Model: uključenost, izloženost, uticaj influensera i prisustvo sponzora na društvenim mrežama → prepoznavanje i potpomognuto prisećanje → stav prema sponzorima → namera kupovine.",
      status: "open",
      quality: { minSec: 120, attention: true, exclude: true },
      createdAt: new Date().toISOString(),
      intro: "Hvala što učestvujete u istraživanju o sponzorima Tribalion OCR trke. Upitnik je anoniman i traje oko 8 minuta. Ne postoje tačni ni pogrešni odgovori, a podaci se analiziraju isključivo zbirno.",
      thanks: "Hvala na učešću! Vaši odgovori su sačuvani.",
      scale: { points: 5, labels: ["Uopšte se ne slažem", "Ne slažem se", "Niti se slažem niti se ne slažem", "Slažem se", "Potpuno se slažem"] },
      demographics: [
        { id: "pol", label: "Pol", options: ["Muški", "Ženski", "Ne želim da se izjasnim"] },
        { id: "starost", label: "Starost", options: ["18–24", "25–34", "35–44", "45–54", "55+"] },
        { id: "mesto", label: "Mesto stanovanja", options: ["Beograd", "Novi Sad", "Niš", "Kragujevac", "Drugo mesto u Srbiji", "Inostranstvo"] },
        { id: "obrazovanje", label: "Najviši završeni nivo obrazovanja", options: ["Srednja škola", "Osnovne studije", "Master studije", "Doktorske studije"] },
        { id: "prihod", label: "Lični mesečni prihod", options: ["Do 500 EUR", "500–1.000 EUR", "1.000–1.500 EUR", "Preko 1.500 EUR", "Ne želim da odgovorim"] },
        { id: "ucesca", label: "Na koliko Tribalion trka ste učestvovali?", options: ["Nijednoj (navijač/pratilac)", "1", "2–3", "4 ili više"] }
      ],
      constructs: [
        { code: "INV", name: "Uključenost u OCR", role: "predictor", items: [
          "Uživam da razgovaram o OCR trkama sa prijateljima.",
          "OCR trke su važan deo mog života.",
          "Redovno pratim vesti i dešavanja u vezi sa OCR trkama.",
          "Veliki deo slobodnog vremena posvećujem pripremama za OCR trke.",
          "Učešće u OCR trkama govori nešto o tome ko sam.",
          "OCR trke mi pružaju zadovoljstvo i ispunjenje."] },
        { code: "EXP", name: "Izloženost događaju", role: "predictor", items: [
          "Zainteresovan/a sam za Tribalion OCR trku.",
          "Redovno pratim Tribalion OCR trku i njene aktivnosti."] },
        { code: "INF", name: "Uticaj influensera", role: "predictor", items: [
          "Pratim influensere koji promovišu sportske brendove i proizvode.",
          "Preporuke sportskih influensera smatram pouzdanim.",
          "Sportski influenseri utiču na moje mišljenje o sportskim brendovima.",
          "Influenseri su uticali na moju odluku da učestvujem na OCR trkama.",
          "Preporuke influensera povećavaju moje interesovanje za Tribalion OCR trku.",
          "Zbog influensera sam se zainteresovao/la za brendove povezane sa Tribalion OCR trkom.",
          "Kupio/la sam proizvod brenda povezanog sa Tribalion OCR trkom na preporuku influensera."] },
        { code: "SMP", name: "Prisustvo sponzora na društvenim mrežama", role: "predictor", items: [
          "Primećujem objave sponzora Tribalion trke na društvenim mrežama.",
          "Pratim naloge sponzora Tribalion trke na društvenim mrežama.",
          "Lajkujem, komentarišem ili delim objave sponzora Tribalion trke.",
          "Oglasi sponzora na društvenim mrežama podstiču me da istražim njihove proizvode."] },
        { code: "ATT", name: "Stav prema sponzorima", role: "outcome", items: [
          "Sponzori Tribalion trke su brendovi koje cenim.",
          "Imam pozitivno mišljenje o proizvodima sponzora Tribalion trke.",
          "Sponzorstvo čini da mi se proizvodi i usluge sponzora Tribalion trke više dopadaju.",
          "Dobro je što kompanije sponzorišu Tribalion OCR trku.",
          "Sponzorstvo Tribalion trke doprinosi kvalitetu događaja.",
          "Cenim kompanije koje podržavaju OCR trke.",
          "Sponzorstvo Tribalion trke pozitivno utiče na moju sliku o sponzorima."] },
        { code: "PI", name: "Namera kupovine", role: "outcome", items: [
          "Verovatno ću kupiti proizvode sponzora Tribalion trke.",
          "Sledeći put kada mi bude potreban proizvod iz te kategorije, razmotriću sponzore Tribalion trke.",
          "Radije ću kupiti proizvod sponzora nego konkurentskog brenda.",
          "Preporučiću proizvode sponzora Tribalion trke drugima.",
          "Spreman/na sam da probam nove proizvode sponzora Tribalion trke."] }
      ],
      awareness: {
        enabled: true,
        recall: [
          { cue: "Lanac prodavnica sportske opreme", answers: ["Beosport"] },
          { cue: "Sokovi i voćni napici", answers: ["Frutabela"] },
          { cue: "Poljoprivredna i prehrambena kompanija", answers: ["Delta Agrar", "Delta"] },
          { cue: "Flaširana voda", answers: ["Aqua Gala", "Akva Gala"] },
          { cue: "Distributer sportske opreme i obuće", answers: ["Pansport", "Pan sport"] },
          { cue: "Slušalice i audio oprema", answers: ["Skullcandy", "Skulkendi"] },
          { cue: "Proteinski proizvodi i suplementi", answers: ["Zottprotein", "Zott protein", "Zott"] },
          { cue: "Sportski TV kanal (medijski partner)", answers: ["SportKlub", "Sport Klub", "Sport club"] },
          { cue: "Radio stanica (medijski partner)", answers: ["SuperFM", "Super FM"] }
        ],
        recognition: [
          { name: "Beosport", sponsor: true }, { name: "Frutabela", sponsor: true }, { name: "Delta Agrar", sponsor: true },
          { name: "Aqua Gala", sponsor: true }, { name: "Pansport", sponsor: true }, { name: "Skullcandy", sponsor: true },
          { name: "Zottprotein", sponsor: true },
          { name: "Rosa", sponsor: false }, { name: "Garmin", sponsor: false }, { name: "Red Bull", sponsor: false }
        ]
      },
      touchpoints: ["Majice za trku", "Cilj (finish linija)", "Backwall (zid za fotografisanje)", "Prepreke na stazi", "Društvene mreže"],
      paths: [
        { from: "INV", to: "REC", label: "H1a" }, { from: "INV", to: "RCL", label: "H1b" },
        { from: "EXP", to: "REC", label: "H2a" }, { from: "EXP", to: "RCL", label: "H2b" },
        { from: "INF", to: "REC", label: "H3a" }, { from: "INF", to: "RCL", label: "H3b" },
        { from: "INF", to: "ATT", label: "H4" },
        { from: "SMP", to: "REC", label: "H5a" }, { from: "SMP", to: "RCL", label: "H5b" },
        { from: "SMP", to: "ATT", label: "H6" },
        { from: "REC", to: "ATT", label: "H7a" }, { from: "RCL", to: "ATT", label: "H7b" },
        { from: "ATT", to: "PI", label: "H8" }
      ]
    };
  }

  function blankStudy() {
    return {
      id: uid("st-"), name: "Novo istraživanje", description: "", status: "open", createdAt: new Date().toISOString(), quality: { minSec: 90, attention: false, exclude: true },
      intro: "Hvala što učestvujete u istraživanju. Upitnik je anoniman i podaci se analiziraju zbirno.",
      thanks: "Hvala na učešću!",
      scale: { points: 5, labels: ["Uopšte se ne slažem", "Ne slažem se", "Niti se slažem niti se ne slažem", "Slažem se", "Potpuno se slažem"] },
      demographics: [{ id: "pol", label: "Pol", options: ["Muški", "Ženski", "Ne želim da se izjasnim"] }],
      constructs: [{ code: "K1", name: "Konstrukt 1", role: "predictor", items: ["Prva tvrdnja.", "Druga tvrdnja.", "Treća tvrdnja."] }],
      awareness: { enabled: false, recall: [], recognition: [] },
      touchpoints: [], paths: []
    };
  }

  // ---------- bodovanje ----------
  function norm(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "dj").replace(/[^a-z0-9]/g, "");
  }
  function levenshtein(a, b) {
    if (a === b) return 0; const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  function recallMatch(given, answers) {
    const g = norm(given); if (g.length < 2) return false;
    return answers.some(a => { const t = norm(a); if (!t) return false; const tol = t.length >= 8 ? 2 : t.length >= 5 ? 1 : 0; return g === t || levenshtein(g, t) <= tol || (g.length >= 4 && t.includes(g) && g.length / t.length > 0.6); });
  }
  function scoreResponse(study, r) {
    const out = {};
    for (const c of study.constructs) {
      const vals = c.items.map((_, i) => Number(r.items && r.items[c.code + "_" + (i + 1)])).filter(v => v >= 1);
      out[c.code] = vals.length === c.items.length ? Stats.mean(vals) : null;
    }
    if (study.awareness && study.awareness.enabled) {
      const sel = new Set(r.recognition || []);
      out.REC = study.awareness.recognition.reduce((s, b, i) => s + (b.sponsor && sel.has(i) ? 1 : 0), 0);
      out.FA = study.awareness.recognition.reduce((s, b, i) => s + (!b.sponsor && sel.has(i) ? 1 : 0), 0);
      out.RCL = study.awareness.recall.reduce((s, q, i) => s + (recallMatch((r.recall || [])[i], q.answers) ? 1 : 0), 0);
    }
    if (study.touchpoints && study.touchpoints.length) out.TP = (r.touchpoints || []).length;
    return out;
  }
  // Sve promenljive dostupne za model
  function modelVariables(study) {
    const v = study.constructs.map(c => ({ code: c.code, name: c.name, type: "latent" }));
    if (study.awareness && study.awareness.enabled) { v.push({ code: "REC", name: "Prepoznavanje (recognition)", type: "observed" }); v.push({ code: "RCL", name: "Potpomognuto prisećanje (aided recall)", type: "observed" }); }
    if (study.touchpoints && study.touchpoints.length) v.push({ code: "TP", name: "Broj zapaženih dodirnih tačaka", type: "observed" });
    return v;
  }
  function varName(study, code) { const v = modelVariables(study).find(x => x.code === code); return v ? v.name : code; }
  // Skup podataka za analizu (samo potpuni odgovori)
  function buildDataset(study, responses) {
    const codes = modelVariables(study).map(v => v.code), data = {}; codes.forEach(c => data[c] = []);
    const itemCols = {}; study.constructs.forEach(c => c.items.forEach((_, i) => itemCols[c.code + "_" + (i + 1)] = []));
    let used = 0;
    for (const r of responses) {
      const s = scoreResponse(study, r);
      if (codes.some(c => s[c] === null || s[c] === undefined || isNaN(s[c]))) continue;
      codes.forEach(c => data[c].push(s[c]));
      Object.keys(itemCols).forEach(k => itemCols[k].push(Number(r.items[k])));
      used++;
    }
    return { data, itemCols, n: used, excluded: responses.length - used };
  }

  // ---------- kontrola kvaliteta odgovora ----------
  const ATTN_VALUE = 2, ATTN_TEXT = "Kontrolno pitanje: za ovu tvrdnju označite odgovor 2.";
  function qualityCfg(study) {
    const q = (study && study.quality) || {};
    return { minSec: Number(q.minSec) > 0 ? Number(q.minSec) : 120, attention: !!q.attention, exclude: q.exclude !== false };
  }
  // Oznake: "brzo" (prebrzo popunjavanje), "isto" (isti odgovor na svim tvrdnjama), "paznja" (pogrešan odgovor na kontrolno pitanje)
  function qualityFlags(study, r) {
    const cfg = qualityCfg(study), f = [];
    if (r.durationSec && r.durationSec < cfg.minSec) f.push("brzo");
    const vals = Object.values(r.items || {}).map(Number).filter(v => v >= 1);
    if (vals.length >= 6 && vals.every(v => v === vals[0])) f.push("isto");
    if (cfg.attention && r.attn !== undefined && r.attn !== null && r.attn !== "" && Number(r.attn) !== ATTN_VALUE) f.push("paznja");
    return f;
  }
  function qualitySplit(study, responses) {
    const cfg = qualityCfg(study), kept = [], flagged = [], counts = { brzo: 0, isto: 0, paznja: 0 };
    for (const r of responses) {
      const f = qualityFlags(study, r); f.forEach(k => counts[k]++);
      if (f.length) flagged.push(r);
      if (!(f.length && cfg.exclude)) kept.push(r);
    }
    return { cfg, kept, flagged, counts, excluded: responses.length - kept.length };
  }

  // ---------- demo podaci (sintetički, za isprobavanje) ----------
  function demoResponses(study, n, seed) {
    const rand = Stats.rng(seed || 4242), qrand = Stats.rng((seed || 4242) + 17);
    const gauss = () => { let u = 0, v = 0; while (!u) u = rand(); while (!v) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const pick = (arr, w) => { if (!w) return arr[Math.floor(rand() * arr.length)]; let r = rand() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < arr.length; i++) { r -= w[i]; if (r <= 0) return arr[i]; } return arr[arr.length - 1]; };
    const likert = v => Math.max(1, Math.min(study.scale.points, Math.round(v)));
    const out = [], t0 = Date.now() - 1000 * 60 * 60 * 24 * 20;
    for (let k = 0; k < n; k++) {
      const g = gauss(), inv = 3.6 + 0.8 * (0.6 * g + 0.8 * gauss()), exp = 3.7 + 0.8 * (0.5 * g + 0.85 * gauss());
      const dig = gauss(), inf = 2.6 + 1.0 * (0.5 * dig + 0.85 * gauss()), smp = 3.0 + 0.95 * (0.5 * dig + 0.85 * gauss());
      const lat = { INV: inv, EXP: exp, INF: inf, SMP: smp };
      // svest: prepoznavanje uglavnom visoko; prisećanje ograničeno izloženošću (nužan uslov)
      const recP = Math.min(0.95, Math.max(0.05, 0.42 + 0.05 * (inv - 3.6) + 0.05 * (exp - 3.7) + 0.07 * (smp - 3) + 0.08 * gauss()));
      const cap = Math.max(0, Math.min(1, (exp - 2) / 3)) * Math.max(0, Math.min(1, (smp - 1.3) / 3));
      const rclP = Math.max(0, Math.min(0.9, cap * (0.25 + 0.06 * (inv - 3.6) + 0.12 * gauss() + 0.12)));
      const att = 3.1 + 0.42 * (smp - 3) + 0.28 * (inf - 2.6) + 0.45 * gauss();
      const attC = Math.min(att, 1.6 + 1.1 * smp); // prisustvo na mrežama kao nužan uslov stava
      const pi = 0.25 + 0.85 * attC + 0.35 * gauss();
      lat.ATT = attC; lat.PI = Math.min(pi, attC + 0.9);
      const items = {};
      for (const c of study.constructs) {
        const base = lat[c.code] !== undefined ? lat[c.code] : 3 + gauss();
        c.items.forEach((_, i) => items[c.code + "_" + (i + 1)] = likert(base + 0.55 * gauss()));
      }
      const r = { id: uid("r-"), studyId: study.id, createdAt: new Date(t0 + k * 1000 * 60 * 44).toISOString(), demo: {}, items, recall: [], recognition: [], touchpoints: [], durationSec: Math.round(300 + 300 * rand()), synthetic: true };
      for (const d of study.demographics) r.demo[d.id] = d.id === "pol" ? pick(d.options, [59.5, 39, 1.5]) : d.id === "mesto" ? pick(d.options, [50.5, 12, 8, 7, 20, 2.5]) : pick(d.options);
      if (study.awareness && study.awareness.enabled) {
        study.awareness.recognition.forEach((b, i) => { if (b.sponsor ? rand() < recP : rand() < 0.06) r.recognition.push(i); });
        study.awareness.recall.forEach(q => {
          if (rand() < rclP) { let a = q.answers[0]; if (rand() < 0.2) a = a.toLowerCase(); if (rand() < 0.1 && a.length > 6) a = a.slice(0, -1); r.recall.push(a); }
          else r.recall.push(rand() < 0.25 ? pick(["ne znam", "Nike", "Coca-Cola", "-", ""]) : "");
        });
      }
      const tpP = [0.85, 0.82, 0.63, 0.34, 0.79];
      (study.touchpoints || []).forEach((_, i) => { if (rand() < (tpP[i] !== undefined ? tpP[i] : 0.6) * (0.8 + 0.08 * (exp - 3.7))) r.touchpoints.push(i); });
      // mali broj nepouzdanih ispitanika, iz posebnog generatora (ne menja ostale podatke)
      const u = qrand();
      if (u < 0.03) r.durationSec = Math.round(45 + 60 * qrand());
      else if (u < 0.055) { const v = qrand() < 0.5 ? 5 : 4; Object.keys(r.items).forEach(k => r.items[k] = Math.min(v, study.scale.points)); r.attn = v; }
      if (study.quality && study.quality.attention && r.attn === undefined) r.attn = qrand() < 0.96 ? ATTN_VALUE : [1, 3, 4, 5][Math.floor(qrand() * 4)];
      out.push(r);
    }
    return out;
  }

  const Model = { uid, sponsorshipTemplate, blankStudy, norm, levenshtein, recallMatch, scoreResponse, modelVariables, varName, buildDataset, demoResponses, qualityCfg, qualityFlags, qualitySplit, ATTN_VALUE, ATTN_TEXT };
  if (typeof module !== "undefined" && module.exports) module.exports = Model; else root.Model = Model;
})(typeof window !== "undefined" ? window : globalThis);
