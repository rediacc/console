---
title: "Veriga licenc in prenos pooblastil"
description: "Kako Rediacc poskrbi, da se vsak poseg v izdajanje licenc opazi, in kako deluje preneseno podpisovanje pri namestitvah na lastni infrastrukturi."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: sl
sourceHash: "b022967ff67ec012"
---

# Veriga licenc in prenos pooblastil

Vsaka licenca, ki jo izda strežnik uporabniških računov, se zapiše v evidenco, v katero se lahko samo dodaja, vsak vnos pa je kriptografsko povezan s prejšnjim. Poseganje, ponovna uporaba in deljenje licenc so tako zaznavni na samem stroju. Namestitve na lastni infrastrukturi to razširijo s potrdilom o prenosu pooblastil, ki lokalnemu strežniku omogoča podpisovanje licenc v mejah naročnine.

## Pred čim veriga ščiti

- **Preskočeni ali prerazporejeni vnosi.** Zaporedne številke znotraj naročnine samo naraščajo.
- **Spremenjena zgodovina.** Vsak vnos je vezan na vse vnose pred njim, zato sprememba pretekle licence razveljavi vse, ki sledijo.
- **Povrnitev strežnika v preteklost.** Agent Rediacc na vsakem strežniku si za vsak repozitorij zapomni najvišjo zaporedno številko, ki jo je videl, zato je strežnik, ki se vrne v preteklost, zavrnjen.

Stroj zavrne licenco, ki ne prestane katerega od teh preverjanj, in sporoči razlog. Ponovno preverjanje že nameščene licence je sprejeto, zato se repozitoriji vsakič normalno zaženejo.

## Kaj stroj preveri

| Preverjanje | Neuspeh pomeni |
|---|---|
| Podpis je veljaven | Licenca je ponarejena ali spremenjena |
| Zaporedna številka ni nižja od zadnje videne | Strežnik je verigo povrnil v preteklost |
| Ponovljena zaporedna številka nosi isto zgoščeno vrednost verige | Razcepljena veriga je številko uporabila znova |
| Zgoščena vrednost verige se ujema z vsebino licence | Vnos v verigi je bil spremenjen |

Zabeleženo stanje verige berejo ali premikajo naprej samo operacije, ki preverjajo na polni ravni. Zagon repozitorija ga nikoli ne premakne. Glejte [Kaj potrebuje posamezna operacija](/sl/docs/subscription-licensing-operations).

## Kako se licenca izda in podaljša

Delovna postaja zahteva licenco, ko je overjena, strežnik pa jo podpiše z naslednjo zaporedno številko. Podaljšanje teče s stroja, ki nima poverilnic uporabniškega računa: dokazilo o upravičenosti je sama nameščena licenca. Podaljšanje ohrani identiteto repozitorija in dobi nova okna veljavnosti. Podaljšanje ni nikoli zavrnjeno zaradi števila strojev, nova licenca pa je lahko. Glejte [Podaljšanje licenc na strojih](/sl/docs/subscription-licensing-renewal).

Podaljšanje je lahko zavrnjeno z eno od teh kod. Zavrnitev pusti nameščeno licenco nespremenjeno.

| Koda | Pomen |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Podpis ali zgoščena vrednost verige se ne ujema z zapisom na strežniku |
| `INVALID_LICENSE_PAYLOAD` | Licenca je napačno oblikovana |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Priloženo potrdilo o prenosu pooblastil ni prestalo preverjanja, je poteklo ali je bilo preklicano |
| `LICENSE_IDENTITY_MISMATCH` | Stroj ni licencirani stroj in 40-dnevno obdobje odloga je minilo |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Naročnina zahteva vašo pozornost |
| `MACHINE_REMOVED` | Stroj je bil odstranjen iz uporabniškega računa. Glejte [Zakaj je podaljšanje zavrnjeno](/sl/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Repozitorij pripada drugi naročnini |
| `LICENSE_RENEWAL_FAILED` | Katera koli druga napaka |

## Prenos pooblastil za lastno infrastrukturo

Strežnik na lastni infrastrukturi podpisuje licence z lastnim ključem, pooblaščen s potrdilom o prenosu pooblastil z nadrejenega strežnika uporabniških računov. Agent Rediacc preveri obe ravni: potrdilo glede na Rediacc, nato licenco glede na potrdilo. Stroj zavrne licenco, ki presega paket, velikost repozitorija ali skupno število izdaj v potrdilu ali se uporablja po izteku potrdila. Stroje in mesečne izdaje šteje sam strežnik na lastni infrastrukturi. Vsaka naročnina ima eno aktivno potrdilo, stranke pa ga upravljajo v portalu na **/account/delegation-certs**.

Veljavnost, privzete vrednosti paketov, omejitev na eno aktivno potrdilo in potek dela v portalu opisuje [Potrdila o prenosu pooblastil](/sl/docs/license-chain-delegation). Podaljšanje brez povezave, zaznavanje razcepov in revizije opisuje [Podaljšanje in revizija brez povezave](/sl/docs/license-chain-air-gapped).

## Povezane strani

- [Potrdila o prenosu pooblastil](/sl/docs/license-chain-delegation)
- [Podaljšanje in revizija brez povezave](/sl/docs/license-chain-air-gapped)
- [Namestitev na lastni infrastrukturi](/sl/docs/on-premise)
- [Naročnina in licenciranje](/sl/docs/subscription-licensing)
- [Kanali izdaj](/sl/docs/release-channels)
