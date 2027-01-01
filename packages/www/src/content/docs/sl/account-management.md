---
title: Upravljanje uporabniškega računa
description: Organizacije, člani, vloge in ekipe v Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: sl
sourceHash: "150de50f3b9d6cab"
---

# Upravljanje uporabniškega računa

Ob registraciji uporabniškega računa se samodejno ustvari organizacija. Organizacija je vrhnji okvir za stroje, repozitorije, naročnine in ljudi, ki so povabljeni k delu z njimi. Vsak uporabniški račun ima natanko eno organizacijo, ki ji pripadajo vse ekipe in vsi viri. Pakete, obračun in licenciranje opisuje stran [Naročnina in licenciranje](/sl/docs/subscription-licensing).

![Potek registracije](/img/account-registration-flow.svg)

## Organizacije

Vsaka organizacija ima enolično ime, ki je privzeto enako e-poštnemu naslovu lastnika, naročnino in privzeto ekipo, ki se ji vsak član pridruži samodejno. Novi uporabniški računi začnejo z brezplačnim paketom. Podatkovna regija, izbrana ob registraciji, je trajna, v portalu pa jo prikazuje oznaka regije. Glejte [Podatkovne regije](/sl/docs/data-regions).

## Omejitve paketov

Vsak paket določa število licenc, ki jih vsebuje naročnina, in omejitve, ki iz tega izhajajo. Ena licenca pokriva do 5 strojev. Kako se šteje stroj, je opisano na strani [Stroji in gruče](/sl/docs/subscription-licensing-slots).

| Paket | Licence | Stroji | Velikost repozitorija (GB) | Postavitve na mesec | Uporabniki | Repozitoriji | CPU na stroj |
|---|---|---|---|---|---|---|---|
| Brezplačna licenca | 1 | Poljubno število | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 do {{limit:PROFESSIONAL.floatingMax}} | 5 na licenco | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} na licenco | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 do {{limit:BUSINESS.floatingMax}} | 5 na licenco | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} na licenco | Brez omejitve | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | Od {{limit:ENTERPRISE.floatingMin}} naprej | 5 na licenco | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} na licenco | Brez omejitve | Brez omejitve | Brez omejitve |

Velikost repozitorija in število postavitev na mesec sta pri paketu Enterprise privzeti vrednosti, ki ju ponudba Enterprise lahko zviša. Cene so na [strani s cenami](/sl/pricing).

## Člani in vloge

![Hierarhija vlog](/img/account-role-hierarchy.svg)

| Vloga | Pravice |
|---|---|
| Lastnik | Popoln nadzor: obračun, prenos lastništva, vsi člani in ekipe |
| Skrbnik | Vabljenje in odstranjevanje članov, upravljanje ekip, preklic žetonov API |
| Član | Ogled podatkov organizacije, ustvarjanje žetonov API, uporaba dodeljenih ekip |

Obračun upravlja samo lastnik: sklenitev paketa, spreminjanje podatkov za račun, nadgradnja ali odpoved. Odpovedan paket teče do konca že plačanega obdobja, nato uporabniški račun preide na brezplačni paket. Glejte [Odpoved in odstop](/sl/docs/subscription-licensing#cancelling-and-withdrawing).

### Povabite člana

1. V portalu odprite **Organizacija > Člani**.
2. V razdelku **Povabi člana** vnesite službeni e-poštni naslov.
3. Izberite **Pošlji povabilo**. Povabilo ostane v čakanju, dokler ni sprejeto.

Povabila v čakanju se štejejo v omejitev števila uporabnikov v paketu. Če odstranite člana, se njegovi žetoni API in žetoni za shrambo konfiguracij takoj prekličejo.

## Ekipe

Ekipe razmejujejo vire znotraj organizacije. Vsaka organizacija začne s privzeto ekipo.

![Zgradba ekip](/img/account-team-structure.svg)

| Vloga v ekipi | Pravice |
|---|---|
| Skrbnik ekipe | Dodajanje in odstranjevanje članov ekipe |
| Član | Uporaba virov ekipe |

Lastniki in skrbniki organizacije dostopajo do vsake ekipe, ne da bi bili njeni člani.

## Povezane strani

- [Varnost uporabniškega računa in API](/sl/docs/account-security)
- [Naročnina in licenciranje](/sl/docs/subscription-licensing)
- [Potrdila o prenosu pooblastil](/sl/docs/license-chain-delegation)
- [Obvestila v portalu in po e-pošti](/sl/docs/portal-notifications)
