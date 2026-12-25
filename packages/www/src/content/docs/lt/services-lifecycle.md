---
title: "Rediaccfile gyvavimo ciklas"
description: "Rediaccfile funkcijų būklės patikros, taisymo klasės, laiko ribos ir stabdymo tvarka."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: lt
sourceHash: "34c86df1d8a0ed66"
---

# Rediaccfile gyvavimo ciklas

Be `up()` ir `down()`, Rediaccfile gali pranešti saugyklos būklę ir ją sutaisyti. Kiekviena funkcija turi laiko ribą, o `down()` visada gauna galimybę baigti prieš sustabdant konteinerius. Pagrindai aprašyti puslapyje [Paslaugos](/lt/docs/services).

## Būklė

`health()` praneša pačios saugyklos būseną išėjimo kodu: `0` gerai, `1` įspėjimas, `2` klaida, `75` dar įšyla (įspėjimas). Ji vykdoma per `rdc repo health`, `rdc machine health` ir per diegimo būklės patikrą.

- Vykdoma kiekvieno Rediaccfile `health()`, o galioja blogiausias lygis.
- Saugykla, kurioje nė vienas Rediaccfile neapibrėžia `health()`, praneša, kad patikros nėra, bet niekada nerodoma kaip geros būklės.
- Viršyta laiko riba `rdc repo health` ir `rdc machine health` atveju yra klaida. Diegimo būklės patikra tai laiko tebevykstančiu įšilimu ir bando dar kartą.

## Taisymas

`repair()` vykdoma per `rdc repo repair`, taip pat per `rdc machine repair` saugyklai, kurios `health()` rezultatas nėra geras. Ji vykdoma tik tada, kai to paties failo `health()` rezultatas nėra geras, o po to `health()` vykdoma dar kartą. Nepavykusi arba laiko ribą viršijusi `repair()` yra klaida. Dar įšylančios saugyklos geriau neliesti.

`repair()` gauna `REDIACC_HEALTH_LEVEL` (`warning` arba `error`) ir `REDIACC_HEALTH_OUTPUT` (`health()` išvesties pabaigą). Komentaro eilutė nurodo, kiek saugi funkcija:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Klasė | Kas ją vykdo |
|---|---|
| `auto-safe` | `rdc machine repair` ir `rdc repo repair` vykdo ją patys |
| `auto-with-backup` | Vykdoma tik su `--with-backup`, po sėkmingos momentinės kopijos |
| `operator-only` | Niekada savaime. `rdc repo repair` pirmiausia paklausia arba priima `--yes`, o `rdc machine repair` jos niekada nevykdo |

`repair()` be deklaracijos yra `operator-only`. `window=only` leidžia vykdyti tik įrenginio priežiūros lango metu (žr. [Stebėjimas](/lt/docs/monitoring#repair)), nebent nurodyta `--window-override`. Kai klasę nurodo kelios eilutės, galioja griežčiausia.

## Laiko ribos

`up()` ir `down()` turi po 10 minučių. Rediaccfile gali padidinti ribą komentaro eilute:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Raktas | Numatytoji reikšmė | Didžiausia reikšmė |
|---|---|---|
| `up` | 10 minučių | 60 minučių |
| `down` | 10 minučių | 15 minučių |
| `backup` | 30 sekundžių | 300 sekundžių |
| `health` | 30 sekundžių | 300 sekundžių |
| `repair` | 5 minutės | 30 minučių |

Direktyva ribą tik padidina ir apribojama didžiausia reikšme, todėl saugykla negali sutrumpinti `down()` tiek, kad ji būtų nutraukta. Nežinomi raktai ignoruojami su įspėjimu. Viršijus laiko ribą, funkcijos paprašoma sustoti, o po 10 sekundžių ji nutraukiama.

## Stabdymo tvarka

Saugyklos konteineriai nesustabdomi, kol nebaigta jos `down()`. Tai galioja `rdc repo down --unmount`, `machine converge`, saugyklos Docker paslaugos paleidimui iš naujo ir pagrindinio kompiuterio išjungimui, o `down()` kiekvienam sustabdymui vykdoma vieną kartą.

- Kai `down()` viršija laiko ribą veiksme, kuriam jos reikia pirmiausia, pavyzdžiui, `repo down --unmount`, konteineriai lieka veikti. Su `--force` vis tiek tęsiama.
- Kai `down()` viršija laiko ribą išjungiant kompiuterį ar paleidžiant paslaugą iš naujo, ji nutraukiama ir stabdymas tęsiamas.
- Sugedus Docker demonui ar pagrindiniam kompiuteriui arba dingus elektrai, `down()` praleidžiama.

## Susiję puslapiai

- [Paslaugos](/lt/docs/services)
- [Automatinis paleidimas ir atsigavimas](/lt/docs/autostart-recovery)
- [Stebėjimas](/lt/docs/monitoring)
