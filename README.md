# Sage Home

Thuisapp voor je woning: lampen uit Home Assistant en de Dreame D10s Pro via Valetudo, in het Sage-ontwerp. Een kleine Node-server houdt beide verbindingen vast, bewaart de geheimen en voert de weekplanning uit. De browser (telefoon, tablet, pc) praat alleen met die server.

```
Browser ──HTTPS/HTTP──▶ Sage Home (Docker op Unraid) ──WebSocket──▶ Home Assistant
                              │  /data: instellingen,     └──REST────▶ Valetudo (robot)
                              │  timers, historie
```

## Schermafbeeldingen

<p align="center">
  <img src="docs/screenshots/mobiel-thuis.webp" width="19%" alt="Thuis op de telefoon">
  <img src="docs/screenshots/mobiel-apparaten.webp" width="19%" alt="Apparaten">
  <img src="docs/screenshots/mobiel-muziek.webp" width="19%" alt="Muziek">
  <img src="docs/screenshots/mobiel-stofzuiger.webp" width="19%" alt="Stofzuigerkaart">
  <img src="docs/screenshots/mobiel-magnetron.webp" width="19%" alt="Magnetron">
</p>

<p align="center"><sub>Telefoon: Thuis · Apparaten · Muziek · Stofzuigerkaart · Magnetron</sub></p>

<p align="center">
  <img src="docs/screenshots/tablet-thuis.webp" width="32%" alt="Thuis op de tablet">
  <img src="docs/screenshots/tablet-apparaten.webp" width="32%" alt="Apparaten op de tablet">
  <img src="docs/screenshots/tablet-rust.webp" width="32%" alt="Rustmodus op de tablet">
</p>

<p align="center"><sub>Tablet: Thuis · Apparaten · Rustmodus</sub></p>

<sub>Gemaakt met de ingebouwde simulator (`node dev/sim.cjs`), dus met voorbeeldgegevens.</sub>

## Wat het doet

- **Thuis**: dag/nacht-illustratie volgens `sun.sun`, buitentemperatuur, binnentemperatuur, verbruik en opwek uit Home Assistant-entiteiten die je zelf kiest.
- **Energie**: verbruik, opwek, teruglevering, gas en de grootste verbruikers per dag, week, maand of jaar. De gegevens komen uit het Energie-dashboard van Home Assistant, dus stel dat daar eerst in.
- **Apparaten** (lampen en mediaspelers): spelers uit Home Assistant per kamer, met aan/uit, afspelen/pauze, vorige/volgende, volume (vloeibare schuif) en bron kiezen. Spelers zonder ruimte zijn standaard verborgen; zet ze aan bij Kamers en apparaten kiezen.
- **Verlichting**: filter op kamer (Alles of één kamer), tegels in twee kolommen met de toestand in tekst en kleur. Tik op een tegel voor de schermvullende bediening: sleep voor helderheid (de opdracht gaat bij loslaten) of tik om te schakelen. Met Wijzig geef je een lamp een eigen naam (alleen in de app; Home Assistant blijft gelijk) en kies je een icoon. Lange namen worden afgekort. Iconen: Lucide (ISC-licentie, `licenses/LUCIDE-LICENSE.txt`) plus een eigen Spots-icoon.
- **Keuken als isometrische tekening**: onder Verlichting tik je op de kop "Keuken ›" voor de kamerpagina met de tekening: tik op een lamp in de tekening om hem te schakelen, en dim met de schuif per lamp. Het licht in de tekening volgt de echte toestand in Home Assistant, ook bij een fysieke schakelaar. Rechtsonder wissel je dag en avond; de lampen veranderen daar niet door. De lampen worden op naam gevonden (Kookeiland, Koffie…, Eettafel, Pui).
- **Agenda**: onder Favorieten op Thuis staat een Vandaag-regel met de lopende of eerstvolgende afspraak. Een tik opent de tijdlijn per week, en een schooldag opent het lesrooster met uitval. Je koppelt agenda's uit Home Assistant onder Meer → Agenda's koppelen, met per agenda een naam, kleur, persoon en soort (agenda of Magister-rooster). Sage Home leest alleen.
- **Muziek**: speel muziek uit Music Assistant af in een of meer kamers. Je hebt een muziekkaart op Thuis, een bibliotheek met afspeellijsten, favorieten, nummers en zoeken, en een detailspeler met kamerkeuze en wat er hierna komt.
- **Taal**: Nederlands of Engels, automatisch volgens de taal van het apparaat.
- **Menu**: kies onder Meer → Menu aanpassen welke drie knoppen tussen Thuis en Meer staan; elke aanmelding heeft haar eigen indeling.
- **Klimaat**: thermostaten en airco's staan onder Apparaten, met de kamertemperatuur groot en wat het apparaat nu doet (verwarmt, koelt, stand-by, uit). In het detail stel je de temperatuur in door te slepen of met − en +, en kies je een stand die het apparaat zelf aanbiedt.
- **Rolluiken**: onder Apparaten, in de kamer uit Home Assistant. Sleep omhoog om te openen en omlaag om te sluiten. Je stuurt pas als je loslaat. Ook volledig open, volledig dicht en Stop (tijdens beweging) zijn mogelijk, maar alleen als de motor dat ondersteunt.
- **Afval**: op Thuis staat onder de temperatuur welke container vandaag of morgen (vanaf 15.00, instelbaar bij Startscherm) aan de weg moet, met de containers naast het huis in de tekening. Gegevens komen van de Afvalwijzer-integratie in Home Assistant.
- **Weeranimatie**: de woning op Thuis is een bewegende tekening met regen (met spetters), sneeuw (blijft liggen), onweer, mist, wolken of helder weer, volgens je weer-entiteit in Home Assistant. Tik op het dak of de lucht voor spetters, een windvlaag of een flits.
- **Weer**: op Thuis beweegt het weer over de woning (regen met spetters, sneeuw, onweer, mist, wolken, zon en sterren). Tik op de temperatuur voor het weerpaneel met uur- en dagverwachting, wind, neerslag, gevoelstemperatuur en vochtigheid. Kies een `weather.*`-entiteit bij Meer → Startscherm.
- **Lampen**: alle `light.*`-entiteiten, gegroepeerd per Home Assistant-ruimte. Tik om te schakelen. Per lamp kun je dimmen, de kleurtemperatuur of kleur instellen (alleen als de lamp dat ondersteunt), een afbeelding kiezen en de lamp verbergen. Er zijn knoppen voor Alles aan en Alles uit, ook per ruimte.
- **Robot**: live status, accu, tijd en oppervlak van de huidige ronde. Daarnaast pauzeren, hervatten, stoppen, terug naar het station, zuigkracht en waterstand.
- **Kaart**: de echte kaart uit Valetudo, opnieuw getekend in Sage-stijl. Tik op kamers om ze te kiezen. Tijdens een ronde zie je live de robot en zijn pad. Je kunt kamers een eigen naam geven en de kaart draaien. Een kamer die niet meer op de kaart staat, start niet, en er is nooit een terugval naar de hele woning.
- **Timers**: de weekplanning draait op de server, ook als de app dicht is. Er is bescherming tegen dubbele starts en gelijktijdige timers, en bij de wintertijd voert het dubbele uur een timer niet twee keer uit.
- **Historie**: elke echte ronde wordt vastgelegd met kamers, duur, m², bron (app, timer of extern) en resultaat (voltooid, gestopt of fout). Je ziet statistieken over 7 en 28 dagen.
- **Onderhoud**: de resterende levensduur van borstels en filter, de geplaatste onderdelen en de Valetudo-versie (alleen uitlezen).
- **Meldingen**: starts, stops, overgeslagen timers en robotfouten.

## Installeren op Unraid

1. Zet deze map op de Unraid-server, bijvoorbeeld in `/mnt/user/appdata/sage-home-src`.
2. Bouw het image: `docker build -t sage-home .`
3. Maak een container aan (Docker → Add Container, Repository `sage-home`), of gebruik `docker compose up -d` met een `.env` op basis van `.env.example`.
   - Poort: containerpoort `8098`
   - Pad: `/data` → `/mnt/user/appdata/sage-home`
   - Variabelen: zie de tabel hieronder
4. Open `http://<unraid-ip>:8098` en zet de app op je beginscherm. Het is een PWA en opent dan zonder browserbalk.

| Variabele | Verplicht | Uitleg |
|---|---|---|
| `HA_URL` | ja* | Basisadres van Home Assistant, bijv. `http://192.168.1.10:8123` |
| `HA_TOKEN` | ja* | Langlevend toegangstoken (Home Assistant → Profiel → Beveiliging) |
| `VALETUDO_URL` | nee | Basisadres van de robotstofzuiger (Valetudo), zonder pad, bijv. `http://192.168.1.50`. Leeg = geen stofzuiger in de app: geen menuknop, favoriet of stofzuigerpagina's. |
| `VALETUDO_USER` / `VALETUDO_PASSWORD` | nee | Alleen als aanmelden in Valetudo aan staat |
| `MA_URL` / `MA_TOKEN` | nee | Music Assistant rechtstreeks, bijv. `http://192.168.1.10:8095` en een langlevend token (MA → Instellingen → Profiel → Beveiliging). Geeft merk en soort per speaker, groeperen volgens MA, favorieten (ster) en wachtrij bewerken. Zonder deze twee loopt muziek via Home Assistant. |
| `APP_ORIGIN` | aanbevolen | Exact adres waarop je de app opent, bijv. `http://192.168.1.20:8098`. De server weigert dan andere hostnamen. |
| `APP_PASSWORD` | nee | Wachtwoord voor de app. Een apparaat blijft daarna een jaar aangemeld. |
| `TZ` | nee | Tijdzone voor de timers, standaard `Europe/Amsterdam` |

\* Zonder Home Assistant toont de app "Niet ingesteld". Valetudo is optioneel.

Tip: maak in Home Assistant een aparte gebruiker voor Sage Home en gebruik het token van die gebruiker.

## Eerste keer instellen

1. **Meer → Kamers en kaart**: geef de kamers uit Valetudo een eigen naam en draai de kaart zo dat hij klopt met hoe jij je huis ziet. Maak je de kaart in Valetudo opnieuw, kies dan de kamers in je timers opnieuw.
2. **Meer → Startscherm**: kies de weer- of buitentemperatuursensor, de binnentemperatuur, het verbruik (bijv. de P1-meter) en de opwek (omvormer).
3. **Lampen**: kies via ⚙︎ op een lamp een passende afbeelding en verberg lampen die je hier niet wilt zien.
4. **Timers**: maak je weekplanning.

## Veiligheid

- Tokens en wachtwoorden staan alleen in de containervariabelen en komen nooit in de browser.
- De server bedient alleen lampen (`light.*`) in Home Assistant. Andere domeinen worden geweigerd.
- De robot wordt alleen via Valetudo bediend. Home Assistant leest de stofzuiger alleen uit, zodat er nooit dubbel wordt gestart.
- Schrijfverzoeken vereisen een eigen header (`X-Sage`) en dezelfde herkomst. Ook gelden een strikte Content-Security-Policy en `X-Frame-Options: DENY`.
- Zonder `APP_PASSWORD` kan iedereen op je netwerk de app gebruiken. Stel een wachtwoord in, of zet de app achter je reverse proxy met authenticatie. Zet hem niet zonder bescherming op internet.

## Ontwikkelen

Je hebt alleen Node 22 of nieuwer nodig, zonder npm-pakketten.

```
npm run dev     # simulators voor Home Assistant en Valetudo + app op http://127.0.0.1:8098
npm test        # 42 integratietests tegen de simulators
npm install     # alleen nodig voor iconen (lucide-static)
npm run icons   # icons.js opnieuw maken uit Lucide via dev/make-icons.cjs
```

| Map | Inhoud |
|---|---|
| `server.cjs` | HTTP-server, API, live updates (Server-Sent Events), aanmelden |
| `lib/ha.cjs` | Home Assistant-WebSocket: statussen, ruimtes, lampen bedienen |
| `lib/robot.cjs` | Valetudo: status, kamers zuigen, standen, rondes vastleggen |
| `lib/energy.cjs` | Energiestatistieken uit Home Assistant (energy/get_prefs + recorder) |
| `lib/map.cjs` | Valetudo-kaart omzetten naar compacte SVG-paden |
| `lib/scheduler.cjs` | Weekplanning |
| `lib/store.cjs` | Opslag in `/data/sage-home.json` en validatie |
| `public/` | De app (HTML, CSS, JS, afbeeldingen, manifest) |
| `dev/sim.cjs` | Simulators voor Home Assistant en Valetudo |
| `prototype/` | Het oorspronkelijke klikbare prototype en de galerij, ter referentie |

De woning en de plattegrond zijn privé. Publiceer deze map niet.
