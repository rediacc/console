---
title: "Podaljšanje licenc na strojih"
description: "Kako stroji sami podaljšujejo licence za varnostne kopije brez nadzora in kako ugotoviti, zakaj je varnostna kopija blokirana."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: sl
sourceHash: "eae778938efb6be3"
---

# Podaljšanje licenc na strojih

Načrtovane varnostne kopije tečejo brez nadzora in potrebujejo licenco, ki ni potekla. Licenca forka velja največ 7 dni, stroji pa nimajo poverilnic uporabniškega računa. To vrzel zapolni samodejno podaljšanje: stroj licenco podaljša na podlagi že nameščene, brez žetona in brez prijave.

## Kako deluje podaljšanje

Vsaka licenca zabeleži naslov strežnika uporabniških računov, ki jo je podpisal. Stroj nameščeno licenco predloži temu strežniku, ta preveri svoj podpis in vrne svežo licenco z novo veljavnostjo. Stroj jo namesti in znova preveri. Stroj, ki streže dvema strežnikoma uporabniških računov, podaljša pri vsakem. Podaljšanje po selitvi VM licenco tudi znova veže na stroj.

Vsaka načrtovana varnostna kopija najprej poskusi s podaljšanjem. Uspeh tega poskusa ni pogoj, zato zavrnitev, težava z omrežjem ali starejši agent Rediacc nikoli ne preprečijo same varnostne kopije. Licence lahko ročno osvežite tudi z delovne postaje:

```bash
rdc plan refresh -m <machine>
```

Če ste prijavljeni, ukaz licence stroja znova pridobi iz uporabniškega računa. Brez prijave stroj sam podaljša svoje licence, ki so na vrsti, tako kot pred varnostno kopijo.

En repozitorij s poteklo licenco ne blokira drugih na istem stroju.

## Zakaj je podaljšanje zavrnjeno

| Vzrok | Rešitev |
|---|---|
| Naročnina je potekla, je začasno ustavljena ali je obdobje odloga mimo | Uredite plačilo. Podaljševanje se nadaljuje, ko je naročnina aktivna |
| Potrdilo o prenosu pooblastil je poteklo ali preklicano | Podaljšajte potrdilo na strežniku na lastni infrastrukturi |
| Stroj se ne ujema več in 40-dnevno obdobje odloga je mimo | Licenco znova izdajte s trenutnega stroja |

Podaljšanje ni nikoli zavrnjeno zaradi števila strojev in tudi ne zato, ker je bil stroj odstranjen.

Zavrnjeno podaljšanje nameščene licence ne spremeni, stroj pa jo uporablja naprej, dokler dokončno ne poteče.

## Zakaj je varnostna kopija blokirana

Kadar licenciranje zavrne varnostno kopijo, stroj to zabeleži. Preverite z:

```bash
rdc machine status <machine> --licenses
```

Stolpec `backups` pokaže `BLOCKED` z razlogom, isto besedilo pa se izpiše pod tabelo kot napaka. Stolpec `renewed` pokaže izid zadnjega podaljšanja brez nadzora, vključno s kodo zavrnitve strežnika, ki loči težavo z obračunom od težave s potrdilom. Uspešno podaljšanje ali varnostna kopija, ki prestane preverjanje, oznako izbriše. Ničesar ni treba potrjevati.

## Povezane strani

- [Kaj potrebuje posamezna operacija](/sl/docs/subscription-licensing-operations)
- [Stroji in gruče](/sl/docs/subscription-licensing-slots)
- [Veriga licenc in prenos pooblastil](/sl/docs/license-chain)
