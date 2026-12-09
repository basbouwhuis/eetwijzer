# Eetwijzer — eerste opzet

Een lichte, groene, persoonlijke app om je eten en calorieën bij te houden.
Alles werkt lokaal in de browser — geen account, geen server, geen Xcode.

## Wat erin zit

- **Vandaag** — grote voortgangsring (gegeten t.o.v. je streefdoel), snel
  toevoegen via favoriete items, logboek per maaltijd (ontbijt/lunch/diner/snack).
- **Week** — totaal en gemiddelde calorieën per dag, met een lijn voor je streefdoel.
- **Gewicht** — gewicht loggen en de trend in een grafiekje zien.
- **Recepten & favorieten** — bouw één keer je eigen lijst op (handmatig, of
  plak een link naar een recept — we proberen de calorieën automatisch op te
  halen via de voedingsgegevens die veel receptensites standaard meesturen).
  Lukt automatisch ophalen niet (bijv. omdat de site dit blokkeert), dan kun
  je de tekst van de pagina plakken en halen we eruit wat we kunnen.
- **Instellingen** — streefdoel zelf instellen, of laten berekenen op basis
  van geslacht, leeftijd, lengte, gewicht en beweegniveau. Back-up maken/terugzetten
  als JSON-bestand, en alles wissen.

Je gegevens staan alleen in de opslag van de browser op het toestel waarin je
de app opent (localStorage). Maak af en toe een back-up (Instellingen → Back-up
maken) als je ooit van toestel of browser wisselt.

## Eerst testen op je Mac (zonder iPad, zonder installeren)

Open Terminal, ga naar deze map en start een simpel lokaal webservertje:

```
cd /pad/naar/eetwijzer
python3 -m http.server 8080
```

Open daarna in Safari of Chrome: `http://localhost:8080`

Zo test je de hele app — inclusief de serviceworker/offline-gedrag — precies
zoals hij straks op je iPad werkt. Wijzig je iets in de bestanden, ververs dan
gewoon de pagina. Stop de server met Ctrl+C in Terminal.

(Rechtstreeks het bestand `index.html` dubbelklikken werkt ook voor een snelle
blik, maar dan slaat de browser de app niet offline op — gebruik voor dat
laatste altijd de stappen hierboven.)

## Daarna op je iPad installeren (geen Xcode, geen developer account)

Een PWA installeer je gewoon via Safari — dat is precies waarom we voor dit
format gekozen hebben. Je moet de bestanden wel ergens laten "hosten" op een
adres dat je iPad kan bereiken. Twee opties:

**Optie A — gratis en permanent: GitHub Pages**
1. Maak een gratis GitHub-account (als je die nog niet hebt).
2. Maak een nieuwe repository en upload deze map (alle bestanden in `eetwijzer/`).
3. Zet in de repository-instellingen "GitHub Pages" aan voor die repository.
4. Je krijgt een adres zoals `https://jouwnaam.github.io/eetwijzer/`.
5. Open dat adres in Safari op je iPad → deel-icoon → "Zet op beginscherm".

**Optie B — snel testen, alleen als je Mac aanstaat: zelfde wifi-netwerk**
1. Start op je Mac: `python3 -m http.server 8080` in de `eetwijzer`-map.
2. Zoek het lokale IP-adres van je Mac (Systeeminstellingen → Wi-Fi → Details).
3. Open op je iPad (zelfde wifi!) in Safari: `http://<dat-ip-adres>:8080`.
4. Deel-icoon → "Zet op beginscherm".
   Let op: dit werkt alleen zolang je Mac aanstaat en de server draait, en is
   dus vooral handig om snel te proberen voor je naar optie A gaat.

Na "Zet op beginscherm" opent de app als een volwaardige app-icoon, zonder
Safari-balken, en blijft werken zonder internetverbinding.

## Bekende beperkingen van deze eerste versie

- Het automatisch ophalen van recepten via een link werkt alleen als de
  website dit toestaat vanuit de browser (CORS) en gestructureerde
  voedingsgegevens meestuurt. Veel sites blokkeren dit — de plak-tekst
  invoer is daarom de betrouwbare fallback.
- Geen synchronisatie tussen meerdere toestellen — bewust gekozen voor
  eenvoud en privacy. Gebruik de back-up-functie als je toch wilt overzetten.
