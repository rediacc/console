---
title: "Wat naleving werkelijk vraagt"
description: "Hoe de self-hosted architectuur van Rediacc aansluit op de belangrijkste nalevingskaders, en waar de verantwoordelijkheid bij de klant blijft."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: nl
sourceHash: "3ac5b816ec5cb564"
---

Rediacc draait op de eigen machines van de klant. Repositorygegevens blijven op die machines bij forks en deployments, en de klant is er zowel verwerkingsverantwoordelijke als verwerker van. Voor wat [de gehoste opdrachtdienst](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) en de AI-chat lezen wanneer de klant ze gebruikt, is Rediacc de verwerker. Gehoste back-ups worden versleuteld opgeslagen, en de klant heeft de sleutels. De pagina's in dit onderdeel koppelen de technische mogelijkheden van Rediacc aan specifieke regelgeving, met links naar de officiële tekst.

Deze pagina's beschrijven hoe de architectuur een eis ondersteunt. Geen ervan is juridisch advies of een certificering. Beleid, procedures, training en audits door derden blijven het werk van de klant.

## Kaders

| Kader | Toepassingsgebied | Pagina |
|-----------|-------|------|
| AVG | Gegevensbescherming in de EU | [AVG](/nl/docs/legal-gdpr) |
| SOC 2 | Trust Services Criteria | [SOC 2](/nl/docs/legal-soc2) |
| HIPAA | Gezondheidsgegevens in de VS | [HIPAA](/nl/docs/legal-hipaa) |
| CCPA | Privacyrechten in Californië | [CCPA](/nl/docs/legal-ccpa) |
| ISO 27001 | Maatregelen voor informatiebeveiliging | [ISO 27001](/nl/docs/legal-iso27001) |
| PCI DSS | Gegevens van betaalkaarten | [PCI DSS](/nl/docs/legal-pci-dss) |
| NIS2 en DORA | Cyberbeveiliging en financiële weerbaarheid in de EU | [NIS2 en DORA](/nl/docs/legal-nis2-dora) |
| Wetten over dataresidentie | PIPL, LGPD, KVKK, PIPA en andere | [Datasoevereiniteit](/nl/docs/legal-data-sovereignty) |

## Gemeenschappelijke basis

Elke pagina over een kader verwijst terug naar dezelfde mogelijkheden.

- **Versleuteling in rust.** Elke repository is in rust versleuteld met een eigen sleutel. De inloggegevens van repository's worden bewaard in de configuratie van de klant.
- **Isolatie.** Elke repository draait in een eigen Docker-daemon met een eigen netwerk, dus containers van verschillende repository's communiceren niet met elkaar.
- **Lokale forks.** `rdc repo fork` maakt in enkele seconden een kopie op dezelfde machine, zonder overdracht over het netwerk.
- **Versleutelde back-up.** `rdc repo push` en `rdc repo pull` verplaatsen versleutelde volumes via SSH. Zie [Back-upbestemmingen](/nl/docs/backup-destinations).
- **Auditlogboek.** Authenticatie, API-tokens, bewerkingen in de configuratieopslag, licenties en machinebewerkingen van de CLI worden vastgelegd. Beheerders van de organisatie lezen ze op de activiteitenpagina van het portaal; een export wordt op verzoek geleverd via de ondersteuning.
- **Optionele configuratieopslag.** Configuraties worden vóór het uploaden op de client versleuteld, en de server bewaart alleen versleutelde tekst. Zie [Configuratieopslag](/nl/docs/config-storage).
- **Bewijs bij incidenten.** Betaalde abonnementen voegen incidentklokken toe. Records van netwerkstromen per repository zijn gepland en nog niet beschikbaar voor de accounts die Rediacc host. Zie [Incidentrespons](/nl/docs/incident-response).

## Wat niet wordt gedekt

De accountdienst (portaal, licenties, auditlogboek, configuratieopslag) wordt door Rediacc beheerd bij Cloudflare, een Amerikaans bedrijf, en verwerkt accountgegevens zoals e-mailadressen van leden en auditgebeurtenissen. De gekozen regio bepaalt waar die gegevens staan: zie [Dataregio's](/nl/docs/data-regions).

## Aanvaarding van de voorwaarden

De pagina Algemene voorwaarden op **/account/terms** legt vast dat een lid de huidige versie heeft aanvaard. Ze verschijnt wanneer een nieuwe versie ingaat. Een account dat al heeft aanvaard, ziet de aanvaarde versie met een knop **Doorgaan**.

- **Aanvaarden en doorgaan** slaat de aanvaarding van de huidige versie op en keert terug naar de gevraagde pagina.
- **Bekijken** opent de gepubliceerde Algemene voorwaarden en Privacyverklaring, vanuit de melding over de wijziging en vanuit de kaart Juridisch in de accountinstellingen. De kaart toont ook elke gepubliceerde versie en de datum van de aanvaarding door het lid.

## Gerelateerd

- [Architectuur](/nl/docs/architecture)
- [Repository's](/nl/docs/repositories)
- [Accountbeveiliging](/nl/docs/account-security)
