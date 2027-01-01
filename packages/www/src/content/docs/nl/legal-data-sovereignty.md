---
title: "Datasoevereiniteit"
description: "Hoe de self-hosted architectuur van Rediacc vereisten voor dataresidentie en datasoevereiniteit in rechtsgebieden over de hele wereld ondersteunt."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: nl
sourceHash: "3326dac0ddf1fdf6"
---

Veel landen eisen dat persoonsgegevens binnen de landsgrenzen worden opgeslagen en verwerkt, of beperken de doorgifte naar het buitenland. Repositorygegevens in Rediacc blijven op machines die de klant kiest. Staan die machines in het vereiste rechtsgebied, dan blijven de gegevens daar. Forks worden op dezelfde machine gemaakt, en back-ups gaan naar de gehoste opslag van Rediacc of naar de bestemmingen die de klant instelt.

Deze pagina noemt de betrokken wetten. Of een bepaalde deployment aan een wet voldoet, hangt af van waar de machines en de back-upbestemmingen staan, en dat bepaalt de klant.

## Wat self-hosting verandert

| Eigenschap | Gehoste SaaS | Self-hosted Rediacc |
|----------|-------------|---------------------|
| Locatie van repositorygegevens | Datacenters van de provider | De machines van de klant |
| Grensoverschrijdende doorgifte van repositorygegevens | Hangt van de provider af | Geen voor de actieve gegevens, behalve wat [de gehoste opdrachtdienst](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) en de AI-chat lezen. Bij Rediacc AI gaan chats naar Anthropic, dat ze kan verwerken in de Verenigde Staten, Europa, Azië en Australië, en gegevens opslaat in de Verenigde Staten. Back-ups gaan naar de accountregio of naar de bestemming die de klant kiest |
| Credentials voor versleuteling | Vaak beheerd door de provider | Bewaard in de configuratie van de klant |
| Stagingkopieën | Kunnen buiten de controle van de klant raken | Fork op dezelfde machine |

## Wat niet lokaal is

De accountdienst van Rediacc (portaal, licenties, auditlogboek, optionele configuratieopslag) wordt door Rediacc gehost in de regio die bij het registreren is gekozen. De dienst bevat accountgegevens, versleutelde configuratieblobs en, als door Rediacc gehoste back-upopslag wordt gebruikt, versleutelde back-ups. De repositorygegevens daarin kan de dienst niet lezen. Voor [de gehoste opdrachtdienst](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) en de AI-chat is dat anders: zij verwerken opdrachten, hun uitvoer en wat ze lezen in leesbare vorm terwijl ze werken. Zie [Dataregio's](/nl/docs/data-regions) voor waar elk gegevenstype staat en welke plaatsingen gegarandeerd zijn en welke op basis van best effort.

De dienst draait bij Cloudflare, een Amerikaans bedrijf, tenzij de klant de dienst op een eigen server draait. In de EU-regio worden configuraties, gehoste back-ups en auditbestanden in de EU opgeslagen. Configuraties en back-ups zijn versleuteld met sleutels die de klant in handen heeft; accountgegevens zijn bij Cloudflare leesbaar. Met elk abonnement met een account kan de klant de accountdienst in plaats daarvan op een eigen server draaien: zie [On-premise-installatie](/nl/docs/on-premise). Zo'n server heeft een certificaat nodig dat Rediacc ondertekent. Zodra het certificaat is verlopen, accepteren machines geen nieuwe of verlengde licenties meer van deze server. Ook het kopiëren en verplaatsen van repository's wacht tot het certificaat is verlengd. Draaiende applicaties gaan door.

## Rechtsgebieden

Elke regel noemt de wet en het soort regel waarop self-hosting een antwoord geeft. Controleer de actuele tekst voordat u erop vertrouwt.

| Rechtsgebied | Wet | Relevante regel |
|--------------|-----|---------------|
| Europese Unie | [AVG (GDPR)](https://gdpr-info.eu/) | Doorgifte buiten de EU/EER vereist een doorgiftemechanisme. Zie [Naleving van de AVG](/nl/docs/legal-gdpr). |
| China | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Voor grensoverschrijdende doorgifte kan een veiligheidsbeoordeling nodig zijn. |
| Brazilië | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Beveiligingsmaatregelen en beperkingen op internationale doorgifte. |
| India | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | De overheid kan doorgifte beperken naar landen die zij noemt. |
| Turkije | [KVKK](https://kvkk.gov.tr/en/) | Internationale doorgifte is beperkt. |
| Zuid-Korea | [PIPA](https://www.pipc.go.kr/eng/index.do) | Versleuteling van persoonsgegevens bij opslag en verzending. |
| Japan | [APPI](https://www.ppc.go.jp/en/legal/) | Voor doorgifte is passende bescherming bij de ontvanger nodig. |
| Australië | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 over verstrekking naar het buitenland en APP 11 over beveiliging. |
| Verenigde Arabische Emiraten | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Beveiligingsmaatregelen en beperkingen op doorgifte. |
| Saoedi-Arabië | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Beperkingen op doorgifte en verwachtingen over lokale opslag. |
| Singapore | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Redelijke beveiliging en grenzen aan doorgifte. |
| Rusland | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Persoonsgegevens van Russische burgers worden op servers in Rusland opgeslagen. |

Voor wetten die versleuteling of beveiligingsmaatregelen eisen, zijn versleuteling in rust per repository en isolatie per repository de technische maatregelen die Rediacc biedt.

## Gegevens binnen het rechtsgebied houden

1. Draai de machines in het vereiste land of de vereiste regio.
2. Richt de back-upbestemmingen op opslag in hetzelfde rechtsgebied. Zie [Back-upbestemmingen](/nl/docs/backup-destinations).
3. Kies de accountregio die bij de wettelijke eis past. De keuze is definitief.

## Gerelateerd

- [Wat naleving werkelijk vraagt](/nl/docs/legal-overview)
- [Dataregio's](/nl/docs/data-regions)
- [Naleving van de AVG](/nl/docs/legal-gdpr)
