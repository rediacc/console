---
title: "Verlengen en auditen zonder netwerkverbinding"
description: "Verleng een delegatiecertificaat zonder uitgaande toegang, herken gedeelde certificaten en configureer e-mail voor on-premise-servers."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: nl
sourceHash: "e0bfa479a963d287"
---

# Verlengen en auditen zonder netwerkverbinding

Een on-premise-installatie zonder uitgaande HTTPS-toegang verlengt haar delegatiecertificaat via een ondertekend bestand dat u met de hand overbrengt.

## Een certificaat offline verlengen

1. Kies op de beheerpagina van de on-premise-installatie **Download renewal request**. Het bestand bevat de lokale ketenpositie en is door de installatie ondertekend.
2. Breng het bestand via USB of versleutelde e-mail naar een machine met toegang tot het portaal.
3. Ga in het portaal naar **/account/delegation-certs**, kies **Upload renewal request** en selecteer het bestand.
4. Download het nieuwe certificaat en breng het terug naar de on-premise-server.
5. Upload het op de beheerpagina van de on-premise-installatie.

De upstream weigert een verzoek dat ouder is dan 7 dagen, met een andere sleutel is ondertekend dan het actieve certificaat of geen actief certificaat heeft om te verlengen. Een verzoek dat vanwege een afwijkende keten wordt geweigerd, is een herkende fork (zie hieronder). Na een geweigerd verzoek blijft het huidige certificaat staan.

De installatie blijft licenties uitgeven terwijl het bestand onderweg is. Wanneer het nieuwe certificaat wordt geüpload, accepteert de installatie het als het aansluit op een bekend punt in het lokale grootboek. Een certificaat dat voorloopt op de lokale keten, of ervan afwijkt, wordt geweigerd met `chain-ahead` of `chain-fork`. Een schrijfstop is niet nodig.

## Forks herkennen
<!-- proof: fork-at-renewal -->

Twee servers die met één certificaat draaien, bouwen twee verschillende ketens op. Een verlengd certificaat noemt de ketenpositie van de server die erom heeft gevraagd, en een server waarvan de eigen keten niet bij die positie past, weigert het met `chain-ahead` of `chain-fork`. De upstream weigert een verlenging met `CHAIN_FORK_DETECTED` wanneer de gemelde positie in strijd is met een licentie die hij zelf voor het abonnement heeft uitgegeven. Hij ziet de licenties niet die een on-premise-server uitgeeft, dus hij merkt niet elk gedeeld certificaat op.

## Audit op verzoek
<!-- proof: daily-check -->

Tussen verlengingen is er geen automatische audit. Als er twijfel is over een keten, kan de ondersteuning van Rediacc de ketenposities van de klant vergelijken met haar eigen gegevens. Het antwoord is dat de keten geldig is, of de eerste sequentie waarop de twee verschillen.

## E-mailtransport

Een on-premise-server verstuurt e-mail voor accounts (inloglinks, wachtwoordherstel, beveiligingsmeldingen) via een van twee transportmethoden, gekozen bij het starten met `EMAIL_TRANSPORT`.

| Transport | Instellingen |
|---|---|
| `ses` (standaard) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Elke SMTP-server werkt, zoals Exchange, Postfix, SendGrid of Mailgun. De sjablonen zijn voor beide transportmethoden gelijk.

## Gerelateerd

- [Delegatiecertificaten](/nl/docs/license-chain-delegation)
- [Licentieketen en delegatie](/nl/docs/license-chain)
- [On-premise-installatie](/nl/docs/on-premise)
