---
title: "Releasekanalen"
description: "Hoe Edge en Stable verschillen, en welk kanaal u gebruikt."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: nl
sourceHash: "ae269d80d87b7991"
---

Rediacc levert updates van de CLI via twee kanalen, **Stable** en **Edge**. Beide verbinden met hetzelfde product, dus een account, het abonnement en de limieten zijn op beide identiek. De kanalen verschillen alleen in hoe snel een release een installatie bereikt.

## De kanalen vergelijken

| | Stable | Edge |
|---|---|---|
| **Releaseritme** | Na 7 dagen proefdraaien op Edge | Bij elke merge naar main |
| **Geschikt voor** | Productie en betaalde workloads | Vroege toegang en evaluatie |
| **Afweging** | De nieuwste functies komen tot 7 dagen later | Nieuwere, minder geteste code |
| **Abonnementen, limieten, account en gegevens** | Gelijk | Gelijk |

Edge is de standaard: de installatiescripts en `rdc update` gebruiken het, tenzij een kanaal is gekozen of al in de configuratie is opgeslagen. Kies Stable voor productie en betaalde workloads. Kritieke hotfixes kunnen op Stable worden uitgebracht zonder op het proefdraaien te wachten.

## Hoe promotie werkt

1. Elke merge naar main wordt meteen op Edge uitgebracht.
2. Na 7 dagen op Edge wordt de release naar Stable gepromoveerd.
3. Een kritieke hotfix kan tegelijk naar beide kanalen.

Stable loopt dus hoogstens 7 dagen achter op Edge, en het proefdraaien vangt regressies op voordat ze Stable bereiken.

## Eén product, twee kanalen

Een account staat in zijn dataregio (`eu.rediacc.cloud`, `us.rediacc.cloud` of `asia.rediacc.cloud`), welk kanaal er ook wordt gebruikt. Van kanaal wisselen raakt nooit het account, de gegevens of het abonnement. Zie [Dataregio's](/nl/docs/data-regions).

## Van kanaal wisselen

De CLI gebruikt het kanaal dat bij de installatie is gekozen. Installatieopdrachten, de instelling van pakketbeheerders en Docker-tags per kanaal staan in [Installatie](/nl/docs/installation). Een geïnstalleerde CLI omschakelen:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Versiebeleid

De hoofdbeheerder van een deployment stelt op **/account/admin/version-policy** de oudste clientversies in die de dienst accepteert, zodat een release kan worden uitgefaseerd zonder te wachten tot elke installatie is bijgewerkt. Elk type client (CLI, desktop en web) heeft een eigen rij.

1. **Add** met de naam van het type client, naast **Add policy for:**, opent een nieuwe rij voor een type client dat er nog geen heeft.
2. **Edit** stelt de **Min Version** in, waaronder de dienst de client weigert, en de **Warn Version**, waaronder de client de melding krijgt dat een update nodig is.
3. **Save**, of **Add** in een nieuwe rij, legt de wijziging vast met het tijdstip en de beheerder die haar heeft gedaan.

## Gerelateerd

- [Installatie](/nl/docs/installation)
- [Dataregio's](/nl/docs/data-regions)
