# Sage Home
Open het dashboard en tik op de woning voor dag en nacht. De tegels openen de lampen en de robotdemo. Via Robot en Kaart bereik je de begane grond. Meer opent de verbindingen. Gebruik de thuisknop op de robotpagina om terug te gaan. Alle waarden op het startscherm zijn voorbeelden.

Open index.html in een moderne browser. Kies Licht, Donker of Systeem en daarna Valetudo, Home Assistant of de demo. Alleen het thema en de demogegevens blijven lokaal bewaard. Gebruik de demo om de plattegrond, planning en statistieken te bekijken. De galerij toont alle 24 schermen met voorbeeldgegevens.

## Valetudo

Vul het basisadres van je eigen robot in, zonder API-pad. De browser leest GET /api/v2/robot/state/attributes. Voor de vier bevestigde opdrachten gebruikt de app PUT /api/v2/robot/capabilities/BasicControlCapability. Alles starten betreft de volledige woning. De kaart en timers horen bij de demo en sturen geen opdrachten. De app installeert geen firmware. Directe toegang vereist dat de browser het verzoek toestaat. Gebruik HTTPS voor Basic-authenticatie in de browser.

## Optionele lokale server

Voor een browser die de API blokkeert kun je de app vanaf dezelfde lokale server laten laden als de API. Met Node 24 kun je lokaal testen met onderstaande opdracht. Vervang het voorbeeldadres.

    VALETUDO_URL=http://192.168.1.50 node server.cjs

Open http://127.0.0.1:8098 en kies Valetudo. De server gebruikt het ingestelde adres.

Voor Unraid, bouw de Dockerfile met docker build -t sage-vacuum . en gebruik containerpoort 8098. Stel VALETUDO_URL in op het basisadres van de robot. Stel APP_ORIGIN in op het exacte browseradres van de app inclusief protocol en eventuele poort. Behoud de oorspronkelijke Host bij een reverse proxy. Optioneel kun je VALETUDO_USER en VALETUDO_PASSWORD aan de server meegeven. Gebruik hiervoor een beveiligde verbinding met de robot. De server heeft geen eigen gebruikerslogin. Beperk toegang tot vertrouwde gebruikers met authenticatie op je interne proxy en scherm de containerpoort af. Iedereen met toegang kan de robot bedienen.

## Home Assistant

Gebruik het HTTPS-basisadres en een langlevend toegangstoken uit je eigen profiel. De app gebruikt de WebSocket-API om de status van lampen en robotstofzuigers uit te lezen. Het token wordt niet opgeslagen. Ga via de terugknop naar Mijn woning om ook Valetudo te verbinden. Beide verbindingen mogen tegelijk actief zijn. Na herladen moet je opnieuw verbinden. Via Home Assistant en Bekijk voorbeeldwoning test je de indeling zonder token.

## Tests

node test.cjs test de schermlogica met een nagebootste Home Assistant verbinding. node localtest.cjs test de lokale server met een tijdelijke Valetudo simulator op de loopback-interface. node build.cjs maakt de losse HTML in de bovenliggende map. De server is alleen bij gebruik van de servervariant nodig.
