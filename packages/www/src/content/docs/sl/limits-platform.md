---
title: Podprti sistemi in omejitve kontrolnih točk
description: Podprti operacijski sistemi, zahteve glede jedra ter omejitve kontrolnih točk in obnovitve.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: sl
sourceHash: "1915c8ae616f4a08"
---

# Podprti sistemi in omejitve kontrolnih točk

Na oddaljenih strojih mora teči eden od spodnjih sistemov, preizkušenih v CI, in jedro **6.1 ali novejše**. Priprava starejša jedra zavrne z jasno napako. Seznam se ujema s stranjo [Zahteve](/sl/docs/requirements).

## Podprti operacijski sistemi

| OS | Najnižja različica | Privzeto jedro |
|---|---|---|
| Ubuntu | 24.04 LTS (priporočeno) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Jedro 6.1 prinaša izboljšave shrambe, pomembne pri velikih shrambah podatkov, potrebno pa je tudi za omrežno izolacijo, ki ločuje repozitorije. Rocky Linux 10 in RHEL 10 nista podprta, ker njuno privzeto jedro nima modula za shrambo, ki ga Rediacc potrebuje. Oracle Linux 10 deluje, ker ga vsebuje njegovo jedro Unbreakable Enterprise Kernel.

Vseh pet sistemov zagotavlja funkcije jedra, ki jih Rediacc potrebuje, vključno s cgroups v2. Landlock je obvezen: Rediacc zavrne lupine in prenose s ključem repozitorija, kadar preverjanje peskovnika ne sporoči, da je na voljo. Štirje sistemi imajo Landlock privzeto vklopljen. Pri Oracle Linux 10 ga je treba dodati na zagonski seznam `lsm=`. Glejte [Zahteve](/sl/docs/requirements).

## Omejitve kontrolnih točk in obnovitve

Selitev v živo s CRIU ima te omejitve:

- **Po izbiri.** Kontrolna točka se naredi samo za vsebnike z oznako `rediacc.checkpoint=true`. Podatkovne zbirke in storitve brez stanja se ob obnovitvi zaženejo na novo.
- **Jedro.** Linux 6.1 ali novejši na obeh strojih.
- **Gostiteljsko omrežje.** Za vsebnike s prilagojenimi omrežnimi nastavitvami kontrolne točke ni mogoče narediti.
- **Pomnilnik.** Kontrolna točka je velika toliko kot rezidenčni pomnilnik procesa. Proces, ki predpomni 4 GB, ustvari kontrolno točko s 4 GB.
- **Povezave TCP.** Dejavne povezave se ne ohranijo. Obnovljeni proces vidi zaprte vtičnice in se mora znova povezati.
- **Fork v živo na istem stroju.** `rdc repo fork <name> --tag <tag> --checkpoint`, ki mu sledi `rdc repo up`, deluje, medtem ko izvirnik teče. Obnovljeni procesi so preusmerjeni z naslovov izvirnika na lastne naslove forka, prva ponovna uporaba obnovljene povezave TCP pa še vedno ne uspe.

## Povezane strani

- [Zahteve](/sl/docs/requirements)
- [Omejitve in kvote](/sl/docs/limits)
