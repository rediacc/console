---
title: Toetatud süsteemid ja kontrollpunkti piirangud
description: Toetatud operatsioonisüsteemid, tuumanõuded ning kontrollpunkti ja taastamise piirangud.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: et
sourceHash: "1124f8ffe8c1acd4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Toetatud süsteemid ja kontrollpunkti piirangud

Kaugmasinad peavad käitama üht allolevatest CI-s testitud süsteemidest ja tuuma **6.1 või uuemat**. Seadistus lükkab vanemad tuumad selge veaga tagasi. Loend vastab lehele [Nõuded](/et/docs/requirements).

## Toetatud operatsioonisüsteemid

| OS | Minimaalne versioon | Vaiketuum |
|---|---|---|
| Ubuntu | 24.04 LTS (soovitatav) | 6.8 |
| Debian | 13 (Trixie); 12 töötab samuti | 6.12 (Debian 12 puhul 6.1) |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Tuum 6.1 toob salvestuse parandused, mis on suurte andmehoidlate jaoks olulised, ja seda on vaja hoidlaid eraldava võrgueraldatuse jaoks. Rocky Linux 10 ja RHEL 10 ei ole toetatud, sest nende tavaline tuum tarnitakse ilma salvestusmoodulita, mida Rediacc vajab. Oracle Linux 10 töötab, sest selle Unbreakable Enterprise Kernel sisaldab seda.

Kõik viis süsteemi pakuvad tuuma funktsioone, mida Rediacc vajab, sealhulgas cgroups v2. Landlock on kohustuslik: Rediacc keeldub hoidlavõtmega kestadest ja ülekannetest, kui liivakasti kontroll ei teata selle saadavust. Neli süsteemi lubavad Landlocki vaikimisi. Oracle Linux 10 vajab selle lisamist alglaadimise `lsm=` loendisse. Vaata [Nõuded](/et/docs/requirements).

## Kontrollpunkti ja taastamise piirangud

CRIU-ga reaalajas migratsioonil on need piirangud:

- **Vabatahtlik.** Kontrollpunkti tehakse ainult konteineritest, millel on silt `rediacc.checkpoint=true`. Andmebaasid ja olekuta teenused käivituvad taastamisel puhtalt.
- **Tuum.** Linux 6.1 või uuem mõlemas masinas.
- **Hostivõrk.** Kohandatud võrguseadistusega konteinerite kontrollpunkti ei saa teha.
- **Mälu.** Kontrollpunkt on sama suur kui protsessi resident mälu. 4 GB vahemällu salvestav protsess annab 4 GB kontrollpunkti.
- **TCP-ühendused.** Aktiivseid ühendusi ei säilitata. Taastatud protsess näeb suletud sokette ja peab uuesti ühenduma.
- **Reaalajas hargnemine samas masinas.** `rdc repo fork <name> --tag <tag> --checkpoint` ja sellele järgnev `rdc repo up` töötab, kuni lähtehoidla töötab. Taastatud protsessid suunatakse lähtehoidla aadressidelt hargnemise enda aadressidele ning taastatud TCP-ühenduse esimene taaskasutus ikkagi ebaõnnestub.

## Seotud

- [Nõuded](/et/docs/requirements)
- [Piirangud ja kvoodid](/et/docs/limits)
