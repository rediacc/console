---
title: "Turvareeglid"
description: "Krüptimine, mandaadid, liivakast ja hostiturbepoliitikad Rediacci hoidlatele."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: et
sourceHash: "92afe2bc30b4bc06"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Turvareeglid

Hoidlad on puhkeolekus krüptitud ja üksteisest eraldatud. Mõned tagajärjed mõjutavad rakenduste ja operaatorite tööd ning need on siia kokku kogutud.

## Krüptimine ja mandaadid

- **Krüptimine on kohustuslik** tavahoidlatele ning igal hoidlal on oma võti.
- **Mandaadid asuvad CLI seadistuses**, vaikeseadistuse puhul `~/.config/rediacc/rediacc.json`. Seadistuse kaotamine tähendab ligipääsu kaotamist krüptitud andmekandjatele, seega tee sellest varukoopia.
- **Ära kunagi sissekanna mandaate.** Kasuta `env_file`, hoidlapõhiseid saladusi (vt [Hoidlad](/et/docs/repositories-secrets)) ja funktsioonis `up()` genereeritud saladusi.
- **Eraldatus.** Iga hoidla Dockeri deemon, võrk ja salvestus on eraldatud kõigist teistest masina hoidlatest.

## Liivakast

Tehisintellekti agendid töötavad vaikimisi ainult-hargnemise režiimis. Igal hoidlal on oma SSH-võti ja iga ühendus on liivakastis: teised hoidlad on loetamatud, kodukataloogi kirjutamised on hoidlapõhised ja piiri jõustab tuum.

`sudo` ebaõnnestub liivakastis teatega `no new privileges flag is set`. See on tahtlik: liivakast keelab õiguste tõstmise ja hoidla omanikul on hoidla sees juba kõik vajalikud õigused. Käivita privilegeeritud hostitöö väljaspool liivakasti või Rediaccfile'i funktsioonist `up()`, mis juurutatakse käsuga `rdc repo up`.

## Hostiturbepoliitikad

`rdc machine setup` ei paigalda kohandatud SELinuxi poliitikat ega AppArmori profiili. Konteinerid töötavad hosti vaikepoliitika all igas toetatud OS-is. Hostid, mis vajavad konteinerikihis rangemat piiramist, peavad selle seadistama enne juurutamist.

| OS | Vaikepoliitika |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor koos Dockeri standardse konteineriprofiiliga |
| Fedora 43, Oracle Linux 10 | SELinux jõustavas režiimis, standardne konteineri kontekst; lisapoliitikat pole |
| Debian 13 | AppArmor on saadaval, kuid kõigil domeenidel jõustamata; Dockeri profiil kehtib endiselt |

Ainus erand on konteiner sildiga `rediacc.checkpoint=true`, mis töötab ilma AppArmori piiramiseta (vt [Reaalajas migratsiooni reeglid](/et/docs/rules-of-rediacc-criu)). Kui seadistus ebaõnnestub SELinuxi keeldude tõttu, vaata [Tõrkeotsing](/et/docs/troubleshooting).

## Seotud

- [Rediacci reeglid](/et/docs/rules-of-rediacc)
- [Nõuded](/et/docs/requirements)
- [Turvamudel](/et/docs/security-model)
