---
title: "Zarošana kā Git"
description: "Izmantojiet atzarojumus kā Git komitus: iesaldējiet atzarojumu nemainīgā komitā, nosauciet zarus, atveriet komitus rakstāmos atzarojumos un pārlūkojiet vēsturi."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: lv
sourceHash: "bc3cbc366cf18cbc"
---

# Zarošana kā Git

Rediacc tūlītējos atzarojumus pārvērš vēsturē, kas līdzinās Git. **Komits** ir iesaldēts, baitu līmenī nemainīgs atzarojums, ko nevar piemontēt. **Zars** ir nosaukums, kas norāda uz komitu. `rdc repo checkout` komitu atkal pārvērš rakstāmā atzarojumā, un `rdc repo merge` apvieno divas vēstures līnijas.

Komitus glabā ierīce. Zaru nosaukumus, `HEAD` un reflog glabā lokālā CLI konfigurācija; tāpat Git nošķir objektus un atsauces.

## Kad to izmantot

- Iesaldējiet saglabāšanas vērtu atzarojumu, piemēram, MI aģenta darba rezultātu produkcijas vides atzarojumā, un nosauciet to.
- Izveidojiet komitu pirms riskantas migrācijas, lai būtu nemainīgs punkts, pie kura atgriezties.
- Salīdziniet jebkurus divus komitus ar [`rdc repo diff`](/lv/docs/repo-diff).
- Apvienojiet pārskatītu darba līniju atpakaļ ar [`rdc repo merge`](/lv/docs/repo-branching-merge).

Vienreizējai kopijai pietiek ar parastu `rdc repo fork`. Komiti atmaksājas, kad stāvokli ir vērts nosaukt vai nodot tālāk.

## Komits

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Atzarojumam jābūt piemontētam. Komits reģistrē ziņojumu, autoru, laiku un vecāku, un darba atzarojums turpina darboties nemainīts. Nemainīga repozitorija komitēšanu noraida: vispirms atveriet to rakstāmā atzarojumā.

## Zars

```bash
rdc repo branch my-app:work --branch staging
```

Tas tikai ieraksta nosaukumu lokālajā konfigurācijā. Atzarojumam vajag vismaz vienu komitu.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Pirmā forma atver komitu pēc tā pilnā GUID, ko izdrukā `rdc repo commit`. Saīsinātu GUID neatrod. Ar `--from` pirmais arguments ir zara nosaukums šajā darba atzarojumā. Checkout notiek gandrīz acumirklī neatkarīgi no repozitorija izmēra.

## Vēstures pārlūkošana

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` lasa komitēšanas brīdī reģistrēto vecāku ķēdi, neko nepiemontējot, sākot ar jaunāko. JSON rezultātā ir `success`, `start` un masīvs `entries`. Katrā ierakstā ir `guid`, `parent`, `immutable` un, ja iestatīti, `message`, `author` un `committed_at`.

## Nemainīgi atzarojumi

`rdc repo fork --immutable` vienā solī izveido iesaldētu atzarojumu bez atsevišķa komita. Tas noder kā bāze, kurai divās ierīcēs jābūt identiskai, lai veiktu [delta pārraidi](/lv/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Ierobežojumi

- Zaru nosaukumi, `HEAD` un reflog glabājas lokālajā konfigurācijā, nevis ierīcē. Nosūtot komitu, pārsūta komitu, nevis zara nosaukumu.
- Komitu nevar piemontēt. Lai to palaistu vai rediģētu, atveriet to ar checkout.
- Vēsture ir viena vecāku ķēde. `log` apstājas pie komita, kura metadatu vaicātajā ierīcē nav.

## Saistītās lapas

- [Komitu apvienošana un tīrīšana](/lv/docs/repo-branching-merge)
- [Delta nosūtīšana un ielāde](/lv/docs/repo-branching-delta)
- [rdc repo diff](/lv/docs/repo-diff)
- [Repozitoriji](/lv/docs/repositories)
- [Zarošanas pamācība](/lv/docs/tutorial-branching)
