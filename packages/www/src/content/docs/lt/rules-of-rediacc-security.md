---
title: "Saugumo taisyklės"
description: "Rediacc saugyklų šifravimo, prisijungimo duomenų, smėliadėžės ir pagrindinio kompiuterio saugumo politikos."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: lt
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Saugumo taisyklės

Saugyklos diske saugomos užšifruotos ir yra izoliuotos viena nuo kitos. Kelios to pasekmės turi įtakos programų veikimui ir operatorių darbui, ir jos surinktos čia.

## Šifravimas ir prisijungimo duomenys

- **Šifravimas privalomas** standartinėms saugykloms, ir kiekviena saugykla turi savo raktą.
- **Prisijungimo duomenys laikomi CLI konfigūracijoje**, numatytosios konfigūracijos atveju `~/.config/rediacc/rediacc.json`. Praradus konfigūraciją prarandama prieiga prie užšifruotų tomų, todėl darykite jos atsarginę kopiją.
- **Niekada neįtraukite prisijungimo duomenų į versijų saugyklą (commit).** Naudokite `env_file`, atskirų saugyklų paslaptis (žr. [Saugyklos paslaptys](/lt/docs/repositories-secrets)) ir `up()` sugeneruotas paslaptis.
- **Izoliacija.** Kiekvienos saugyklos Docker demonas, tinklas ir duomenų saugykla atskirti nuo visų kitų įrenginio saugyklų.

## Smėliadėžė

DI agentai pagal numatytuosius nustatymus dirba tik atšakų režimu. Kiekviena saugykla turi savo SSH raktą, o kiekvienas ryšys veikia smėliadėžėje: kitų saugyklų perskaityti negalima, rašymas į namų katalogą atskirtas kiekvienai saugyklai, o ribą užtikrina branduolys.

`sudo` smėliadėžėje nepavyksta su pranešimu `no new privileges flag is set`. Taip padaryta sąmoningai: smėliadėžė draudžia didinti teises, o saugyklos savininkas jau turi visus saugyklos viduje reikalingus leidimus. Privilegijuotus darbus pagrindiniame kompiuteryje vykdykite už smėliadėžės ribų arba iš Rediaccfile funkcijos `up()`, įdiegtos su `rdc repo up`.

## Pagrindinio kompiuterio saugumo politikos

`rdc machine setup` neįdiegia jokios savos SELinux politikos ar AppArmor profilio. Visose palaikomose operacinėse sistemose konteineriai veikia pagal numatytąją pagrindinio kompiuterio politiką. Jei konteinerių lygmeniu reikia griežtesnio apribojimo, sukonfigūruokite jį prieš diegdami.

| OS | Numatytoji politika |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor su standartiniu Docker konteinerių profiliu |
| Fedora 43, Oracle Linux 10 | SELinux veikia priverstiniu režimu, standartinis konteinerio kontekstas; papildomos politikos nėra |
| Debian 13 | AppArmor yra, bet taikomas ne visoms sritims; Docker profilis vis tiek galioja |

Paslauga veikia be AppArmor profilio apribojimų tik tada, kai jos compose faile nurodyta `security_opt: [apparmor=unconfined]`. Jei sąranka nepavyksta dėl SELinux draudimų, žr. [Trikčių šalinimas](/lt/docs/troubleshooting).

## Susiję puslapiai

- [Rediacc taisyklės](/lt/docs/rules-of-rediacc)
- [Reikalavimai](/lt/docs/requirements)
- [Saugumo modelis](/lt/docs/security-model)
