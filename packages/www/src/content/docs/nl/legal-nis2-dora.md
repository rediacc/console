---
title: "NIS2 en DORA"
description: "Hoe Rediacc aansluit op de Europese NIS2-richtlijn voor cyberbeveiliging en de DORA-eisen voor digitale operationele weerbaarheid."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: nl
sourceHash: "a0e6498565264559"
---

NIS2 en DORA stellen eisen aan cyberbeveiliging en operationele weerbaarheid voor kritieke sectoren en de financiële sector van de EU. Rediacc levert technische maatregelen en bewijs bij incidenten. De indeling als essentiële entiteit, risicobeoordelingen en meldingen blijven bij de organisatie.

## NIS2

[Richtlijn (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) geldt voor “essentiële” en “belangrijke” entiteiten.

| Eis | Wat Rediacc biedt |
|-------------|--------------------|
| Risicobeheer (art. 21) | Versleuteling in rust per repository, isolatie per repository, toegang tot machines alleen via SSH, auditlogboek. |
| Incidentenbehandeling (art. 21(2)(b)) | Bij betaalde abonnementen: records van netwerkstromen per repository op een per repository gekozen niveau, en een tijdlijn voor onderzoek. Stroomrecords tonen volume en bestemming, niet de inhoud. |
| Bedrijfscontinuïteit (art. 21(2)(c)) | `rdc repo push` en `rdc repo pull` naar versleutelde back-upbestemmingen, en forks om terug te draaien. |
| Toeleveringsketen (art. 21(2)(d)) | Repositorygegevens blijven op de machines van de klant, behalve gehoste back-ups en wat [de gehoste opdrachtdienst](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) en de AI-chat lezen. Gehoste back-ups worden versleuteld opgeslagen bij Cloudflare, een Amerikaans bedrijf. De accountdienst van Rediacc blijft een leverancier, tenzij de klant die dienst zelf draait. Bij Rediacc AI is Anthropic een verdere leverancier in de keten. |
| Netwerkbeveiliging (art. 21(2)(e)) | Eén Docker-daemon en netwerk per repository. |
| Versleuteling (art. 21(2)(h)) | Elke repository is in rust versleuteld met een eigen sleutel. De configuratieopslag wordt op de client versleuteld. |
| Toegangscontrole (art. 21(2)(i)) | SSH-sleutels, API-tokens met beperkte rechten en IP-binding, optionele tweefactorauthenticatie. |
| Incidentmelding (art. 23) | Het melden van een incident start de klokken van 24 uur en 72 uur. De maand voor het eindverslag telt vanaf de melding aan de bevoegde instantie. |

### Incidenten melden

Als u een incident meldt, wordt het moment van kennisneming vastgelegd en lopen vanaf daar drie klokken: 24 uur voor de vroegtijdige waarschuwing, 72 uur voor de melding en één kalendermaand na de melding voor het eindverslag. Elke fase wordt voorbereid als ondertekend rapport in pdf, JSON en STIX 2.1, met een veldtoewijzing aan de richtlijn.

De klant beoordeelt zelf of een incident significant is, en bepaalt en verstuurt zelf wat naar het CSIRT of de bevoegde autoriteit gaat. Zie [Incidentrespons](/nl/docs/incident-response) en [Incidentrapporten](/nl/docs/incident-reports).

## DORA

[Verordening (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) geldt voor banken, verzekeraars, beleggingsondernemingen en aanbieders van cryptoactivadiensten.

| Eis | Wat Rediacc biedt |
|-------------|--------------------|
| ICT-risicobeheer (art. 6) | Versleuteling, isolatie, auditlogboek en back-up als technische beheerslaag. |
| Bescherming (art. 9) | Versleuteling in rust per repository, isolatie per repository, toegang alleen via SSH. |
| Detectie (art. 10) | Anomaliedetectoren geven een beveiligingsmelding bij ongewoon verkeer ten opzichte van een per repository geleerde uitgangswaarde. Ze bewijzen geen inbreuk en dekken alleen repository's met vastlegging van stromen op een betaald abonnement. Het auditlogboek ondersteunt controle per gebruiker en per team. |
| Respons en herstel (art. 11) | Forks voor terugdraaien en hersteltests, plus back-up naar meerdere bestemmingen. |
| ICT-risico van derden (art. 28-30) | Repositorygegevens blijven op de infrastructuur van de instelling, behalve gehoste back-ups en wat de gehoste opdrachtdienst en de AI-chat lezen. Gehoste back-ups worden versleuteld opgeslagen bij Cloudflare, een Amerikaans bedrijf. Het gebruik van de accountdienst van Rediacc moet mogelijk nog als ICT-dienst worden geregistreerd. |
| Weerbaarheidstests (art. 24-27) | Test tegen een fork in plaats van tegen productie. |

### Testen tegen een fork

1. Fork de productierepository met `rdc repo fork`.
2. Voer de tests uit tegen de fork.
3. Verwijder de fork met `rdc repo delete name:tag`.

De fork is een kopie op dezelfde machine met productiegegevens, dus toegangscontroles en het eventueel onherkenbaar maken van gegevens gelden ervoor net als voor productie.

## Gerelateerd

- [Wat naleving werkelijk vraagt](/nl/docs/legal-overview)
- [Back-upbestemmingen](/nl/docs/backup-destinations)
- [Reactie op beveiligingsincidenten](/nl/docs/security-incident-response)
