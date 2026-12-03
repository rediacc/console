---
title: "Git-laadne hargnemine"
description: "Käsitle kirjutamisel kopeerivaid hargnemisi kui git-sissekandeid: külmuta hargnemine muutumatuks sissekandeks, nimeta harud, võta sissekanded välja kirjutatavatesse hargnemistesse ja käi läbi ajalugu."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: et
sourceHash: "86a575ff11f050a7"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Git-laadne hargnemine

Rediacc muudab kirjutamisel kopeerivad hargnemised git-laadseks ajalooks. **Sissekanne** on külmutatud, baidistabiilne hargnemine, mis keeldub haakimisest. **Haru** on nimi, mis osutab sissekandele. `rdc repo checkout` muudab sissekande tagasi kirjutatavaks hargnemiseks ja `rdc repo merge` ühendab kaks ajaloo joont.

Masin hoiab sissekandeid. Kohalik CLI konfiguratsioon hoiab harunimesid, `HEAD` ja viidalogi, mis on sama jaotus, mida git teeb objektide ja viidete vahel.

## Millal kasutada

- Külmuta väärt hargnemine, näiteks AI agendi käivituse tulemus tootmise hargnemises, ja nimeta see.
- Tee sissekanne enne riskantset migratsiooni, et saada tagasipööramispunkt, mis ei saa muutuda.
- Võrdle mis tahes kahte sissekannet käsuga [`rdc repo diff`](/et/docs/repo-diff).
- Liida üle vaadatud töö joon tagasi käsuga [`rdc repo merge`](/et/docs/repo-branching-merge).

Ühekordse koopia jaoks piisab tavalisest `rdc repo fork`. Sissekanded tasuvad end ära, kui olek on väärt nimetamist või saatmist.

## Sissekanne

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Hargnemine peab olema haagitud. Sissekanne salvestab sõnumi, autori, aja ja vanema ning töötav hargnemine jätkub muutumatuna. Muutumatu hoidla sissekandest keeldutakse: võta see esmalt välja kirjutatavasse hargnemisse.

## Haru

```bash
rdc repo branch my-app:work --branch staging
```

See salvestab ainult nime kohalikku konfiguratsiooni. Hargnemisel peab olema vähemalt üks sissekanne.

## Väljavõtmine

```bash
rdc repo checkout 4f3c2a1b9d8e --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Esimene vorm võtab välja sissekande GUID-i. Koos `--from` on esimene argument selle töötava hargnemise harunimi. Väljavõtmine on peaaegu kohene igal hoidla suurusel.

## Ajaloo läbimine

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` loeb sissekandmise ajal salvestatud vanemaahelat ilma midagi haakimata, uusimad esimesena. JSON-tulemuses on `success`, `start` ja massiiv `entries`. Igal kirjel on `guid`, `parent`, `immutable` ja, kui seatud, `message`, `author` ja `committed_at`.

## Muutumatud hargnemised

`rdc repo fork --immutable` loob külmutatud hargnemise ühes sammus, ilma eraldi sissekandeta. See on kasulik alusena, mis peab olema kahes masinas identne [deltaülekande](/et/docs/repo-branching-delta) jaoks.

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Piirangud

- Harunimed, `HEAD` ja viidalogi asuvad kohalikus konfiguratsioonis, mitte masinas. Sissekande pushimine saadab sissekande, mitte harunime.
- Sissekannet ei saa haakida. Võta see välja, et seda käivitada või muuta.
- Ajalugu on üks vanemaahel. `log` peatub sissekandel, mille metaandmed päritavas masinas puuduvad.

## Seotud

- [Liitmine ja puhastamine](/et/docs/repo-branching-merge)
- [Delta-push ja -pull](/et/docs/repo-branching-delta)
- [rdc repo diff](/et/docs/repo-diff)
- [Repositooriumid](/et/docs/repositories)
- [Hargnemise õpetus](/et/docs/tutorial-branching)
