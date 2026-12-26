---
title: Podprti sistemi in omejitve kontrolnih točk
description: "Podprti operacijski sistemi in zahteve glede jedra."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: sl
sourceHash: "3d91bf5fb2f17272"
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

Možnost `--checkpoint` v tej različici ni sprejeta. Aplikacija se zažene s svojega diska. Kaj je možnost doslej potrebovala, je opisano na strani [Pravila za selitev v živo](/sl/docs/rules-of-rediacc-criu).

## Povezane strani

- [Zahteve](/sl/docs/requirements)
- [Omejitve in kvote](/sl/docs/limits)
