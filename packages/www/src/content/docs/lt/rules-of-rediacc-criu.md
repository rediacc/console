---
title: "Perkėlimo veikiant taisyklės"
description: "Konteinerių atmintis šioje versijoje neišsaugoma: ką daro --checkpoint ir ką tai reiškia programai."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: lt
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Perkėlimo veikiant taisyklės

> Veikiančių konteinerių atmintis šioje versijoje nei išsaugoma, nei atkuriama. Kiekviena programa paleidžiama iš savo disko.

| Komanda | Poveikis |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Šioje versijoje atmetama. Programa paleidžiama iš savo disko. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Šioje versijoje atmetama. Programa paleidžiama iš savo disko. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Šioje versijoje atmetama. Programa paleidžiama iš savo disko. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Šioje versijoje atmetama. Programa paleidžiama iš savo disko. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Šioje versijoje atmetama. Programa paleidžiama iš savo disko. |
| `rdc repo up <repo> --skip-checkpoint` | Šioje versijoje neturi poveikio: programa visada paleidžiama iš savo disko. |
| `renet hub start --checkpoint` ir žyma `rediacc.hub.checkpoint` | Šioje versijoje neturi poveikio: neveiklus konteineris pašalinamas, o jo darbo aplinka išlieka. |
| Žyma `rediacc.checkpoint=true` | Šioje versijoje neturi poveikio: ji nieko neišsaugo ir nesuteikia konteineriui jokių papildomų teisių. Apie tai pranešama paleidžiant programą. |

## Ką tai reiškia programai

- **Sustabdžius atmintis dingsta.** Ką konteineris laiko tik atmintyje, to nebelieka po sustabdymo, perkėlimo ar paleidimo kitame įrenginyje, ir atšaka to negauna. Ką būtina išsaugoti, laikykite tome.
- **Ryšiai taip pat nutrūksta.** Kiekvienas nuolatinis ryšys (duomenų bazių telkiniai, websocket ryšiai, eilės) turi pats prisijungti iš naujo. Naudokite bibliotekas, kurios tai daro.
- **Veikiančios programos kopijoje** yra tai, kas tuo metu yra diske, kaip staiga dingus elektrai. Jei reikia kopijos, kurioje būtų viskas, pirmiausia sustabdykite programą.
- **Teisės.** Paslauga, kuriai pačiai reikia galimybės, pavyzdžiui, `NET_ADMIN`, nurodo ją savo compose faile per `cap_add`. Kurios galimybės priimamos, nurodyta skyriuje [Galimybių žymos](/lt/docs/services-privileges#capability-labels).
- **Paleidimo iš naujo politikos** valdomos automatiškai. Jų nekeiskite.
- **Adresai.** Prie kitų paslaugų junkitės pagal paslaugos pavadinimą, o ne pagal Docker DNS vardus.

## Ankstesnės versijos išsaugota atmintis

Programa vis dar gali turėti ankstesnės versijos išsaugotą atmintį. Kitas paleidimas jos nenaudoja: ją atideda į šalį tome, o programa paleidžiama iš savo disko. Paleidžiant nurodoma komanda, kuri ją ištrina.

## Susiję puslapiai

- [Rediacc taisyklės](/lt/docs/rules-of-rediacc)
- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Saugyklos](/lt/docs/repositories)
- [Perkėlimo veikiant pamoka](/lt/docs/tutorial-live-migration)
