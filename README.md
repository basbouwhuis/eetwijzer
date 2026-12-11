# Eetwijzer

Een lichte, groene, persoonlijke app om je eten en calorieën bij te houden.
Alles werkt lokaal in de browser — geen account, geen server, geen Xcode.

## Wat erin zit

- **Vandaag** — grote voortgangsring voor calorieën (gegeten t.o.v. je
  streefdoel), met ernaast kleine ringen voor water (8 glazen / 2 liter per
  dag) en fruit (2 stuks per dag). Je logboek staat eronder, gegroepeerd per
  moment: Ontbijt, Lunch, Diner, Tussendoor en Fruit. Tik op + om iets toe te
  voegen — per moment zie je tot 5 snelkeuze-chips, automatisch samengesteld
  uit wat je daar zelf het vaakst logt (geen vaste presets meer: hoe meer je
  logt, hoe beter de chips passen), en voor Ontbijt/Lunch/Diner/Tussendoor kun
  je ook "+ Kies recept" gebruiken om uit je volledige favorieten te kiezen.
- **Planning (komende 7 dagen)** — plan 4 momenten per dag (Ontbijt, Lunch,
  Diner, Tussendoor) met favorieten uit je lijst. Plannen voor vandaag logt
  het meteen; andersom vult iets loggen in Vandaag ook automatisch de
  planning van vandaag in. Verwijderen werkt ook beide kanten op: iets
  weghalen uit Vandaag maakt het bijbehorende planningsvakje weer leeg, en
  een vakje leegmaken in Planning verwijdert het ook uit Vandaag. De
  toverstok-knop vult de hele week in één keer aan, met je streefdoel als
  budget per dag en met variatie in basis (rijst/pasta/aardappelen/salade) en
  keuken, zonder een favoriet twee keer te herhalen binnen dezelfde week.
- **Dashboard** — calorieën vandaag, het totaal en gemiddelde van deze week
  als balkjes met een lijn voor je streefdoel, en je gewicht loggen met de
  trend in een grafiekje.
- **Favorieten** — bouw één keer je eigen lijst op: naam, calorieën per
  portie, moment (Ontbijt/Lunch/Diner/Tussendoor/Fruit), en basis en keuken
  — dat laatste zodat automatisch invullen in Planning kan zorgen voor
  afwisseling bij Ontbijt, Lunch, Diner en Tussendoor. Plak een link naar een
  recept en de naam wordt automatisch overgenomen uit de link zelf (geen
  netwerkverzoek, werkt dus ook offline); calorieën vul je altijd zelf in. De
  lijst is onderverdeeld met dezelfde 5 categorieknoppen als bij het loggen,
  zodat je er doorheen kunt bladeren per moment in plaats van door één lange
  gemengde lijst.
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
Safari-balken, en blijft werken zonder internetverbinding. Bij een nieuwe
versie: sluit de app volledig af (swipe hem weg) en open hem opnieuw terwijl
je internet hebt, zodat hij de nieuwste bestanden ophaalt.

## Bekende beperkingen

- Een link naar een recept plakken haalt alleen de naam uit de link zelf
  (het laatste stukje van de url) — er wordt niets van de pagina opgehaald,
  dus calorieën vul je altijd zelf in.
- Geen synchronisatie tussen meerdere toestellen — bewust gekozen voor
  eenvoud en privacy. Gebruik de back-up-functie als je toch wilt overzetten.
