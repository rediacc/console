---
title: Beveiligingsmodel
description: Wie wat kan zien in de configuratieopslag, welk bereik sleutels hebben, hoe gevaarlijke opdrachten worden goedgekeurd en wat te herstellen is.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: nl
sourceHash: "3b5fc7f8d9da3501"
---

# Beveiligingsmodel

Op deze pagina staat wat de configuratieopslag beschermt, welke sleutel wat opent, hoe gevaarlijke opdrachten worden goedgekeurd en wat te herstellen is. Zie [Configuratieopslag](/nl/docs/config-storage) voor het instellen en [Accountbeveiliging en API](/nl/docs/account-security) voor sessies en tokens.

## De regel

Eén organisatiesleutel versleutelt de configuraties van alle teams, of één sleutel per team wanneer [teamisolatie](/nl/docs/config-storage#team-isolation) is ingeschakeld. De server bewaart alleen versleutelde tekst. Hij heeft nooit een van deze sleutels, het ontgrendelgeheim van een lid of de privésleutel van een lid, en kan dus geen configuratie ontsleutelen. De gehoste opdrachtdienst opent delen van een configuratie in zijn werkgeheugen terwijl hij werkt. Voor de AI-chat is dat de hele configuratie, maar van de sleutels van AI-providers alleen die in gebruik is. [Wat de dienst opent, en hoe lang](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Wie wat kan zien

![Sleutelhiërarchie](/img/security-key-hierarchy.svg)

![Wie de inhoud van configuraties kan zien](/img/security-who-can-see.svg)

| Een aanvaller heeft | Ziet de inhoud van configuraties | Waarom |
|---|---|---|
| Alleen een kopie van de database | Nee | Configuratiegegevens staan niet in de database |
| De database en de objectopslag | Nee | De eigen lagen van de server zijn niet genoeg zonder de ontgrendelsleutel van een lid |
| Een volledig overgenomen server | Niet uit de opgeslagen gegevens | Er staat geen organisatiesleutel, ontgrendelgeheim of privésleutel op de server. Een server die een gewijzigde webapp aanbiedt, kan de sleutel gebruiken zolang een configuratie ontgrendeld is ([Wat geen ontwerp kan tegenhouden](/nl/docs/security-model-console#what-no-design-can-stop)) |
| Het apparaat van een verwijderd lid | Wat al was opgehaald | De volgende sleutelwijziging geeft hun niets |
| Uitgelekte inloggegevens van een agent | Hoogstens één configuratie, als die gebruiker | Zie [Beveiligingsmodel: agents en beleid](/nl/docs/security-model-agents) |

De server ziet wel metadata (id's van configuraties, teams, versies, tijdstempels, groottes) en kan verzoeken weigeren of vertragen en configuraties verwijderen. Elke opgeslagen blob is gebonden aan zijn opslag, configuratie, team en versie, dus de server kan er niet ongemerkt een verwisselen of bewerken, en de CLI weigert een versie die ouder is dan een versie die ze al heeft gezien.

## Bereik van de sleutels

![Bereik van de sleutels](/img/security-key-scope.svg)

- Standaard één configuratieopslag en één organisatiesleutel per organisatie. Teams zijn dan toegangscontrole aan de serverkant, geen aparte sleutels. Met [teamisolatie](/nl/docs/config-storage#team-isolation) heeft elk team een eigen opslag en sleutel.
- Elk lid heeft een persoonlijke sleutel die toegang geeft tot de organisatiesleutel, en elk van de manieren waarop het lid kan ontgrendelen, een ontgrendelsleutel of de herstelcode, opent die.
- Elke configuratie heeft een eigen inhoudssleutel, dus een machtiging voor de ene configuratie opent geen andere.
- Een machinegeheim meldt één machine zonder scherm aan en handelt als het lid dat het heeft aangemaakt.

## Goedkeuringen en passkeys

Elke gevaarlijke opdracht vraagt om één bevestiging met een goedkeuringssleutel, en de organisatie kan uitzonderingen voor een beperkte tijd toestaan. De rollen en modi staan in [Beveiligingsmodel: goedkeuringen, sleutelwijziging en herstel](/nl/docs/security-model-approvals). Elk lid houdt de herstelcode. Een aparte goedkeuringssleutel op een ander apparaat wordt aanbevolen.

## Beleid

Een organisatiebeleid, ingeperkt door een teambeleid, is de bovengrens van wat een agent mag doen. Het wordt versleuteld opgeslagen, dus de server kan het niet lezen. Alleen eigenaren en beheerders (en teambeheerders voor hun eigen team) schrijven het, met 2FA, een verhoogde sessie en een goedkeuring. De details staan in [Beveiligingsmodel: agents en beleid](/nl/docs/security-model-agents#policy).

## Agents en externe MCP

Een externe MCP-URL noemt een machtiging en bevat geen sleutel. De inloggegevens gaan mee in een header, en inloggegevens in de URL worden geweigerd. Een machtiging verloopt standaard na 7 dagen. Uitgelekte inloggegevens handelen als die gebruiker op die ene configuratie totdat de machtiging verloopt of wordt ingetrokken. De details staan in [Beveiligingsmodel: agents en beleid](/nl/docs/security-model-agents#agents-and-remote-mcp).

## Sleutelwijziging

Als de organisatiesleutel wijzigt, krijgt elke configuratie nieuwe sleutels en ontvangen verwijderde leden niets ([details](/nl/docs/security-model-approvals#key-change)).

## Wat te herstellen is

Een verloren apparaat of een verloren ontgrendelsleutel is te herstellen met de herstelset. Een lid dat alles kwijt is, wordt opnieuw toegevoegd door een eigenaar of beheerder. Verliest de laatste sleutelhouder alles, dan is niets meer te herstellen. Zie [herstel](/nl/docs/security-model-approvals#what-is-recoverable).

## Gerelateerd

- [Beveiligingsmodel: agents en beleid](/nl/docs/security-model-agents)
- [Beveiligingsmodel: goedkeuringen, sleutelwijziging en herstel](/nl/docs/security-model-approvals)
- [Beveiligingsmodel: console, machines en browser](/nl/docs/security-model-console)
- [Configuratieopslag](/nl/docs/config-storage)
- [Accountbeveiliging en API](/nl/docs/account-security)
