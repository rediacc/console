---
title: Palaikomos sistemos ir kontrolinių taškų ribos
description: Palaikomos operacinės sistemos, branduolio reikalavimai ir kontrolinių taškų bei atkūrimo iš jų apribojimai.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: lt
sourceHash: "1915c8ae616f4a08"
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

Perkėlimui veikiant su CRIU taikomi šie apribojimai:

- **Reikia įjungti.** Kontroliniai taškai daromi tik konteineriams su žyma `rediacc.checkpoint=true`. Duomenų bazės ir būsenos nesaugančios paslaugos atkūrus paleidžiamos iš naujo.
- **Branduolys.** Linux 6.1 ar naujesnis abiejuose įrenginiuose.
- **Pagrindinio kompiuterio tinklas.** Konteinerių su pasirinktinėmis tinklo konfigūracijomis kontrolinio taško padaryti negalima.
- **Atmintis.** Kontrolinis taškas yra tokio dydžio, kiek proceso rezidentinės atminties. Procesas, podėlyje laikantis 4 GB, sukuria 4 GB kontrolinį tašką.
- **TCP ryšiai.** Aktyvūs ryšiai neišsaugomi. Atkurtas procesas mato uždarytus lizdus (sockets) ir turi prisijungti iš naujo.
- **Veikiančios saugyklos atšaka tame pačiame įrenginyje.** `rdc repo fork <name> --tag <tag> --checkpoint`, o po jos `rdc repo up`, veikia ir pirminės saugyklos nesustabdžius. Atkurti procesai nukreipiami iš pirminės saugyklos adresų į pačios atšakos adresus, o pirmas pakartotinis atkurto TCP ryšio panaudojimas vis tiek nepavyksta.

## Susiję puslapiai

- [Reikalavimai](/lt/docs/requirements)
- [Ribos ir kvotos](/lt/docs/limits)
