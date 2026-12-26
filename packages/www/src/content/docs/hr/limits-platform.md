---
title: Podržani sustavi i ograničenja kontrolnih točaka
description: "Podržani operacijski sustavi i zahtjevi za jezgru."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: hr
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Podržani sustavi i ograničenja kontrolnih točaka

Na udaljenim strojevima mora raditi jedan od sustava u nastavku, testiranih u CI-ju, s jezgrom **6.1 ili novijom**. Postavljanje odbija starije jezgre uz jasnu pogrešku. Popis odgovara stranici [Zahtjevi](/hr/docs/requirements).

## Podržani operacijski sustavi

| OS | Najniža verzija | Zadana jezgra |
|---|---|---|
| Ubuntu | 24.04 LTS (preporučeno) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Jezgra 6.1 donosi poboljšanja pohrane važna za velika spremišta podataka, a potrebna je i za mrežnu izolaciju koja odvaja repozitorije. Rocky Linux 10 i RHEL 10 nisu podržani jer njihova standardna jezgra dolazi bez modula za pohranu koji je potreban sustavu Rediacc. Oracle Linux 10 radi jer ga njegova jezgra Unbreakable Enterprise Kernel sadrži.

Svih pet sustava pruža značajke jezgre potrebne sustavu Rediacc, uključujući cgroups v2. Landlock je obavezan: ako provjera sandboxa ne javi da je dostupan, Rediacc odbija ljuske s ključem repozitorija i prijenose. Na četiri sustava Landlock je zadano uključen. Na sustavu Oracle Linux 10 treba ga dodati na popis `lsm=` pri pokretanju sustava. Pogledajte [Zahtjevi](/hr/docs/requirements).

## Ograničenja kontrolnih točaka i obnove

Zastavica `--checkpoint` u ovoj se verziji ne prihvaća. Aplikacija se pokreće sa svojeg diska. Što to znači za aplikaciju, opisuje stranica [Pravila za migraciju uživo](/hr/docs/rules-of-rediacc-criu).

## Povezano

- [Zahtjevi](/hr/docs/requirements)
- [Ograničenja i kvote](/hr/docs/limits)
