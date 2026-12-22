"""End-to-end test u pravom browseru (Playwright + Chrome)."""
import re, sys, os
from playwright.sync_api import sync_playwright, expect
BASE = os.environ.get("BASE", "http://localhost:8765"); SHOTS = os.environ.get("SHOTS", "/tmp/mnj/shots")
errors = []
def log_err(m):
    if m.type == "error" and "401" not in m.text: errors.append(m.text)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
    pg = ctx.new_page(); pg.on("console", log_err); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(BASE + "/"); expect(pg.locator("#pw")).to_be_visible()
    pg.fill("#pw", "pogresno"); pg.click("button[type=submit]"); expect(pg.locator("#loginErr")).to_have_text("Pogrešna lozinka.")
    pg.fill("#pw", "demo123"); pg.click("button[type=submit]")
    expect(pg.locator("h1")).to_contain_text("zaista"); pg.screenshot(path=f"{SHOTS}/01_empty.png")
    # demo -> analiza
    pg.click("#cDemo"); expect(pg.locator("#run")).to_be_visible()
    pg.select_option("#setP", "1000"); pg.click("#run")
    expect(pg.locator("#diag")).to_be_visible(timeout=60000)
    h1 = pg.locator("h1").inner_text(); print("HEADLINE:", h1)
    assert pg.locator("text=Pouzdanost i validnost skala").count() == 1
    assert pg.locator("#diag ellipse").count() >= 4, "dijagram nema čvorove"
    assert pg.locator("text=Pregled hipoteza").count() == 1 and pg.locator("text=Zaključci").count() >= 1
    expect(pg.locator("#grpOut table").first).to_be_visible()                     # poređenje grupa
    assert "kontrolom kvaliteta" in pg.locator(".band .mute").first.inner_text()   # nepouzdani isključeni
    pg.screenshot(path=f"{SHOTS}/02_analiza.png", full_page=True)
    pg.select_option("#ncaSel", index=12); pg.wait_for_timeout(300)
    pg.locator("#ncaPlot").screenshot(path=f"{SHOTS}/03_nca.png")
    # pregled demo
    pg.click("nav.tabs a[data-view=pregled]"); expect(pg.locator(".kpi").first).to_be_visible(); pg.screenshot(path=f"{SHOTS}/04_pregled.png", full_page=True)
    # izvoz
    pg.click("nav.tabs a[data-view=izvoz]")
    with pg.expect_download() as d: pg.click("#xCsv")
    csv = open(d.value.path(), encoding="utf-8-sig").read().splitlines(); print("CSV rows:", len(csv), "cols:", len(csv[0].split(",")))
    assert len(csv) == 651
    with pg.expect_download() as d: pg.click("#xRep")
    assert "NCA" in open(d.value.path(), encoding="utf-8-sig").read()
    assert "lavaan" in pg.locator("pre").inner_text()
    pg.screenshot(path=f"{SHOTS}/05_izvoz.png")
    # izveštaj za klijenta i link samo za pregled
    pg.click("nav.tabs a[data-view=izvestaj]"); expect(pg.locator(".report #diag ellipse").first).to_be_visible(timeout=60000)
    assert pg.locator(".report .rsec").count() >= 7
    pg.click("#mkCl"); expect(pg.locator("#copyCl")).to_be_visible()
    client_link = pg.locator(".band .card .mute").filter(has_text="/k/").inner_text().strip(); print("CLIENT LINK:", client_link)
    cc = b.new_context(viewport={"width": 1280, "height": 900}); cp = cc.new_page(); cp.on("pageerror", lambda e: errors.append("CLIENT " + str(e)))
    cp.goto(client_link); expect(cp.locator(".report #diag ellipse").first).to_be_visible(timeout=60000)
    assert not cp.locator("nav.tabs").is_visible() and cp.locator("#pw").count() == 0
    assert "Pristup za klijenta" in cp.locator(".band").inner_text()
    cc.close()
    # novo istraživanje iz šablona
    pg.click("nav.tabs a[data-view=istrazivanja]"); pg.click("#nTpl"); expect(pg.locator("#stName")).to_be_visible()
    pg.fill("#stName", "E2E test istraživanje"); pg.click("#saveSt"); expect(pg.locator(".toast")).to_contain_text("sačuvan")
    pg.screenshot(path=f"{SHOTS}/06_upitnik.png", full_page=True)
    link = pg.locator(".band .mute").filter(has_text="/s/").inner_text().strip(); print("LINK:", link)
    assert pg.locator(".qr svg").count() == 1                                    # QR kod ankete
    # ispitanik u novom kontekstu (bez prijave), mobilni ekran
    rc = b.new_context(viewport={"width": 390, "height": 844}); rp = rc.new_page(); rp.on("pageerror", lambda e: errors.append("SURVEY " + str(e)))
    rp.goto(link); expect(rp.locator("#consent")).to_be_visible(); rp.screenshot(path=f"{SHOTS}/07_sv_intro.png")
    rp.click("#svNext"); expect(rp.locator("#svErr")).to_contain_text("saglasnost")
    rp.check("#consent"); rp.click("#svNext")
    for grp in rp.locator(".opts[role=radiogroup]").all(): grp.locator("input").nth(1).check()
    rp.screenshot(path=f"{SHOTS}/08_sv_demo.png"); rp.click("#svNext")
    step = 0
    while True:
        h2 = rp.locator("h2").inner_text()
        if rp.locator(".lik").count():
            rp.click("#svNext"); expect(rp.locator("#svErr")).to_contain_text("ocenite")  # validacija
            for i, lk in enumerate(rp.locator(".lik").all()):
                if lk.locator("button").first.get_attribute("data-key") == "__attn": lk.locator("button").nth(1).click()   # kontrolno pitanje: tačno (2)
                else: lk.locator("button").nth(3 if i % 2 else 4).click()
            if step == 0: rp.screenshot(path=f"{SHOTS}/09_sv_likert.png", full_page=True)
        elif "sponzori" in h2:
            rp.fill("#rc0", "beosport"); rp.fill("#rc3", "Akva gala"); rp.fill("#rc6", "Nike"); rp.screenshot(path=f"{SHOTS}/10_sv_recall.png")
        elif "brendove" in h2:
            for name in ["Beosport", "Aqua Gala", "Frutabela", "Rosa"]: rp.locator("label.opt", has_text=name).locator("input").check()
            rp.screenshot(path=f"{SHOTS}/11_sv_recog.png")
        elif "logotipe" in h2:
            rp.locator("label.opt", has_text="Majice").locator("input").check(); rp.locator("label.opt", has_text="Cilj").locator("input").check()
        last = rp.locator("#svNext").inner_text().startswith("Pošalji")
        rp.click("#svNext"); step += 1
        if last: break
    expect(rp.locator("h1")).to_contain_text("Hvala"); rp.screenshot(path=f"{SHOTS}/12_sv_thanks.png")
    rp.reload(); expect(rp.locator("text=Već ste popunili")).to_be_visible()
    # nazad kod istraživača: odgovor i skorovi
    pg.click("nav.tabs a[data-view=odgovori]"); pg.reload(); pg.click("nav.tabs a[data-view=odgovori]")
    expect(pg.locator("tbody tr")).to_have_count(1)
    cells = pg.locator("tbody tr td").all_inner_texts(); print("ROW:", cells)
    hdr = pg.locator("thead th").all_inner_texts(); row = dict(zip(hdr, cells))
    assert row["REC"] == "3", row      # Beosport, Aqua Gala, Frutabela (Rosa je distraktor)
    assert row["RCL"] == "2", row      # beosport + Akva gala (Nike pogrešno)
    assert row["TP"] == "2", row
    assert "prebrzo" in row["Kvalitet"] and "kontrolno" not in row["Kvalitet"], row   # test traje kraće od 120 s
    pg.screenshot(path=f"{SHOTS}/13_odgovori.png")
    # mobilni prikaz analize demo podataka
    mp = b.new_context(viewport={"width": 390, "height": 844}).new_page(); mp.on("pageerror", lambda e: errors.append("MOB " + str(e)))
    mp.goto(BASE + "/"); mp.fill("#pw", "demo123"); mp.click("button[type=submit]")
    mp.select_option("#studySelect", index=1); mp.wait_for_timeout(500); mp.goto(BASE + "/#analiza"); mp.select_option("#setP", "1000"); mp.click("#run"); expect(mp.locator("#diag")).to_be_visible(timeout=60000)
    w = mp.evaluate("document.documentElement.scrollWidth"); print("mobile scrollWidth:", w); assert w <= 392, "horizontalni skrol na mobilnom"
    mp.screenshot(path=f"{SHOTS}/14_mob_analiza.png", full_page=True)
    b.close()
print("CONSOLE/PAGE ERRORS:", errors)
sys.exit(1 if errors else 0)
