---
title: Varnost shrambe konfiguracij
description: "Ali lahko Rediacc bere shranjena gesla in ključe? Kaj shramba konfiguracij ščiti, česa ne more zaščititi in kako odpraviti pogoste napake."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: sl
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Varnost shrambe konfiguracij

Rediacc ne more brati gesel, ključev ali drugih vrednosti iz shranjene konfiguracije, ker njegov strežnik nima ključa, ki bi katero odprl. Ukaz ali klepet, ki teče na gostovani ukazni storitvi, je drugačen primer: ta storitev dele, ki jih potrebuje, za omejen čas odpre v svojem delovnem pomnilniku ([kaj odpre in za koliko časa](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Shramba konfiguracij je zasnovana tako, da vdor v shranjene podatke strežnika ne razkrije konfiguracije. Strežnik, ki postreže spremenjeno spletno aplikacijo, je drugačen primer. Ta stran navaja, kaj je zaščiteno, česa ne more preprečiti nobena zasnova in kako odpraviti pogoste napake.

## Kaj je zaščiteno

Shranjene konfiguracije ostanejo zaupne tudi ob vdoru v strežnik: ta nima nobenega ključa organizacije, nobene skrivnosti za odklepanje in nobenega zasebnega ključa. Vsaka konfiguracija je vezana na svojo shrambo, ekipo in različico, zato je strežnik ne more neopazno zamenjati ali spremeniti.

Ekipe so privzeto ločene z **nadzorom dostopa na strežniku, ne s kriptografsko izolacijo**: en ključ organizacije šifrira konfiguracije vseh ekip, strežnik pa uveljavlja, katere ekipe sme član brati. Pri [izolaciji ekip](/sl/docs/config-storage#team-isolation) ima vsaka ekipa svoj ključ; prehod organizacije nanjo v tej različici ni na voljo.

## Česa ne more preprečiti nobena zasnova

Razvijalska orodja v uporabnikovem lastnem odklenjenem brskalniku, skript, ki teče na strani, medtem ko je odklenjena, zlonamerna spletna aplikacija z nezaupanja vrednega strežnika in razširitve brskalnika z dostopom do strani.

## Kaj strežnik lahko in česa ne more

| Strežnik lahko | Strežnik ne more |
|---|---|
| Vidi ID-je konfiguracij, ekipe, številke različic, časovne žige, velikosti blobov, število in vrste polj ter naslove IP odjemalcev | Videti imen strojev, repozitorijev ali shramb (so zakrita) ali katerekoli vrednosti konfiguracije |
| Videti število zapečatenih delov konfiguracije (vsak stroj, repozitorij in ponudnik UI je svoj del, prav tako nastavitve in ključi) in tako videti, da je bil del dodan ali odstranjen | Videti imena dela |
| Zavrne, zakasni ali izbriše konfiguracije in njihovo zgodovino | Podati vsebine ene konfiguracije kot druge ali je spremeniti, ne da bi naprava to zaznala |
| Poda staro različico napravi, ki ni nikoli videla novejše | Podati CLI različice, starejše od tiste, ki jo je že videl |
| Skrije različico pred vami ali obdrži kopijo različice, ki ste jo izbrisali | Prikazati ene različice kot druge |

## V brskalniku

- Ključ organizacije ostane znotraj enega delavca v ozadju brskalnika in ga ni mogoče izvoziti. Eno odklepanje velja za vse odprte zavihke.
- Skrivnosti so zakrite, razkrije pa se po ena vrednost naenkrat za 2 minuti.
- Konfiguracija se zaklene na zahtevo, ob odjavi ali po času nedejavnosti, ki ga izbere član (od 5 minut do 4 ur, privzeto 30 minut) in ga omejuje organizacija. Zaklep konča tudi seje ukazov in način Nevarno dovoli.

## Druga varovala

- **Za brisanje je potrebno poznavanje.** Če želite odstraniti potrjeno vrednost, morate dokazati, da ste vrednost poznali, zato agent z delnim dostopom ne more neopazno opustiti polj.
- **Menjavanje žetonov.** Konfiguracijski žetoni se zamenjajo ob vsaki zahtevi, vezani so na naslov IP prve uporabe in potečejo po 7 dneh neuporabe.
- **Zapečateno v mirovanju.** Lokalni predpomnilnik in datoteke z žetoni hranijo skrivnosti samo kot šifrirano besedilo pod ključem v zbirki ključev operacijskega sistema, zato jih kopirana konfiguracijska datoteka ali varnostna kopija ne razkrije, dokler je pečatenje vklopljeno (`rdc config seal off` in `REDIACC_SECRET_STORE=file` ga izklopita; glejte [Vpis in sinhronizacija shrambe konfiguracij](/sl/docs/config-storage-sync)).
- **Preklic.** Če odstranite člana, se njegovi ključi in žetoni takoj izbrišejo. Kar je že prenesel, ostane na njegovi napravi, naslednja menjava ključa pa prepreči, da bi njegov stari ključ odpiral poznejše različice.

## Odpravljanje težav

| Napaka | Vzrok | Rešitev |
|---|---|---|
| PRF not supported | Ključ za dostop ne more ustvariti skrivnosti PRF | Uporabite ga kot ključ za odobritve, odklepajte pa s ponudnikom PRF ali s telefonom prek kode QR |
| X25519 not supported | Brskalnik je prestar | Posodobite na Chrome 133+, Edge 133+, Firefox 130+ ali Safari 17+ |
| Already configured | Shramba za organizacijo že obstaja | Upravljajte jo na `/account/config-storage` |
| Token expired | 7 dni brez dejavnosti ali sprememba omrežja | Zaženite `rdc auth login` ali `rdc vault enable` |
| Config came back at an older version | Strežnik je vrnil starejšo kopijo, kot jo je naprava že videla | Poskusite znova in prijavite, če se ponavlja |
| Cannot remove last member | Shramba bi se trajno zaklenila | Najprej dodajte drugega člana |
| Approval refused | Ukaz se je po odobritvi spremenil ali pa je bila odobritev že porabljena | Znova zaženite ukaz in ga odobrite |

## Povezane strani

- [Shramba konfiguracij](/sl/docs/config-storage)
- [Varnostni model](/sl/docs/security-model)
- [Proxy in izvajalnik](/sl/docs/proxy-and-executor)
