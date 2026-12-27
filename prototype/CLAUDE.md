# Sage Home
Gebruik index.html als interactieve referentie en Sage-Home-Galerij.html om alle 24 schermen in licht en donker te bekijken. Volg de implementatie in app.js en style.css. Gebruik één scherm tegelijk op mobiel en desktop. Houd de demo strikt gescheiden van werkelijke opdrachten. Bewaar Valetudo als onafhankelijke bron naast Home Assistant.

## Ontwerp

Gebruik de kleurvariabelen uit :root en .dark voor alle onderdelen. De ontwerpmaten schalen mee met de breedte van het scherm. Eén cqw is 1 procent van de containerbreedte. Gebruik de gedeelde functies top, nav, line, values en sheet voor koppen, navigatie, lijsten, meetwaarden en keuzemenu’s. De hoofdnavigatie heeft vijf vaste bestemmingen. Toon die balk op de hoofdpagina’s. Bewaar de focus bij de taak in de timereditor en de introductie. Gebruik de visuele thema’s ook voor dialoogvensters.

De vier afbeeldingen island, coffee, table en patio in assets/products zijn de voorbeelden voor kookeiland, koffiecorner, eettafel en pui. Maak de keuze van een afbeelding later instelbaar per Home Assistant entiteit. Gebruik SVG pictogrammen met currentColor. Bewerk de paden in make-icons.cjs en draai node make-icons.cjs om icons.js en de SVG bestanden synchroon te houden.

## Kamerkaart

Gebruik rooms en floor() uit app.js. De vectorpaden volgen schematisch de tekening van de begane grond. De open verbinding tussen keuken en woonkamer is verdeeld in twee zones. De trap en meterkast zijn uitgesloten. De garage is optioneel. De meubels zijn illustratief. De kaart is geen navigatiekaart voor een robot.

Een tik op een kamer of de bijbehorende knop wisselt de selectie. Start is alleen beschikbaar met minstens één kamer. Leg bij de start een kopie vast. Latere wijzigingen gelden voor de volgende ronde. Tijdens het stofzuigen kan de gebruiker pauzeren, hervatten of stoppen. Houd de gekozen kamers zichtbaar. De waarden zijn simulaties. De afbeeldingen zijn illustraties van een zwarte Dreame D10s Pro.

## Integratie

Houd demo en echte bediening gescheiden. Koppel elk lokaal kamernummer via configuratie aan een gecontroleerd segment van de actieve robotkaart. De posities in de array zijn uitsluitend voor de interface. Gebruik ze nooit rechtstreeks als echte segmentnummers. Controleer de mogelijkheden van de gekoppelde Home Assistant integratie en de actuele kaart. Blokkeer de start bij ontbrekende koppelingen. Start nooit het hele huis als een kameropdracht mislukt. Houd geheimen op de server. Toon verbinding, fouten en bevestigde apparaatstatus.

## Controle

Open index.html lokaal. Voer node test.cjs uit voor de statuslogica en node build.cjs voor de zelfstandige HTML. Test de kaart ook met toetsenbord en kleine schermen.

## Timers en historie

Bewaar de weekplanning, gebeurtenissen en rondes in de demo lokaal met sleutel sage-demo-1. Het voorbeeldschema staat uit. De klok gebruikt de tijdzone van de browser. De simulatie controleert elke seconde of een timer aan de beurt is. Bij gelijktijdige timers start de eerste en verschijnt een melding voor de andere. De simulatie rekent twee seconden per fictieve vierkante meter. Een herlaadactie onderbreekt de ronde.

Verplaats planning in productie naar Home Assistant of een permanente server. Controleer tijdzone, zomertijd, dubbele uitvoering en actieve rondes. Gebruik stabiele kamer-ID’s. Haal de statistieken van de laatste 7 en 28 dagen uit echte sessies, zonder de voorbeeldhistorie. Houd afgebroken sessies herkenbaar. Laat de firmwarekaart alleen beschikbare gegevens van de integratie tonen. De knop in de demo toont uitleg en voert geen netwerkverzoek of installatie uit.

Voer node test.cjs uit voor logische tests van navigatie, kaart, timers, dubbele start, historie en updates. De test simuleert de DOM. Test de vormgeving apart op een telefoon.

## Woning en apparaten

Maak Home Assistant een voorziening van de woning. Houd één sessie per installatie aan en gebruik deze voor alle domeinen. Laat een lege categorie de verbinding nooit blokkeren. Behoud de verbinding tijdens het wisselen van modules en bij het instellen van Valetudo. Valetudo is uitsluitend voor de robot. Gebruik een expliciete bronkeuze per robot om dubbele opdrachten te voorkomen. In dit prototype kan alleen Valetudo echte opdrachten versturen.

Toon de domeinen light en vacuum als aparte categorieën. Identificeer entiteiten op basis van installatie en entity_id. Gebruik de namen uit Home Assistant. De voorbeeldwoning bevat fictieve statussen. Voeg later bediening per lamp en ruimte toe. Toon dimmen, kleuren en kleurtemperatuur uitsluitend bij ondersteunde apparaten. Gebruik de bestaande verbinding. Scheid uitsluitend lezen van bedienen en verwerk onbeschikbare entiteiten. Bewaar geen toegangstokens in lokale browseropslag.

## Startscherm

Gebruik de functie dashboard in app.js voor de compositie. De schermvullende illustraties day.webp en night.webp hebben dezelfde uitsnede van 768 bij 1024 pixels. Het zijn vlakke renders. Geen GLB. Plaats ze op dezelfde positie. Een tik op de woning schakelt tussen de voorbeelden. Ontkoppel later het thema van de stand van de zon en de lampstatus. Gebruik afzonderlijke sensorwaarden voor weer, temperatuur, verbruik en opwek. Haal de demo-aanduiding pas weg als de echte waarden bekend zijn. De woning en plattegrond zijn privé. Publiceer deze niet.
