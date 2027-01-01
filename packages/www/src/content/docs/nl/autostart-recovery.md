---
title: "Autostart en herstel"
description: "Hoe autostart repository's bij het opstarten online brengt, hoe de periodieke reconciler later uitgevallen repository's herstelt en hoe u de herstelstatus bekijkt."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: nl
sourceHash: "03b14ffb143cdc05"
---

# Autostart en herstel

Repository's met autostart komen bij het opstarten vanzelf online. Valt er daarna een uit, dan brengt een periodieke reconciler die terug, zonder vraag om invoer en zonder handmatige herstart. Autostart in- en uitschakelen wordt beschreven in [Autostart bij het opstarten](/nl/docs/services-autostart).

## Hoe autostart werkt

Wie autostart inschakelt, voegt een willekeurig sleutelbestand toe als tweede ontgrendelmethode op het versleutelde volume van de repository, zodat de machine het zonder de schijfsleutel aankoppelt. De schijfsleutel blijft ongewijzigd werken. Bij het opstarten koppelt de unit `rediacc-autostart.service` elke repository met autostart aan, start de bijbehorende Docker-daemon en voert de hook `up()` van de Rediaccfile uit. Bij het afsluiten voert de unit `down()` uit, stopt Docker en sluit de volumes.

> **Beveiligingsopmerking:** het sleutelbestand opent de repository zonder de schijfsleutel. Iedereen met root op de machine kan repository's met autostart aankoppelen. Weeg dat af tegen het dreigingsmodel voordat u autostart inschakelt op gevoelige repository's.

Repository's die zijn aangemaakt voordat de snelle ontgrendeling met een sleutelbestand bestond, hebben bij elke keer aankoppelen enkele seconden nodig voor de sleutelafleiding. Het omzetten is een beheertaak op de machine, met de repository ontkoppeld.

## De periodieke reconciler

Autostart draait eenmaal per opstart, en de watchdog van de router herstart alleen containers binnen een aangekoppelde repository met een actieve Docker-daemon. De reconciler dekt de rest af. De unit `rediacc-autostart-reconcile.timer` loopt ongeveer elke 3 minuten en controleert elke repository met autostart:

1. Is het volume aangekoppeld?
2. Draait de Docker-daemon?
3. Zijn de diensten actief?

Mislukt een controle, dan koppelt de reconciler het volume met het sleutelbestand aan, start de daemon en voert `up()` uit. Gezonde repository's, repository's die in gebruik zijn door een lopende [koude back-up](/nl/docs/backup-restore-cold) en repository's in hun wachtperiode worden overgeslagen.

| Laag | Vangt op |
|-------|---------|
| Watchdog van de router | Een container die is vastgelopen in een gezonde repository |
| Reconciler | Een repository waarvan het volume of de Docker-daemon is weggevallen |

## Wachtperiode en foutmarkeringen

Een repository die niet herstelt, wordt opnieuw geprobeerd met steeds langere tussenpozen.

| Aantal mislukkingen | Wachttijd voor de volgende poging |
|---------------|------------------------------|
| 1 | 1 minuut |
| 2 | 2 minuten |
| 3 | 5 minuten |
| 4 | 15 minuten |
| 5 | 30 minuten |
| 6 en later | 60 minuten |

Na 5 opeenvolgende mislukkingen schrijft de reconciler een markeerbestand en logt een fout. De markering blijft bestaan na logrotatie en betekent dat de repository aandacht van een beheerder nodig heeft. Het automatische herstel gaat door, met één poging per 60 minuten. Na een geslaagd herstel verdwijnt de markering.

Veelvoorkomende oorzaken:

- Een niet-vertrouwde of verlopen repositorylicentie.
- Een verwijderd sleutelbestand, waardoor aankoppelen zonder de schijfsleutel niet meer kan.
- Een kapotte Rediaccfile, bijvoorbeeld een syntaxisfout of een `up()` die altijd mislukt.

## Het herstel bekijken

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Elk markeerbestand is genoemd naar de GUID van een repository. Zoek de naam erbij op met `rdc repo list`. Nadat u de oorzaak heeft verholpen, volgt de volgende poging binnen 60 minuten. Wilt u dat het al gebeurt wanneer de timer de volgende keer loopt, verwijder dan de markering en de opgeslagen wachttijd:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Gerelateerd

- [Autostart bij het opstarten](/nl/docs/services-autostart)
- [Back-up en herstel](/nl/docs/backup-restore)
