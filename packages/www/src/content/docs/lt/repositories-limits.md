---
title: "Saugyklos išteklių ribos"
description: "Apribokite saugyklos atmintį, CPU, disko įvestį bei išvestį ir procesų skaičių ir suteikite jai RAM tomą."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: lt
sourceHash: "80b5e823cf4a4121"
---

# Saugyklos išteklių ribos

Pagal numatytuosius nustatymus saugykla neturi atminties, CPU ar įvesties bei išvesties ribos, todėl viena labai apkrauta saugykla gali atimti išteklius iš pagrindinio kompiuterio ir visų kitų jame esančių saugyklų. Riba galioja visai saugyklai: jos konteinerius, jos Rediaccfile funkcijas `up()` ir `down()` bei jos RAM tomą.

## Ribų nustatymas

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Parinktis | Reikšmė |
|---|---|
| `--memory-max` | Atminties riba (`10G`). Pasiekus ribą, vienas saugyklos konteineris nutraukiamas dėl atminties trūkumo (OOM), o niekas už saugyklos ribų nenutraukiama |
| `--memory-high` | Lėtinimo taškas žemiau ribos: jį viršijus, atmintis atlaisvinama intensyviau |
| `--cpu-max` | CPU riba branduoliais (`4`, `2.5`) arba procentais (`250%`) |
| `--io-max` | Disko riba: bet kuris `rbps=`, `wbps=` (baitai per sekundę), `riops=`, `wiops=` (operacijos per sekundę) poaibis |
| `--pids-max` | Procesų riba |
| `--ram-volume` | RAM tomo dydis (žr. toliau) |
| `--clear-limits` | Pašalinti visas ribas ir RAM tomą |
| `--force` | Leisti atminties ribą, mažesnę už dabartinį saugyklos naudojimą |

- Reikšmė `max` pašalina vieną ribą, pavyzdžiui, `--memory-max max` arba `--io-max wbps=max`.
- Pakeitimas veikiančiai saugyklai pritaikomas be paleidimo iš naujo.
- Pasiekus ribą, nutraukiamas tik tas konteineris, kuriame yra didžiausias procesas. Kiti konteineriai ir visos kitos saugyklos veikia toliau.
- `rdc machine status` rodo atminties naudojimą, palyginti su riba, OOM nutraukimus ir RAM tomą, taip pat įvardija kiekvieną saugyklą be atminties ribos.

## Kas gali keisti ribas

Saugyklos konteineriai, Rediaccfile ir terminalo seansai negali nei perskaityti, nei pakeisti jos ribų. DI agentui, keičiančiam pagrindinės (grand) saugyklos ribas, reikia `REDIACC_ALLOW_GRAND_REPO`, kaip ir kelio leidimui. Atšakai nieko nereikia.

Atšaka paveldi pirminės saugyklos ribas ir RAM tomą, todėl apribotos saugyklos atšaka niekada neveikia be ribų.

## RAM tomas

`--ram-volume 8G` suteikia saugyklai RAM diską kataloge `.ram` jos prijungimo vietoje. Konteineriai susieja kelią jame kaip bet kurį saugyklos kelią, pavyzdžiui, `./.ram/data:/var/lib/data`.

Jo atminties puslapiai įskaičiuojami į atminties ribą, todėl riba turi būti bent 1 GB didesnė už tomo dydį. `--memory-max 10G --ram-volume 8G` priimama, o `--memory-max 8G --ram-volume 8G` atmetama.

| Įvykis | Kas prarandama |
|---|---|
| `repo down --unmount`, planuotas paleidimas iš naujo | Viskas, ko neįrašo `down()` |
| Gedimas, elektros dingimas, neplanuotas paleidimas iš naujo | Viskas nuo paskutinio `down()` |
| Atsarginė kopija arba atšaka | Tomas nėra atvaizdo dalis. Atšakos `up()` atkuria iš paskutinio pirminės saugyklos įrašymo |

Kol tomas prijungtas, `up()` ir `down()` gauna `REDIACC_RAM_DIR`. Schema tokia: funkcijoje `up()` įrašytus duomenis atkurkite į `$REDIACC_RAM_DIR` tik tada, kai nėra `$REDIACC_RAM_DIR/.restored`, tada sukurkite šį žymeklį. Funkcijoje `down()` sustabdykite paslaugas, tada nukopijuokite duomenis į išsaugojimo katalogą saugykloje.

## Atšakos išeinantis srautas

`--egress <policy>` nustato, ką atšaka gali pasiekti tinkle: `none`, `registry`, `open` arba kableliais atskirtą serverių sąrašą. `--egress-shells bound|exempt` nurodo, ar terminalo ir VS Code apvalkalai laikosi šios politikos.

## Susiję puslapiai

- [Saugyklos](/lt/docs/repositories)
- [Saugyklos vieta ir dydis](/lt/docs/repositories-storage)
- [Paslaugos](/lt/docs/services)
