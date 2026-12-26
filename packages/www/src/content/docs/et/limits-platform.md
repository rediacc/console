---
title: Toetatud süsteemid ja kontrollpunkti piirangud
description: "Toetatud operatsioonisüsteemid ja tuumanõuded."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: et
sourceHash: "3d91bf5fb2f17272"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Toetatud süsteemid ja kontrollpunkti piirangud

Kaugmasinad peavad käitama üht allolevatest CI-s testitud süsteemidest ja tuuma **6.1 või uuemat**. Seadistus lükkab vanemad tuumad selge veaga tagasi. Loend vastab lehele [Nõuded](/et/docs/requirements).

## Toetatud operatsioonisüsteemid

| OS | Minimaalne versioon | Vaiketuum |
|---|---|---|
| Ubuntu | 24.04 LTS (soovitatav) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Tuum 6.1 toob salvestuse parandused, mis on suurte andmehoidlate jaoks olulised, ja seda on vaja hoidlaid eraldava võrgueraldatuse jaoks. Rocky Linux 10 ja RHEL 10 ei ole toetatud, sest nende tavaline tuum tarnitakse ilma salvestusmoodulita, mida Rediacc vajab. Oracle Linux 10 töötab, sest selle Unbreakable Enterprise Kernel sisaldab seda.

Kõik viis süsteemi pakuvad tuuma funktsioone, mida Rediacc vajab, sealhulgas cgroups v2. Landlock on kohustuslik: Rediacc keeldub hoidlavõtmega kestadest ja ülekannetest, kui liivakasti kontroll ei teata selle saadavust. Neli süsteemi lubavad Landlocki vaikimisi. Oracle Linux 10 vajab selle lisamist alglaadimise `lsm=` loendisse. Vaata [Nõuded](/et/docs/requirements).

## Kontrollpunkti ja taastamise piirangud

Selles versioonis valikut `--checkpoint` vastu ei võeta. Rakendus käivitub oma kettalt. Seda, mida see valik seni vajas, kirjeldab leht [Reaalajas migratsiooni reeglid](/et/docs/rules-of-rediacc-criu).

## Seotud

- [Nõuded](/et/docs/requirements)
- [Piirangud ja kvoodid](/et/docs/limits)
