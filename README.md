# Aika-Alias

Suomenkielinen Alias-tyylinen yhteistyöpeli, jossa kaikki pelaajat pelaavat **yhtenä tiiminä aikaa (tiimalasia) vastaan**.

## Pelin idea ja säännöt

Pelilaudalla on kaksi erillistä palloreittiä:

- **Tiimin reitti (vakio):**
  - 6 × `4 sanaa` → 6 × `6 sanaa` → 6 × `8 sanaa` → **Maali (voitto)**
- **Ajan reitti / Tiimalasi (vakio):**
  - 4 × `−1` → 4 × `−2` → 4 × `−3` → 3 × `−5` → **Loppu (häviö)**

### Vuoron kulku

1. Katso tiimin nykyisestä pallosta, montako sanaa vuorolla täytyy selittää (`4`, `6` tai `8`).
2. Vuoro kestää aina **1 minuutin**. Selitä sanoja tiimiläisille sanomatta itse sanaa tai sen osia.
3. Jos **minuutti loppuu kesken**, tiimalasi siirtyy **yhden pallon eteenpäin** Ajan reitillä ja uusi minuutti alkaa heti automaattisesti.
4. Kun kaikki vuoron sanat on saatu selitettyä, tiimi liikkuu **eteenpäin** selitettyjen sanojen verran ja heti sen jälkeen **taaksepäin** sen verran kuin tiimalasin senhetkinen pallo näyttää.
5. **Vuoron päättyessä aika (tiimalasi) liikkuu myös aina yhden pallon eteenpäin** Ajan reitillä (ellei tiimi jo päässyt maaliin).
6. Peli päättyy, kun joko **tiimi pääsee oman reittinsä viimeiseen palloon (voitto)** tai **aika pääsee Ajan reitin viimeiseen palloon (häviö)**.

## Ominaisuudet

- **Kaksi peliversiota yhdellä klikkauksella (Helppo & Vaikea):**
  - **Helppo versio:** **3 429 arkista ja hauskaa suomenkielistä sanaa** — haaste kasvaa selitettävien sanojen määrästä (`4 → 6 → 8`) ja tiimalasin etenemisestä.
  - **Vaikea versio:** **779 haastavaa ja abstraktia suomenkielistä sanaa** (filosofia, tiede, psykologia, talous, yhteiskunta, kieli ja kulttuuri).
- Animoitu, responsiivinen SVG-pelilauta mobiilille ja työpöydälle
- Tumma ja vaalea väriteema (muistetaan selaimessa)
- Ääniefektit Web Audio API:lla (kello, oikein, ohitus, aikalisä, liike, voitto/häviö)
- Valinnainen pelaajien vuorokierto, esiasetukset (*Vakio*, *Pikapeli*, *Maraton*), mukautettavat reitit ja omat lisäsanat
- Ei ulkoisia riippuvuuksia — toimii sellaisenaan selaimessa ja offline-tilassa

## Käyttöönotto

### Paikallisesti

Avaa [`index.html`](index.html) suoraan selaimessa tai käynnistä paikallinen palvelin:

```bash
python3 -m http.server 8000
```

ja avaa `http://localhost:8000`.

### GitHub Pages

Voit julkaista pelin suoraan GitHubista selaimessa pelattavaksi:

1. Avaa repositorion **Settings → Pages**.
2. Valitse lähteeksi **Deploy from a branch** → haara `main` ja kansio `/ (root)`.
3. Tallenna — peli julkaistaan osoitteeseen `https://jusa02.github.io/aika-alias/`.

## Tiedostorakenne

- `index.html` — Pelin käyttöliittymä ja modaalit
- `styles.css` — Vaalea ja tumma teema sekä responsiivinen tyylittely
- `words.js` — Helpon version 3 429 arkisen suomenkielisen sanan sanapankki
- `words-hard.js` — Vaikean version 779 haastavan suomenkielisen sanan sanapankki
- `app.js` — Pelilogiikka, SVG-pelilauta, ajastin, animaatiot ja ääniefektit
