---
title: "Varukoopiate kontrollimine ja parandamine"
description: "Kontrolli, et hetktõmmised taastuvad, tõesta kettavõti, paranda kahjustatud tükid, päästa alles jäänu ja loe tõrketeateid."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: et
sourceHash: "c85e91efbd4a61a6"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Varukoopiate kontrollimine ja parandamine

Üleslaaditud hetktõmmis pole veel hetktõmmis, mis taastub. Igal hetktõmmisel on kontrolliolek ja allolevad kontrollid liigutavad seda.

| Olek | Seab | Tõestab |
|-------|--------|--------|
| `unverified` | Iga uus hetktõmmis | Veel midagi |
| `verified` | Valikuline kontroll pärast käivitust, `--deep` või puhas `--store` läbimine | Ankur või salvestatud tükid vastavad oma räsidele |
| `proven` | `rdc backup check` või `--restore-test` | Kettavõti avab päris sisu |
| `failed` | Iga kontroll, mis leidis probleemi | Sellele ei tohi toetuda |

`failed` hetktõmmis jääb ebaõnnestunuks, kuni sama andmeid lugenud kontroll läbib. Säilitus hoiab ka iga voo uusimat `verified` ja uusimat `proven` hetktõmmist ning kummagi kustutamisest keeldutakse.

## Kontrolli käivitamine

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` räsib uuesti iga lahtri masinas.
- `--store` laseb serveril uuesti räsida iga salvestatud tükk ja nimetada iga puuduva või rikutud. See hõlmab hoidlat koos selle hargnemiste ja teistes masinates olevate koopiatega, sest neil on ühised tükid.
- `--restore-test` taastab ankru hetktõmmise ajutise nime all varukoopiahoidlast, võrdleb seda ja kustutab koopia. `--restore-to <machine>` käivitab selle mujal, kui allikal pole vaba ruumi.
- `rdc backup check` võtab selle hoidla uusima hetktõmmise, mis pärineb selle masinast, avab selle loendi kettavõtmega ja taastab ühe faili ajutisse kataloogi. Kontrolli hargnemist kujul `name:tag`. `--path <file>` valib faili. Hetktõmmis ilma salvestatud loendita pole `proven`.

Esimest kolme ei saa kombineerida. Ajastatud üksused ei hoia kettavõtit, seega `check` ja `--restore-test` käivituvad CLI-st. `check` iga kuu ja `--restore-test` iga kvartal on mõistlik sagedus.

## Ajastatud kontroll

`rdc backup schedule` lisab pärast iga käivitust juhuslike lahtrite valikulise kontrolli ja igapäevase taimeri, mis kontrollib täielikult ühe hoidla käivituse kohta, käies läbi kõik. Strateegia plokk `verify` häälestab seda.

## Taastamise tõestamine igas masinas

Masin, mis pole kunagi edasi-tagasi käinud, pole varundatud.

1. Käivita `rdc backup snapshot my-app`.
2. Kinnita see käsuga `rdc backup manifests my-app -o json`.
3. Käivita `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Võrdle koopiat ja käivita seejärel `rdc repo delete my-app-drill --yes`.

Elav hoidla jääb puutumata. Hoia mis tahes vana varundusskeem töös, kuni see on läbitud.

## Parandamine ja päästmine

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` laseb serveril iga kahjustatud objekti uuesti lugeda, kustutada see ainult siis, kui see on ikka vale, ja laadida lahter masina ankrust uuesti üles. See keeldub, kui varukoopia hoiab põlvnemisliini, märgib mõjutatud hetktõmmised `failed` ja väljub nullist erineva koodiga, kui ankrul puudub tükk. `--dry-run` ei muuda midagi.

`--salvage` on hetktõmmistele, mida ei saa parandada. See taastab ainult uue nime alla, kirjutab halvad lahtrid aukudena, loetleb need baidivahemiku järgi ja väljub nullist erineva koodiga `restored-damaged`. Auk hoidla krüpteerimispäises muudab tõmmise avamatuks, kuid üksik fail halvast lahtrist eemal taastub endiselt lipuga `--path`.

## Loendi võtmed

Hetktõmmiste loendid pitseeritakse avaliku võtmega, mille CLI paigaldab ajakava juurutamisel. `rdc backup toc-key sync my-app --dry-run` kontrollib seda ja `--replace` vahetab teise vastu. Hetktõmmis ilma loendita taastub endiselt tervikuna.

## Tõrketeated

Ebaõnnestunud hetktõmmis või kontroll või voog, mis lõpetab aruandmise, jõuab kontole ühe päevakokkuvõtte e-kirjana tellimuse kohta, mida juhib varukoopia tervise eelistus portaali lehel Teavitused. `rdc machine health` näitab ebaõnnestunud kontrolli ja väljub nullist erineva koodiga. Sihtmärgid lisavad oma hoiatused, vaata [Kriitilise taseme varukoopiad](/et/docs/backup-restore-critical).

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Varukoopia hetktõmmised](/et/docs/backup-restore-snapshots)
