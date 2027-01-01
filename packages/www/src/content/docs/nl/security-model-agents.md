---
title: "Beveiligingsmodel: agents en beleid"
description: "Wat een agentmachtiging en een externe MCP-URL kunnen bereiken, hoe lang ze gelden en hoe het beleid van organisatie en team ze begrenst."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: nl
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Beveiligingsmodel: agents en beleid

Een AI-agent maakt verbinding met Rediacc via een externe MCP-URL. Deze pagina beschrijft wat die URL kan bereiken en welk beleid die begrenst. Het bredere model staat in [Beveiligingsmodel](/nl/docs/security-model).

## Agents en externe MCP

![Verloop van externe MCP](/img/security-remote-mcp-flow.svg)

Een agentmachtiging is de houder van de sleutels achter een externe MCP-URL. Ze opent één configuratie, of alleen de machines en repository's die de machtiging noemt. Een machtiging die machines noemt en geen repository's, bereikt de repository's die op die machines staan. Ze draagt nooit de organisatiesleutel. Een agent leest hoogstens wat de persoon leest bij wie hij hoort. De gehoste opdrachtdienst kan de geopende delen tussen aanroepen in zijn werkgeheugen houden totdat de machtiging eindigt ([details](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Levensduur.** Een URL is standaard 7 dagen geldig en hoogstens 30 dagen, en verloopt daarna of wordt ingetrokken. Een client met een verlopen machtiging wordt doorgestuurd om opnieuw te autoriseren.
- **Bereik.** Een machtiging bereikt één configuratie in één regio (eu, us of asia). Een URL die bij een andere regio wordt aangeboden, wordt geweigerd, met vermelding van de juiste regio, en nooit doorgestuurd. On-premise-installaties vormen één regio.
- **Goedkeuring.** Een agent handelt alleen waar zowel de opt-in van een mens als het beleidsplafond dat toestaan. Sommige stappen wachten op de goedkeuring van een persoon, en andere stappen kunnen zonder vraag worden uitgevoerd.
- **Limieten.** Een agent kan het beleid niet bewerken, geen geheime waarden lezen en zijn eigen machtiging niet verruimen.
- **Omvang van de schade.** De URL alleen opent niets. Uitgelekte inloggegevens handelen als die gebruiker op zijn ene configuratie totdat de machtiging verloopt of wordt ingetrokken. Trek die in via het accountportaal.

De uitvoer van tools bereikt de modelprovider die de gebruiker koppelt en die Rediacc niet kiest. Zie [Veiligheid van AI-agents](/nl/docs/ai-agents-safety).

### On-premise

Bij on-premise-installaties zit er geen gehost onderdeel in het pad. De toegang tot de host komt in de plaats van de grens van de gehoste dienst, en de aanroepen van tools draaien op de eigen opdrachtdienst van de klant.

## Beleid

![Beleidsplafond](/img/security-policy-ceiling.svg)

Een agent handelt alleen waar zowel de opt-in van een mens als de doorsnede van het beleid van organisatie en team dat toestaan.

Het beleid is een afzonderlijk verzegeld record. De server kan het niet lezen, en een opnieuw afgespeeld of verwisseld record komt niet door de integriteitscontrole.

- **Wie het schrijft.** Alleen een eigenaar of beheerder van de organisatie schrijft het organisatiebeleid. Een teambeheerder, eigenaar of beheerder schrijft het beleid van dat team.
- **Hoe.** Voor schrijven zijn 2FA, een verhoogde sessie en een goedkeuring nodig.
- **Wie het leest.** Elk lid en elke opdrachtdienst die voor de leden werkt.
- **Vergrendelingen.** Een instelling die de organisatie vergrendelt, wordt in een teambeleid genegeerd.
- **Geen beleid.** Een configuratie zonder beleidsrecord gebruikt een standaard per rol: eigenaren en beheerders mogen handelen, leden niet. Via de opdrachtdienst wijzigt zelfs een eigenaar of beheerder een originele app alleen met een passkey voor die ene stap. Er wordt in de webconsole om gevraagd, ook op de kaart van de assistent, en `rdc --proxy` toont een link naar de goedkeuringspagina. Een verbonden AI wijzigt geen enkel origineel.

## Gerelateerd

- [Beveiligingsmodel](/nl/docs/security-model)
- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
- [Beveiligingsmodel: console, machines en browser](/nl/docs/security-model-console)
