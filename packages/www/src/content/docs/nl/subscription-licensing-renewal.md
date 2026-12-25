---
title: "Licenties verlengen op machines"
description: "Hoe machines hun eigen licenties verlengen voor back-ups zonder toezicht, en hoe u nagaat waarom een back-up is geblokkeerd."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: nl
sourceHash: "eae778938efb6be3"
---

# Licenties verlengen op machines

Geplande back-ups draaien zonder toezicht en hebben een licentie nodig die niet is verlopen. De licentie van een fork is hoogstens 7 dagen geldig, en machines bewaren geen inloggegevens van het account. Zelfstandige verlenging dicht dat gat: een machine verlengt op basis van haar eigen geïnstalleerde licentie, zonder token en zonder login.

## Hoe verlengen werkt

Elke licentie legt het adres vast van de accountserver die haar heeft ondertekend. De machine legt haar geïnstalleerde licentie voor aan die server, die de eigen handtekening verifieert en een nieuwe licentie met een nieuwe geldigheid teruggeeft. De machine installeert die en valideert haar opnieuw. Een machine die twee accountservers bedient, verlengt bij beide. Verlengen koppelt de licentie na een VM-migratie ook opnieuw aan de machine.

Elke geplande back-up probeert eerst te verlengen. De poging gebeurt naar beste kunnen, dus een weigering, een netwerkprobleem of een oudere Rediacc-agent verhindert de back-up zelf nooit. U kunt de licenties ook handmatig vanaf het werkstation vernieuwen:

```bash
rdc plan refresh -m <machine>
```

Als u bent ingelogd, haalt de opdracht de licenties van de machine opnieuw op bij het account. Zonder login verlengt de machine zelf haar licenties die aan verlenging toe zijn, net als vóór een back-up.

Eén repository met een vervallen licentie blokkeert de andere op dezelfde machine niet.

## Waarom een verlenging wordt geweigerd

| Oorzaak | Oplossing |
|---|---|
| Het abonnement is vervallen, geschorst of voorbij de respijtperiode | Facturering. Het verlengen gaat verder zodra het abonnement actief is |
| Het delegatiecertificaat is verlopen of ingetrokken | Verleng het certificaat op de on-premise-server |
| De machine komt niet meer overeen en de respijtperiode van 40 dagen is voorbij | Geef opnieuw uit vanaf de huidige machine |

Een verlenging wordt nooit geweigerd vanwege het aantal machines, en ook niet omdat een machine is verwijderd.

Een geweigerde verlenging laat de geïnstalleerde licentie ongemoeid, en de machine blijft ermee werken tot die definitief verloopt.

## Nagaan waarom een back-up is geblokkeerd

Wanneer de licentiecontrole een back-up weigert, legt de machine dat vast. Controleer met:

```bash
rdc machine status <machine> --licenses
```

De kolom `backups` toont `BLOCKED` met de reden, en dezelfde tekst staat als fout onder de tabel. De kolom `renewed` toont het resultaat van de laatste verlenging zonder toezicht, inclusief de weigeringscode van de server, waarmee u een factureringsprobleem van een certificaatprobleem kunt onderscheiden. Een geslaagde verlenging of een back-up die de controle doorstaat, wist de markering. U hoeft niets te bevestigen.

## Gerelateerd

- [Wat elke bewerking nodig heeft](/nl/docs/subscription-licensing-operations)
- [Machines en clusters](/nl/docs/subscription-licensing-slots)
- [Licentieketen en delegatie](/nl/docs/license-chain)
