# Mnjenje – softver za istraživanje javnog mnjenja sa integrisanom bazom podataka

Vlasnik: **Smart Match Solutions**

Mnjenje je veb aplikacija za ceo tok istraživanja: od pravljenja upitnika i prikupljanja odgovora, preko baze podataka, do statističke analize. Analiza se zasniva na stručno utemeljenoj metodologiji: modelu putanja i analizi nužnih uslova (NCA). Aplikacija je u vlasništvu agencije Smart Match Solutions.

## Šta aplikacija radi

**Upitnik (graditelj)**
- Konstrukti sa višestavkovnim Likertovim skalama (5 ili 7 stepeni). Uloga konstrukta (prediktor ili ishod) određuje redosled pitanja, što je proceduralna mera protiv pristrasnosti zajedničkog metoda (Podsakoff i sar., 2003).
- Mere svesti o brendovima:
  - potpomognuto prisećanje (kategorija kao podsticaj), sa automatskim prepoznavanjem manjih grešaka u kucanju;
  - prepoznavanje sa liste sa distraktorima, čiji je redosled nasumičan za svakog ispitanika.
- Dodirne tačke: gde su ispitanici videli logotipe.
- Demografska pitanja.
- Hipoteze modela, odnosno putanje prediktor → ishod.
- Gotov šablon modela efikasnosti sponzorstva (INV, EXP, INF, SMP, REC, RCL, ATT, PI i hipoteze H1a–H8).

**Prikupljanje odgovora**
- Javni link `/s/<id>` za ispitanike, prilagođen mobilnom telefonu, sa trakom napretka i proverom da su sva pitanja popunjena.
- Server proverava svaki pristigli odgovor i odbacuje vrednosti van skale i nepostojeća pitanja.
- Ispitanici ne vide tačne odgovore za prisećanje niti koji su brendovi sponzori.

**Analiza** (računa se u pregledaču, za 650 odgovora oko 1 s)
- Pouzdanost i validnost: Cronbach α, kompozitna pouzdanost (CR) i AVE iz prve glavne komponente svake skale.
- Model putanja: standardizovani i nestandardizovani koeficijenti, SE, t, p i R².
- Indirektni efekti sa percentilnim bootstrap 95% intervalima.
- NCA:
  - veličina efekta d po CE-FDH i CR-FDH, uz permutacioni test (do 10.000 permutacija);
  - tabela uskih grla i grafik plafon-linije.
- Pregled hipoteza (prosečan efekat naspram nužnog uslova) i automatski zaključci.

**Izvoz**
- CSV sa svim stavkama i skorovima (za SPSS, Excel i R).
- JSON definicija upitnika.
- CSV izveštaj analize.
- Generisana R skripta za pun CB-SEM (lavaan) sa mernim modelom i NCA na latentnim skorovima.

> **Metodološka napomena:** u aplikaciji se model računa kao model putanja (OLS) na kompozitnim skorovima, tj. prosecima stavki. To je brza, dovoljno tačna procena za praćenje istraživanja. Za objavu potvrdite model pravim CB-SEM-om (AMOS ili R lavaan), za šta aplikacija generiše gotovu R skriptu.

## Struktura

```
mnjenje/
├── backend/
│   ├── main.py            # FastAPI server + SQLite baza + API
│   └── requirements.txt
├── frontend/
│   ├── index.html         # aplikacija (administracija + upitnik za ispitanike)
│   ├── css/app.css
│   └── js/
│       ├── stats.js       # statistika: α, CR, AVE, OLS, bootstrap, NCA
│       ├── model.js       # šablon istraživanja, bodovanje, demo podaci
│       ├── store.js       # sloj za podatke (server / Claude / lokalno)
│       └── app.js         # interfejs
├── tests/
│   ├── stats.test.js      # poređenje statistike sa numpy/scipy (gen_ref.py)
│   ├── model.test.js      # analiza na demo podacima, bodovanje prisećanja
│   ├── test_api.py        # testovi servera (pytest)
│   ├── e2e_test.py        # ceo tok u pravom browseru (Playwright)
│   └── run_e2e.sh
├── Dockerfile
└── README.md
```

## Pokretanje na svom računaru

Potreban je Python 3.10 ili noviji.

```bash
cd backend
pip install -r requirements.txt
MNJENJE_ADMIN_PASSWORD="izaberite-lozinku" uvicorn main:app --port 8000
```

Otvorite http://localhost:8000 i prijavite se lozinkom. Baza se automatski pravi u `backend/data/mnjenje.db`.

Na Windows-u (PowerShell):

```powershell
cd backend
pip install -r requirements.txt
$env:MNJENJE_ADMIN_PASSWORD="izaberite-lozinku"; uvicorn main:app --port 8000
```

## Postavljanje na internet (da ispitanici mogu da popunjavaju)

### Docker (bilo koji server ili VPS)

```bash
docker build -t mnjenje .
docker run -d -p 80:8000 -e MNJENJE_ADMIN_PASSWORD="lozinka" -v mnjenje-data:/data mnjenje   # -v čuva bazu između pokretanja
```

### Render.com, Railway, Fly.io i slični servisi

1. Postavite ceo folder na GitHub.
2. Napravite novi „Web Service“ iz repozitorijuma; servis će prepoznati `Dockerfile`.
3. Dodajte promenljivu okruženja `MNJENJE_ADMIN_PASSWORD`.
4. Dodajte trajni disk (persistent disk / volume) montiran na `/data`. Bez njega se baza briše pri svakom ponovnom pokretanju.

Za sopstveni server dovoljno je pokrenuti Docker kontejner iza postojećeg veb servera (nginx) sa HTTPS-om.

### Promenljive okruženja

| Promenljiva | Značenje | Podrazumevano |
|---|---|---|
| `MNJENJE_ADMIN_PASSWORD` | lozinka istraživača (obavezno) | – |
| `MNJENJE_DB` | putanja do SQLite baze | `backend/data/mnjenje.db` |
| `MNJENJE_SECRET` | tajni ključ za tokene prijave | izveden iz lozinke |
| `PORT` | port (Docker) | 8000 |

## Baza podataka

SQLite sa dve tabele:
- `studies (id, data JSON, created_at, updated_at)`: definicija upitnika;
- `responses (id, study_id, data JSON, created_at, ip_hash)`: jedan red po ispitaniku.

IP adresa se ne čuva, već samo njen kriptografski otisak (za eventualnu proveru duplikata), što je u skladu sa anonimnošću istraživanja. Rezervna kopija je jednostavna: kopirajte fajl `mnjenje.db`.

## API (sažetak)

Interaktivna dokumentacija je dostupna na `/api/docs`.

| Metod | Putanja | Opis |
|---|---|---|
| POST | `/api/login` | prijava → token |
| GET/PUT/DELETE | `/api/studies[/{id}]` | istraživanja (zaštićeno) |
| GET | `/api/studies/{id}/responses` | odgovori (zaštićeno) |
| POST | `/api/studies/{id}/responses/bulk` | uvoz (zaštićeno) |
| GET | `/api/public/studies/{id}` | upitnik za ispitanike (bez tačnih odgovora) |
| POST | `/api/public/studies/{id}/responses` | slanje odgovora |

## Testovi

```bash
pip install pytest httpx playwright numpy scipy
python tests/gen_ref.py && node tests/stats.test.js   # statistika naspram numpy/scipy
node tests/model.test.js                               # demo analiza
python -m pytest tests/test_api.py                     # server
sh tests/run_e2e.sh                                    # ceo tok u browseru
```

## Uvoz postojećih podataka (npr. iz Google Forms)

U kartici **Odgovori** preuzmite „Prazan CSV šablon“, preimenujte kolone iz svog fajla prema šablonu i uvezite ga. Kolone su sledeće:
- stavke: `INV_1`, `INV_2`, …;
- prisećanje: `recall_1`, …;
- prepoznavanje: jedna kolona `recognition`, sa nazivima brendova razdvojenim znakom `|`;
- demografija: `demo_<id>`.

## Napomena o šablonu

Stavke u šablonu su formulisane prema standardnim skalama iz literature (Walraven i sar., 2014; Casaló i sar., 2020; Bearden i sar., 1989; Ohanian, 1990; Gillooly i sar., 2017; Tsiotsou i Alexandris, 2009). Pre terenskog rada prilagodite ih instrumentu koji koristite. Isto važi za kategorije prisećanja i distraktore.

---

© Smart Match Solutions
