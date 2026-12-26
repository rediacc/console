---
title: "Stebėjimas"
description: "Tikrinkite įrenginio ir saugyklų būklę, konteinerius, paslaugas ir vietą diske bei vykdykite diagnostiką iš CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: lt
sourceHash: "3f198cf606092ff9"
---

# Stebėjimas

CLI praneša apie įrenginio, jo saugyklų, konteinerių ir paslaugų bei vietinės aplinkos būklę. Kiekviena patikra tik skaito ir grąžina išėjimo kodą, todėl tos pačios komandos veikia ir rankiniu būdu, ir CI.

## Įrenginio būklė

```bash
rdc machine health server-1
```

Ataskaita apima sistemos išteklius, konteinerius, systemd paslaugas, disko būklę, saugyklų prijungimus ir naudojimą, atsargines kopijas, licencijas, pasenusius Rediacc agento procesus, saugyklų būklę ir tarpinio serverio sertifikatus. Kiekvienas radinys turi kodą, svarbumą (`info`, `warning`, `error` arba `critical`), objektą ir aprašymą. Radiniai, kuriuos galima saugiai ištaisyti, turi ir `fix`.

| Išėjimo kodas | Reikšmė |
|---|---|
| `0` | Radinių nėra |
| `1` | Įspėjimas |
| `2` | Klaida |
| `3` | Kritinė būklė: gendantis diskas arba konteineris ar paslauga paleidimo iš naujo cikle |

Pridėkite `--output json`, kad gautumėte visą ataskaitą su `findings` ir po vieną `repo_health` įrašą kiekvienai saugyklai.

Kai sertifikato galiojimui liko mažiau nei 21 diena, pateikiamas `cert.expiry.near` (įspėjimas, o likus mažiau nei 7 dienoms, klaida). Tarpinis serveris atnaujina 30 dienų iš anksto, todėl toks signalas reiškia, kad atnaujinti nepavyksta jau kelias dienas. `acme.challenge.cname-shared` pažymi DNS įrašus, dėl kurių atnaujinimai susiduria. Abu ištaisomi [taisymu](/lt/docs/monitoring-repair).

## Saugyklos būklė

Rediaccfile gali apibrėžti funkciją `health()`: išėjimo kodas `0` reiškia, kad viskas gerai, `1` įspėjimą, o `2` klaidą ([Paslaugos](/lt/docs/services)).

```bash
rdc repo health my-app@server-1
```

Saugykla be `health()` patikros išveda **no check** ir grąžina `0`; ji niekada nerodoma kaip geros būklės. Patikra, kuriai baigiasi laikas, kuri nutraukiama arba nepasiekia įrenginio, laikoma klaida. `rdc machine health` įvykdo kiekvienos prijungtos saugyklos patikrą ir prasčiausią lygį įtraukia į savo išėjimo kodą.

## Konteineriai, paslaugos ir saugyklos

`rdc machine status` priima po vieną parinktį kiekvienam vaizdui. Kiekvienas vaizdas priima `--output json`.

| Komanda | Ką rodo |
|---|---|
| `rdc machine status server-1` | Pagrindinio kompiuterio, atminties, disko, duomenų talpyklos ir saugyklų apžvalgą |
| `rdc machine status server-1 --containers` | Konteinerių būseną, būklę, CPU, atmintį ir saugyklą, kuriai jie priklauso |
| `rdc machine status server-1 --services` | systemd vienetus, būseną ir paleidimų iš naujo skaičių |
| `rdc machine status server-1 --repositories` | Dydį, prijungimo būseną, Docker demoną, konteinerius ir disko naudojimą |

`--health-check` prideda aktyvias konteinerių patikras. `--stability-check` pažymi sugedusius vienetus ir vienetus, paleistus iš naujo daugiau nei 3 kartus. `--search <text>` atrenka saugyklas pagal pavadinimą ar prijungimo kelią.

## Duomenų saugyklos būklė

`rdc machine status server-1 --storage-health` praneša kiekvienos saugyklos kvotą, paskirtą vietą, unikalius ir bendrus duomenis bei atlaisvinamą vietą, taip pat telkinio santrauką. Žr. [Duomenų saugyklos būklė ir patikra](/lt/docs/monitoring-storage).

## Taisymas

`rdc machine repair` pritaiko saugius būklės radinių taisymus ir patikrina iš naujo. Klasės, priežiūros langai, saugyklų taisymas ir ACME atskaitos taškas aprašyti puslapyje [Stebėjimas: taisymas](/lt/docs/monitoring-repair).

## Diagnostika

```bash
rdc doctor
```

`rdc doctor` tikrina CLI, Node.js, Rediacc agentą, Docker, aktyvią konfigūraciją, SSH raktą ir vietinių virtualiųjų mašinų palaikymą. Kiekviena patikra praneša OK, Warning arba Error, o išėjimo kodas atitinkamai yra `0`, `1` arba `2`. Kai kas nors neveikia, pirmiausia vykdykite šią komandą.

## Paslaugų parengtis diegimo metu

Vykdant `repo up`, paslaugomis, kurių būklę Docker laiko gera, pasitikima iškart. Kitos HTTP paslaugos tikrinamos per TCP iki 15 sekundžių. [Docker būklės patikra](https://docs.docker.com/reference/dockerfile/#healthcheck) lėtai pasileidžiančioms paslaugoms diegimui duoda aiškų parengties signalą.

## Susiję puslapiai

- [Stebėjimas: taisymas](/lt/docs/monitoring-repair)
- [Stebėjimas: duomenų saugyklos būklė ir patikra](/lt/docs/monitoring-storage)
- [Trikčių šalinimas](/lt/docs/troubleshooting)
- [Paslaugos](/lt/docs/services)
- [SIEM integracija](/lt/docs/siem-integration)
