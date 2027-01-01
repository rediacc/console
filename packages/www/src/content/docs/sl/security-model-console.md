---
title: "Varnostni model: konzola, stroji in brskalnik"
description: "Kako ukazna storitev, prepustnice za stroje in brskalnik varujejo skrivnosti in česa ne more preprečiti nobena zasnova."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: sl
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Varnostni model: konzola, stroji in brskalnik

Ta stran opisuje, kaj varuje ukaz, zagnan iz spletne konzole, kako ljudje dostopajo do strojev in kaj varuje brskalnik. Širši model je na strani [Varnostni model](/sl/docs/security-model).

## Ukazna storitev

Ukazna storitev izvaja ukaze za [spletno konzolo](/sl/docs/web-console) ([Proxy in izvajalnik](/sl/docs/proxy-and-executor)).

- Brskalnik preveri podpisani ključ storitve, pripet v spletni aplikaciji in CLI, preden zanjo karkoli zapečati.
- Kar brskalnik zapečati, je vezano na sejo, organizacijo in cilj.
- Seje se končajo po 30 minutah nedejavnosti in najpozneje po 8 urah.
- Vsak ukaz in njegov izpis potujeta zapečatena med brskalnikom in ukazno storitvijo, zato strežnik uporabniških računov med njima prenaša samo šifrirano vsebino.
- [Naslednji razdelek](#what-the-hosted-command-service-opens-and-for-how-long) pove, kaj gostovana ukazna storitev odpre.
- Stroj brez zabeležene identitete gostitelja je zavrnjen, dokler je skrbnik enkrat ne zabeleži: ključ prebere, nato ga potrdi.

## Kaj gostovana ukazna storitev odpre in za koliko časa

Konfiguracija je shranjena šifrirana, v ločenih delih. Brskalnik ali `rdc` da gostovani ukazni storitvi ključe delov, ki jih posamezno delo odpre, zapečatene za to storitev. Storitev te dele odpre v svojem delovnem pomnilniku. Dokler so odprti, so znotraj storitve berljivi. Gostovana ukazna storitev nikoli ne prejme ključa organizacije.

| Delo | Kaj storitev odpre | Do kdaj |
|---|---|---|
| Ukaz na stroju ali repozitoriju | Ta stroj ali repozitorij in to, od česar je odvisen, s poverilnicami in skrivnostmi repozitorijev med njimi. Vedno tudi osnovni deli: vnos uporabniškega računa, privzete nastavitve, ključ SSH konfiguracije, nastavitve infrastrukture in del s stanjem (ID-ji omrežij, lahko pa hrani tudi podatke potrdil) in seznam kopij, ki jih je rdc pustil na strojih | Dokler se ne konča ukaz in tudi vsako opravilo, katerega potek spremlja |
| Ukaz, ki ne navaja stroja ali repozitorija, na primer `repo list` po vseh strojih | Vsi stroji, vsi repozitoriji s svojimi skrivnostmi, shrambe podatkov, gruče, načrti varnostnega kopiranja, žetoni ponudnikov oblaka in osnovni deli. Ne pa žeton DNS Cloudflare in ne ključi ponudnikov UI | Do istega trenutka |
| Ukaz na sami konfiguraciji, na primer `config show` ali `config set` | Celotna konfiguracija, vključno s ključi vseh ponudnikov UI. Nekaj teh ukazov odpre manj. `backup store key set` in `backup store key remove` odpreta samo ključ shrambe, ki jo navedeta | Do istega trenutka |
| Klepet z UI | Celotna konfiguracija, s katero dela klepet: ključi SSH, poverilnice in skrivnosti vseh repozitorijev, žetoni ponudnikov oblaka in žeton DNS Cloudflare. Zapis o izbrisanih repozitorijih ostane v brskalniku. Tam ostanejo tudi ključi, s katerimi je mogoče brisati v strankinih lastnih shrambah varnostnih kopij. Od ključev ponudnikov UI samo tisti, ki je v uporabi, pri modelu, ki ga zagotovi Rediacc, pa nobenega | Dokler se ne končajo odgovor ter vsa opravila in naloge v ozadju, ki jih je sprožil |
| Preizkus, seznam modelov in govorni vnos ponudnika UI | Samo ta ponudnik: njegov ključ, naslov in nastavitve | Dokler se odgovor ne konča |
| Načrtovan zagon, okno brez nadzora ali ključ stroja | Odobreni stroji in repozitoriji ter osnovni deli. Brez žetonov ponudnikov oblaka in brez ključev ponudnikov UI | Dokler se zagon ne konča. Tekoča naloga se lahko po oknu nadaljuje, če se tako odloči oseba, ki je okno odprla, vendar nikoli potem, ko je odobritev potekla |
| UI, povezana prek oddaljenega MCP | Stroji in repozitoriji dovoljenja s svojimi skrivnostmi (vsi, če dovoljenje ne določa omejitve) in osnovni deli. Brez žetonov ponudnikov oblaka in brez ključev ponudnikov UI | Dokler se dovoljenje ne konča, ga ne nadomesti novejša različica ali storitev ne preide v spanje. Deli ostanejo odprti med klici |
| Ukazna storitev z lastnim gostovanjem ali `rdc` brez `--proxy` | Gostovana ukazna storitev se ne uporablja in ne odpre ničesar. Rediacc ne prejme nobenih berljivih ključev ali skrivnosti konfiguracije | Se ne uporablja |

- Nekateri ukazi odprejo več kot stroj, shrambo podatkov ali gručo, ki jo navajajo, ker to primerjajo s preostalo konfiguracijo:
  - Vsi repozitoriji s svojimi skrivnostmi: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Izbrisani repozitoriji, ki se še hranijo: `machine prune`, `repo deleted list`, `repo delete --purge-backups` in `repo undelete`, ki enega od njih povrne
  - Vsi stroji: `cluster create`, `cluster scale`, `cluster destroy`
  - Vse shrambe podatkov: `datastore delete`, `config reconcile`, `cluster destroy`
  - Žeton DNS Cloudflare: `cluster create`, `cluster destroy`, `machine infra push`
- Storitev prejme tudi ključe, ki odprejo pravilnik konfiguracije in pravilnik organizacije, ter ključ, ki preveri, kateri korak je bil odobren. Nobeden od njih ne odpre drugega dela konfiguracije.
- Storitev nima nobenega ključa, s katerim bi lahko shranila konfiguracijo. Vsako spremembo vrne, brskalnik ali `rdc` pa jo preveri in shrani. Sprememba prek oddaljenega MCP zapečatena počaka, dokler je človek v brskalniku ne odobri.
- Repozitorij, ustvarjen prek gostovane ukazne storitve, tam dobi svoj ključ; storitev ga vrne zapečatenega in ne hrani kopije.
- Klepet z UI, ki čaka na odobritev, ne drži ničesar, razen če opravilo, ki ga je sprožil, še teče. Naloga v ozadju, ki čaka, drži konfiguracijo, dokler se ne konča.
- Klepet ekipe ne odpre skupne konfiguracije organizacije, razen enega ponudnika UI, ki ga klepet iz nje uporablja.
- Po času iz tabele odprtih delov nič več ne uporablja. Pomnilnik se v tistem trenutku ne prepiše.
- Nekateri ukazi med povezovanjem zapišejo en ključ SSH v začasno datoteko in jo nato izbrišejo.
- Noben vsebnik ne služi dvema organizacijama.
- Odobritev načrtovanega zagona leži zapečatena na strežniku uporabniških računov, dokler ne poteče.
- Z `--proxy` `rdc` deluje prek ukazne storitve, na katero je usmerjen, gostovane ali z lastnim gostovanjem.

Ta razdelek govori o konfiguraciji. [Politika zasebnosti](/sl/privacy-policy) pove, katere klepete, rezultate ukazov in poročila o dejavnosti Rediacc obdeluje.

## Dostop do strojev

Ljudje dostopajo do strojev s kratkotrajnimi prepustnicami za stroje: potrdili SSH, veljavnimi približno 8 ur, izdanimi z overiteljskim ključem, ki ga imajo skrbniki. Odstranjeni član izgubi dostop do stroja, ko prepustnica poteče, ali takoj, če skrbnik uporabi nujni odklop.

## V brskalniku

- Ključ organizacije ostane znotraj enega delavca v ozadju brskalnika in ga ni mogoče izvoziti.
- Strani skrivnosti prikazujejo zakrite in razkrijejo eno vrednost naenkrat, za 2 minuti.
- Stroga politika varnosti vsebine dovoljuje skripte samo z lastnega izvora spletne aplikacije.

## Česa ne more preprečiti nobena zasnova

- Razvijalskih orodij v lastnem odklenjenem brskalniku osebe.
- Skript, ki teče na strani, medtem ko je odklenjena.
- Zlonamerne spletne aplikacije, ki jo ponuja strežnik, ki ni vreden zaupanja.
- Razširitev brskalnika z dostopom do strani.

## Povezane strani

- [Varnostni model](/sl/docs/security-model)
- [Spletna konzola](/sl/docs/web-console)
- [Proxy in izvajalnik](/sl/docs/proxy-and-executor)
