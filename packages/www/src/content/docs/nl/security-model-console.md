---
title: "Beveiligingsmodel: console, machines en browser"
description: "Hoe de opdrachtdienst, machinepassen en de browser geheimen beschermen, en wat geen enkel ontwerp kan tegenhouden."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: nl
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Beveiligingsmodel: console, machines en browser

Deze pagina behandelt wat een opdracht vanuit de webconsole beschermt, hoe mensen machines bereiken en wat de browser bewaakt. Het bredere model staat in [Beveiligingsmodel](/nl/docs/security-model).

## De opdrachtdienst

De opdrachtdienst voert opdrachten uit voor de [webconsole](/nl/docs/web-console) ([Proxy en executor](/nl/docs/proxy-and-executor)).

- De browser controleert de ondertekende sleutel van de dienst, die in de webapp en de CLI is vastgezet, voordat hij er iets voor verzegelt.
- Wat de browser verzegelt, is gebonden aan de sessie, de organisatie en het doel.
- Sessies eindigen na 30 minuten inactiviteit en na hooguit 8 uur.
- Elke opdracht en haar uitvoer gaan verzegeld heen en weer tussen de browser en de opdrachtdienst, zodat de accountserver daartussen alleen versleutelde tekst doorgeeft.
- [Het volgende deel](#what-the-hosted-command-service-opens-and-for-how-long) vertelt wat de gehoste opdrachtdienst opent.
- Een machine zonder vastgelegde hostidentiteit wordt geweigerd tot een beheerder die één keer vastlegt: scannen en daarna bevestigen.

## Wat de gehoste opdrachtdienst opent, en hoe lang

Een configuratie wordt versleuteld opgeslagen, in afzonderlijke delen. De browser of `rdc` geeft de gehoste opdrachtdienst de sleutels van de delen die een stuk werk opent, verzegeld voor die dienst. De dienst opent deze delen in zijn werkgeheugen. Zolang ze geopend zijn, zijn ze binnen de dienst leesbaar. De gehoste opdrachtdienst ontvangt nooit de organisatiesleutel.

| Werk | Wat de dienst opent | Tot wanneer |
|---|---|---|
| Opdracht op een machine of repository | Die machine of repository en alles waarvan die afhankelijk is, met de inloggegevens en geheimen van de repository's die daarbij horen. Altijd ook de basisdelen: de accountvermelding, de standaardwaarden, de SSH-sleutel van de configuratie, de infrastructuurinstellingen en het statusdeel (netwerk-id's, en het kan certificaatgegevens bevatten) en de lijst met kopieën die rdc op machines heeft achtergelaten | De opdracht is beëindigd, en ook elke taak waarvan ze de voortgang volgt |
| Opdracht die geen machine of repository noemt, zoals `repo list` over alle machines | Alle machines, alle repository's met hun geheimen, datastores, clusters, back-upplannen, tokens van cloudproviders en de basisdelen. Niet het Cloudflare-DNS-token en niet de sleutels van AI-providers | Hetzelfde |
| Opdracht op de configuratie zelf, zoals `config show` of `config set` | De hele configuratie, inclusief de sleutels van alle AI-providers. Enkele van deze opdrachten openen minder. `backup store key set` en `backup store key remove` openen alleen de sleutel van de back-upopslag die ze noemen | Hetzelfde |
| AI-chat | De hele configuratie waarmee de chat werkt: SSH-sleutels, inloggegevens en geheimen van alle repository's, tokens van cloudproviders en het Cloudflare-DNS-token. Het overzicht van verwijderde repository's blijft in de browser. Dat geldt ook voor de sleutels waarmee in de eigen back-upopslagen van de klant kan worden verwijderd. Van de sleutels van AI-providers alleen die in gebruik is, en geen enkele bij een model dat Rediacc levert | Het antwoord is beëindigd, en elke taak en achtergrondtaak die het heeft gestart, is beëindigd |
| Test, modellenlijst en spraakinvoer van een AI-provider | Alleen deze provider: zijn sleutel, adres en instellingen | Het antwoord is beëindigd |
| Geplande uitvoering, tijdvenster zonder toezicht of machinesleutel | De goedgekeurde machines en repository's en de basisdelen. Geen tokens van cloudproviders en geen sleutels van AI-providers | De uitvoering is beëindigd. Een lopende taak kan na een tijdvenster doorgaan als de persoon die het venster heeft geopend daarvoor kiest, maar nooit nadat de goedkeuring is verlopen |
| AI die via externe MCP is verbonden | De machines en repository's van de machtiging met hun geheimen (allemaal, als de machtiging geen grens stelt) en de basisdelen. Geen tokens van cloudproviders en geen sleutels van AI-providers | De machtiging is beëindigd, een nieuwere versie heeft haar vervangen, of de dienst is in slaapstand gegaan. De delen blijven tussen aanroepen geopend |
| Self-hosted opdrachtdienst, of `rdc` zonder `--proxy` | De gehoste opdrachtdienst wordt niet gebruikt en opent niets. Rediacc ontvangt geen leesbare sleutels of geheimen van de configuratie | Niet van toepassing |

- Sommige opdrachten openen meer dan de machine, de datastore of het cluster dat ze noemen, omdat ze die met de rest van de configuratie vergelijken:
  - Alle repository's met hun geheimen: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Verwijderde repository's die nog worden bewaard: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, en `repo undelete`, dat er een terughaalt
  - Alle machines: `cluster create`, `cluster scale`, `cluster destroy`
  - Alle datastores: `datastore delete`, `config reconcile`, `cluster destroy`
  - Het Cloudflare-DNS-token: `cluster create`, `cluster destroy`, `machine infra push`
- De dienst ontvangt ook sleutels die het beleid van de configuratie en van de organisatie openen, en een sleutel die controleert welke stap is goedgekeurd. Geen van deze sleutels opent een ander deel van de configuratie.
- De dienst heeft geen sleutel waarmee een configuratie kan worden opgeslagen. Hij geeft elke wijziging terug, en de browser of `rdc` controleert die en slaat ze op. Een wijziging via externe MCP wacht, verzegeld, totdat een persoon die in de browser goedkeurt.
- Een repository die via de gehoste opdrachtdienst wordt aangemaakt, krijgt daar zijn sleutel; de dienst geeft die verzegeld terug en slaat er geen kopie van op.
- Een AI-chat die op een goedkeuring wacht, houdt niets vast, tenzij een taak die hij heeft gestart nog draait. Een wachtende achtergrondtaak houdt de configuratie vast totdat die taak eindigt.
- De chat van een team opent de gedeelde organisatieconfiguratie niet, behalve de ene AI-provider daaruit die de chat gebruikt.
- Na het tijdstip in de tabel gebruikt niets de geopende delen nog. Het geheugen wordt op dat moment niet overschreven.
- Sommige opdrachten schrijven één SSH-sleutel in een tijdelijk bestand terwijl ze verbinding maken, en verwijderen het bestand daarna.
- Geen enkele container bedient twee organisaties.
- De goedkeuring van een geplande uitvoering ligt verzegeld op de accountserver totdat ze verloopt.
- Met `--proxy` werkt `rdc` via de opdrachtdienst waarnaar het is verwezen, gehost of self-hosted.

Dit deel gaat over de configuratie. De [Privacyverklaring](/nl/privacy-policy) vermeldt welke chats, opdrachtresultaten en activiteitsrapporten Rediacc verwerkt.

## Toegang tot machines

Mensen bereiken machines met kortlevende machinepassen: SSH-certificaten die ongeveer 8 uur geldig zijn, uitgegeven onder een autoriteit die beheerders in handen hebben. Een verwijderd lid verliest de toegang tot machines wanneer de pas verloopt, of direct via de noodafsluiting.

## In de browser

- De organisatiesleutel blijft binnen één achtergrondworker en kan niet worden geëxporteerd.
- Pagina's tonen geheimen gemaskeerd en laten per keer één waarde zien, gedurende 2 minuten.
- Een strikte content security policy staat alleen scripts toe die van de webapp zelf komen.

## Wat geen ontwerp kan tegenhouden

- Ontwikkelaarstools in iemands eigen ontgrendelde browser.
- Een script dat op de pagina draait terwijl die ontgrendeld is.
- Een kwaadwillige webapp die door een niet-vertrouwde server wordt aangeboden.
- Browserextensies met toegang tot de pagina.

## Gerelateerd

- [Beveiligingsmodel](/nl/docs/security-model)
- [Webconsole](/nl/docs/web-console)
- [Proxy en executor](/nl/docs/proxy-and-executor)
