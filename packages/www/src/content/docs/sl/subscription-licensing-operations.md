---
title: "Kaj potrebuje posamezna operacija"
description: "Katere operacije na repozitorijih potrebujejo veljavno licenco, kaj deluje po koncu naročnine in kako se odpravijo napake pri licenciranju."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: sl
sourceHash: "2aae94fb62c6febe"
---

# Kaj potrebuje posamezna operacija

Licenca repozitorija veže en repozitorij na en stroj in eno naročnino. Operacije se preverjajo na eni od štirih ravni, raven pa določa, kaj potekla licenca ali potekla naročnina ustavi.

| Raven | Operacije | Ali se preverja potek |
|---|---|---|
| Vzpostavitev | `repo create`, `repo fork`, `repo commit` | Da, najprej se izda licenca |
| Polna | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, načrtovane varnostne kopije | Da |
| Delovanje | `repo up`, `repo up --all`, `repo exec`, samodejni zagon ob ponovnem zagonu | Ne |
| Brez | `repo down`, `repo delete`, izpisi in ukazi samo za branje | Licenca ni potrebna |

Podpisi ter vezava na stroj in na repozitorij se uveljavljajo na vsaki ravni. Pri ravni Delovanje so omiljena samo časovna okna, zato potekla licenca repozitoriju nikoli ne more preprečiti delovanja ali zaustavitve.

Stroj nad omejitvijo paketa ne sprejme novega dela; kar teče, teče naprej. Glejte [Stroji in gruče](/sl/docs/subscription-licensing-slots).

## Po koncu naročnine

Delujoči repozitoriji delujejo naprej. Za vse drugo veljata dve pravili:

- **Operacije, ki potrebujejo strežnik uporabniških računov**, se ustavijo takoj, ker strežnik zavrne podpis: `create`, `fork` ter vsaka osvežitev ali podaljšanje.
- **Operacije, ki potrebujejo le veljavno nameščeno licenco**, delujejo, dokler ta dokončno ne poteče: `resize`, `expand` in prenos varnostnih kopij. Licenca repozitorija dokončno poteče 60 dni po datumu konca naročnine. Licenca forka velja največ 7 dni, zato se stroji z veliko forki zanašajo na [samodejno podaljšanje](/sl/docs/subscription-licensing-renewal).

Potekla naročnina torej takoj ustavi dodajanje strojev in repozitorijev, rast obstoječih repozitorijev pa po 60 dneh.

## Stroji brez povezave

Preverjanje poteka na stroju, zato za zagon ukazov povezava s strežnikom uporabniških računov ni potrebna. Preverjanja podpisov ni mogoče izklopiti. Poteklo licenco je treba zamenjati pred `resize` ali `expand`, z delovne postaje ali tako, da jo stroj podaljša sam.

## Selitev VM

ID stroja izhaja iz identifikatorjev strojne opreme in se spremeni, ko ponudnik preseli VM. Licenca se sprejema 40 dni od dneva izdaje, tudi če se ID stroja ne ujema več. Osvežitev v tem času jo veže na novi ID. Če ima organizacija paket brezplačno in še nikoli ni plačala, traja to obdobje 72 ur. V tem času repozitoriji delujejo naprej brez ročnega posega, po osvežitvi pa preseljeni stroj pri [številu strojev](/sl/docs/subscription-licensing-slots) šteje kot isti stroj. Preverite z `rdc machine status <machine> --system --licenses`.

## Obnovitev po napakah

| Rezultat | Obnašanje |
|---|---|
| `missing` | `rdc` po potrebi zahteva odobritev, osveži licence in enkrat poskusi znova. Običajno ob prvi uporabi v pravkar forkani shrambi podatkov |
| `expired` | `rdc` osveži licence in enkrat poskusi znova |
| `machine_mismatch` | Ne uspe; licenco znova izdajte s trenutnega stroja |
| `repository_mismatch` | Ne uspe; licence izrecno osvežite z `rdc plan refresh` |
| `identity_mismatch` | Ne uspe; repozitorij se ne ujema z nameščeno licenco, na primer pri datoteki, kopirani iz druge shrambe podatkov |
| `invalid_signature`, `sequence_regression` | Ne uspe, ker je ogrožena celovitost licence |
| `cert_expired` | Vsaka operacija ravni Vzpostavitev in Polna ne uspe, `repo up` in samodejni zagon pa delujeta naprej. Podaljšajte potrdilo o prenosu pooblastil |
| `cert_invalid` | Ne uspe; odpravite kršitev omejitve in nato znova izdajte potrdilo |

Neuspeli primeri ne porabijo klicev uporabniškega računa za osvežitev ali izdajo.

## Povezane strani

- [Naročnina in licenciranje](/sl/docs/subscription-licensing)
- [Veriga licenc in prenos pooblastil](/sl/docs/license-chain)
- [Repozitoriji](/sl/docs/repositories)
