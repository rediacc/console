---
title: Palaikomos sistemos ir kontrolinių taškų ribos
description: "Palaikomos operacinės sistemos ir branduolio reikalavimai."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: lt
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Palaikomos sistemos ir kontrolinių taškų ribos

Nuotoliniuose įrenginiuose turi veikti viena iš toliau nurodytų CI tikrinamų sistemų su **6.1 ar naujesniu** branduoliu. Sąranka senesnius branduolius atmeta su aiškia klaida. Sąrašas atitinka puslapį [Reikalavimai](/lt/docs/requirements).

## Palaikomos operacinės sistemos

| OS | Žemiausia versija | Numatytasis branduolys |
|---|---|---|
| Ubuntu | 24.04 LTS (rekomenduojama) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

6.1 branduolys turi duomenų saugojimo patobulinimų, svarbių didelėms duomenų talpykloms, ir jo reikia tinklo izoliacijai, atskiriančiai saugyklas. Rocky Linux 10 ir RHEL 10 nepalaikomos, nes jų standartinis branduolys pateikiamas be Rediacc reikalingo duomenų saugojimo modulio. Oracle Linux 10 veikia, nes jos Unbreakable Enterprise Kernel šį modulį turi.

Visos penkios sistemos turi Rediacc reikalingas branduolio funkcijas, įskaitant cgroups v2. Landlock būtinas: jei smėliadėžės patikra nepraneša, kad jis prieinamas, Rediacc atsisako atverti komandų apvalkalus su saugyklos raktu ir vykdyti perdavimus. Keturios sistemos Landlock įjungia pagal numatytuosius nustatymus. Oracle Linux 10 jį reikia įtraukti į įkrovos `lsm=` sąrašą. Žr. [Reikalavimai](/lt/docs/requirements).

## Kontrolinių taškų ir atkūrimo iš jų ribos

Parinktis `--checkpoint` šioje versijoje nepriimama. Programa paleidžiama iš savo disko. Ką tai reiškia programai, aprašyta puslapyje [Perkėlimo veikiant taisyklės](/lt/docs/rules-of-rediacc-criu).

## Susiję puslapiai

- [Reikalavimai](/lt/docs/requirements)
- [Ribos ir kvotos](/lt/docs/limits)
