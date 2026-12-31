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

## Pelisivut

Sovelluksessa on **kaksi erillistä pelisivua**, joiden välillä voi vaihtaa yläpalkista milloin tahansa:

1. **Klassikko — [`index.html`](index.html)** *(Helppo & Vaikea versio)*
   - **Helppo versio:** **3 429 arkista ja hauskaa suomenkielistä sanaa** — haaste kasvaa selitettävien sanojen määrästä (`4 → 6 → 8`) ja tiimalasin etenemisestä.
   - **Vaikea versio:** **779 haastavaa ja abstraktia suomenkielistä sanaa** (filosofia, tiede, psykologia, talous, yhteiskunta, kieli ja kulttuuri).
2. **Mysteerisana — [`mysteeri.html`](mysteeri.html)** *(Uusi peli!)*
   - **547 arvattavaa pääsanaa** (ja yli 2 700 yksisanaista vihjettä).
   - Jokaisella vuorolla selittäjä selittää sekoitetussa järjestyksessä sekä **pääsanaan liittyviä vihjesanoja** että **täysin eri aihepiireistä poimittuja hämäyssanoja** (esim. pääsanalle *Karhu* 3 liittyvää sanaa kuten *Hunaja, Metsä, Eläin* + 3 liittymätöntä hämäyssanaa).
   - Kun kaikki vuoron sanat on selitetty, tiimin täytyy hoksata mitkä sanat kuuluvat yhteen ja **arvata yhteinen pääsana** liikkuakseen eteenpäin!
   - Valittavissa yhden klikkauksen pikavalitsimella joko **vaikeutuva reitti (`4 / 6 / 8`)** tai **klassinen `6 sanaa (3+3)`** -reitti.

## Ominaisuudet

- Animoitu, responsiivinen SVG-pelilauta mobiilille ja työpöydälle
- Tumma ja vaalea väriteema (muistetaan selaimessa molemmilla sivuilla)
- Ääniefektit Web Audio API:lla (kello, oikein, ohitus, aikalisä, pääsanan ratkaisu, liike, voitto/häviö)
- Valinnainen pelaajien vuorokierto, esiasetukset ja mukautettavat reitit
- Ei ulkoisia riippuvuuksia — toimii sellaisenaan selaimessa ja offline-tilassa

## Käyttöönotto

### Paikallisesti

Avaa [`index.html`](index.html) tai [`mysteeri.html`](mysteeri.html) suoraan selaimessa tai käynnistä paikallinen palvelin:

```bash
python3 -m http.server 8000
```

ja avaa `http://localhost:8000`.

### GitHub Pages

Voit julkaista pelit suoraan GitHubista selaimessa pelattavaksi:

1. Avaa repositorion **Settings → Pages**.
2. Valitse lähteeksi **Deploy from a branch** → haara `main` ja kansio `/ (root)`.
3. Tallenna — pelit julkaistaan osoitteisiin `https://jusa02.github.io/aika-alias/` ja `https://jusa02.github.io/aika-alias/mysteeri.html`.

## Tiedostorakenne

- `index.html` & `app.js` — Klassinen Aika-Alias (Helppo & Vaikea versio)
- `mysteeri.html` & `app-mystery.js` — Aika-Alias: Mysteerisana -peli
- `styles.css` — Yhteinen vaalea ja tumma teema sekä responsiivinen tyylittely
- `words.js` — Helpon version 3 429 arkisen sanan sanapankki (toimii myös Mysteerisanan hämäyspankkina)
- `words-hard.js` — Vaikean version 779 haastavan sanan sanapankki
- `words-mystery.js` — Mysteerisanan 547 pääsanan ja vihjesanojen pankki + aihepiirisuodatus
