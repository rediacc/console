---
title: SIEM-integráció
description: Irányítsa a Rediacc auditeseményeit Splunk, OpenSearch, Sentinel vagy bármely OpenTelemetry-kompatibilis SIEM felé, és olvassa ugyanezeket az eseményeket a portálon.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: hu
sourceHash: "5dfa78d5ae8a4ca6"
---

# SIEM-integráció

Minden fiókszintű esemény (bejelentkezés, konfigurációtár, licencek) és minden gépszintű CLI-művelet (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) a fiókkiszolgáló auditnaplójába kerül, és OpenTelemetry-naplóbejegyzésként is megjelenik. A fiókkiszolgálóra irányított OpenTelemetry Collector továbbítja ezeket a bejegyzéseket Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch vagy bármely más SIEM felé.

A gyűjtő referenciatelepítése a nyilvános adattárban, a [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector) alatt található.

## A bejegyzések attribútumai

Az eseménytípusok zárt listát alkotnak, új típus felvételéhez CI által ellenőrzött kódmódosítás kell, így a szabályok írói támaszkodhatnak a szókészletre.

| Attribútum | Jelentés |
|---|---|
| `event.domain` | Mindig `rediacc.audit`; erre szűrve figyelmen kívül hagyhatja a többi naplót |
| `event.name` | Az eseménytípus, például `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` és így tovább |
| `enduser.id` | A kezdeményező felhasználó |
| `organization.id`, `team.id` | A szervezet és a csapat hatóköre |
| `audit.data.*` | A művelet részletei egyszintű mezőkben |

## A feldolgozási lánc beállítása

1. Telepítse a gyűjtőt:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   A `:4318` porton figyel (OTLP HTTP felett), és alapértelmezés szerint a saját kimenetére írja a bejegyzéseket, így előbb ellenőrizheti a láncot.

2. Irányítsa rá a fiókkiszolgálót egy környezeti változóval, majd indítsa újra a kiszolgálót. A helyszíni kiszolgáló ezt a folyamatkörnyezetében állítja be.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. A `config.yaml` fájlban vegye ki a megjegyzésből az egyik exportert, és használja a `debug` helyett a `logs` feldolgozási láncban, majd indítsa újra a gyűjtőt. A fájl példákat tartalmaz OpenSearch, Splunk HEC, AWS CloudWatch Logs és Microsoft Sentinel (az Azure Monitor exporteren keresztül) számára. Bármely naplót fogadó [contrib exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) is működik.

Az érzékeny kulcsok, például jelszavak, tokenek és titkok a gyűjtőben, még exportálás előtt ki vannak takarva.

## Észlelési szabályok

Az események jól illeszkednek a [Sigma](https://sigmahq.io) szabályokhoz, amelyeket a `sigma-cli` alakít át az egyes SIEM-ek natív lekérdezéseivé. Ez a szabály a sikertelen adattárforkra illeszkedik:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## Megbízhatóság

Az események küldése nem vár visszajelzésre (fire-and-forget). A gyűjtő kiesése sosem blokkol vagy hiúsít meg egy Rediacc-kérést, és minden esemény megmarad az auditnaplóban. A rövid kieséseket a gyűjtő kötegelése és újrapróbálkozása áthidalja.

## Megfelelőség

Az auditlánc a hozzáférés-naplózási és megfigyelési kontrollok bemenete, például a GDPR 30. cikke, a SOC 2 CC6.1 és CC7.2, a PCI DSS Req 10 és a NIS2 21. cikke számára. Az incidensek idővonalai, határidő-számlálói és szakaszos jelentései külön funkciók ([Incidenskezelés](/hu/docs/incident-response)).

## Konzolaudit

A **/account/console/audit** a webkonzolon végzett műveletek portálon belüli nézete, tulajdonosok és adminisztrátorok számára. Arra válaszol, ki mit futtatott, és ez a leggyorsabb ellenőrzés egy SIEM bekötése előtt.

1. Olvassa a bejegyzéseket: parancsfuttatások, konfiguráció- és irányelvmentések, megerősítések és felfedések, a legújabbtól kezdve, időponttal, típussal, végrehajtóval, céllal és részletekkel. Az ügynökök és a támogatás műveletei megjelölve szerepelnek.
2. Szűrjön eseménytípusra vagy végrehajtó felhasználó azonosítójára, a régebbi bejegyzésekhez pedig válassza a **Több betöltése** gombot.
3. Ellenőrizze a hashláncot. Minden napnál látszik, hogy ép, sérült vagy még nem tömörített, az olvashatatlan bejegyzéseket pedig megszámolja.

Az audit nélküli csomagon lévő szervezet a napi bejegyzésszámok előnézetét és az előfizetés oldalára mutató linket látja.

## Kapcsolódó oldalak

- [Megfigyelés](/hu/docs/monitoring)
- [Forenzika](/hu/docs/forensics)
- [Biztonsági modell](/hu/docs/security-model)
