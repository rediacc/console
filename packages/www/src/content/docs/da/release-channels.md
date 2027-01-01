---
title: "Udgivelseskanaler"
description: "Forskellen på Edge og Stable, og hvilken kanal du skal køre."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: da
sourceHash: "ae269d80d87b7991"
---

Rediacc udsender opdateringer til CLI'en gennem to kanaler, **Stable** og **Edge**. Begge forbinder til det samme produkt, så en konto, dens plan og dens grænser er identiske på begge. Kanalerne adskiller sig kun ved, hvor hurtigt en udgivelse når frem til en installation.

## Sammenlign kanalerne

| | Stable | Edge |
|---|---|---|
| **Udgivelsesrytme** | Efter 7 dages afprøvning på Edge | Hver merge til main |
| **Bedst til** | Produktion og betalte workloads | Tidlig adgang og evaluering |
| **Afvejning** | De nyeste funktioner kommer op til 7 dage senere | Nyere og mindre testet kode |
| **Planer, grænser, konto og data** | Ens | Ens |

Edge er standard: installationsscripts og `rdc update` bruger den, medmindre en kanal er valgt eller allerede gemt i konfigurationen. Til produktion og betalte workloads vælges Stable. Kritiske hotfixes kan udgives til Stable uden at vente på afprøvningen.

## Sådan sker forfremmelsen

1. Hver merge til main udgives straks til Edge.
2. Efter 7 dage på Edge forfremmes udgivelsen til Stable.
3. Et kritisk hotfix kan gå til begge kanaler på én gang.

Stable ligger derfor højst 7 dage efter Edge, og afprøvningen fanger regressioner, før de når frem.

## Ét produkt, to kanaler

En konto ligger i sin dataregion (`eu.rediacc.cloud`, `us.rediacc.cloud` eller `asia.rediacc.cloud`), uanset hvilken kanal der køres. Et skift af kanal påvirker aldrig kontoen, dens data eller dens abonnement. Se [Dataregioner](/da/docs/data-regions).

## Skift kanal

CLI'en bruger den kanal, der blev valgt ved installationen. Installationskommandoer, opsætning af pakkehåndtering og Docker-tags pr. kanal står i [Installation](/da/docs/installation). Sådan skifter du en installeret CLI:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Versionspolitik

Root-administratoren for en installation fastsætter på **/account/admin/version-policy** de ældste klientversioner, tjenesten accepterer, så en udgivelse kan udfases uden at vente på, at alle installationer opdateres. Hver klienttype (CLI, desktop og web) har sin egen række.

1. **Add** med navnet på klienttypen, ved siden af **Add policy for:**, åbner en ny række for en klienttype, der ikke har nogen.
2. **Edit** fastsætter **Min Version** og **Warn Version**. Tjenesten afviser klienter under den første og beder klienter under den anden om at opdatere.
3. **Save**, eller **Add** i en ny række, registrerer ændringen med tidspunktet og den administrator, der foretog den.

## Relateret

- [Installation](/da/docs/installation)
- [Dataregioner](/da/docs/data-regions)
