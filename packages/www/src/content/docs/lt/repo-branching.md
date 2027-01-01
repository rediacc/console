---
title: "Šakojimas kaip su Git"
description: "Naudokite atšakas kaip git įrašus (commit): užfiksuokite atšaką nekeičiamu įrašu, pavadinkite šakas, atverkite įrašus kaip rašomas atšakas ir peržiūrėkite istoriją."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: lt
sourceHash: "bc3cbc366cf18cbc"
---

# Šakojimas kaip su Git

Rediacc akimirksniu sukuriamas atšakas paverčia istorija, panašia į git. **Įrašas (commit)** yra užfiksuota, baitų lygiu nekintanti atšaka, kurios negalima prijungti. **Šaka (branch)** yra pavadinimas, rodantis į įrašą. `rdc repo checkout` įrašą vėl paverčia rašoma atšaka, o `rdc repo merge` sulieja dvi istorijos linijas.

Įrašai laikomi įrenginyje. Šakų pavadinimai, `HEAD` ir reflog laikomi vietinėje CLI konfigūracijoje, taip pat kaip git atskiria objektus ir nuorodas (refs).

## Kada naudoti

- Užfiksuokite ir pavadinkite išsaugoti vertą atšaką, pavyzdžiui, DI agento darbo gamybinės aplinkos atšakoje rezultatą.
- Prieš rizikingą migraciją padarykite įrašą, kad turėtumėte nekintantį grįžimo tašką.
- Palyginkite bet kuriuos du įrašus su [`rdc repo diff`](/lt/docs/repo-diff).
- Peržiūrėtą darbo liniją suliekite atgal su [`rdc repo merge`](/lt/docs/repo-branching-merge).

Vienkartinei kopijai pakanka paprasto `rdc repo fork`. Įrašai apsimoka, kai būseną verta pavadinti ar perduoti.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Atšaka turi būti prijungta. Įraše išsaugoma žinutė, autorius, laikas ir ankstesnis įrašas, o darbinė atšaka lieka, kaip buvusi. Padaryti nekeičiamos saugyklos įrašą (commit) neleidžiama: pirma atverkite ją kaip rašomą atšaką su checkout.

## Šaka

```bash
rdc repo branch my-app:work --branch staging
```

Taip tik įrašomas pavadinimas vietinėje konfigūracijoje. Atšaka turi turėti bent vieną įrašą.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Pirmoji forma atveria įrašą pagal visą jo GUID, kurį išveda `rdc repo commit`. Sutrumpintas GUID nerandamas. Su `--from` pirmasis argumentas yra tos darbinės atšakos šakos pavadinimas. Checkout įvyksta beveik akimirksniu, kad ir kokio dydžio būtų saugykla.

## Istorijos peržiūra

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` nuskaito įrašant užfiksuotą ankstesnių įrašų grandinę nieko neprijungdama, naujausi pirmi. JSON rezultate yra `success`, `start` ir masyvas `entries`. Kiekvienas jo elementas turi `guid`, `parent`, `immutable` ir, jei nustatyta, `message`, `author` bei `committed_at`.

## Nekeičiamos atšakos

`rdc repo fork --immutable` sukuria užfiksuotą atšaką vienu žingsniu, be atskiro įrašo (commit). Tai naudinga kaip bazė, kuri dviejuose įrenginiuose turi būti vienoda [delta perkėlimui](/lt/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Apribojimai

- Šakų pavadinimai, `HEAD` ir reflog laikomi vietinėje konfigūracijoje, o ne įrenginyje. Siunčiant įrašą (push) nusiunčiamas įrašas, bet ne šakos pavadinimas.
- Įrašo prijungti negalima. Norėdami jį paleisti ar redaguoti, atverkite su checkout.
- Istorija yra viena ankstesnių įrašų grandinė. `log` sustoja ties įrašu, kurio metaduomenų užklaustame įrenginyje nėra.

## Susiję puslapiai

- [Įrašų suliejimas ir sutvarkymas](/lt/docs/repo-branching-merge)
- [Delta perkėlimas (push ir pull)](/lt/docs/repo-branching-delta)
- [rdc repo diff](/lt/docs/repo-diff)
- [Saugyklos](/lt/docs/repositories)
- [Šakojimo pamoka](/lt/docs/tutorial-branching)
