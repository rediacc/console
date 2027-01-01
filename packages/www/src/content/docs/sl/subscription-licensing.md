---
title: "Naročnina in licenciranje"
description: "Kako se povezujejo paketi, stroji in licence repozitorijev ter kako preverite in osvežite licenciranje iz CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: sl
sourceHash: "bbce4734116655b2"
---

# Naročnina in licenciranje

Licenciranje določa, koliko strojev pokriva naročnina in ali je repozitorij mogoče ustvariti, mu spremeniti velikost ali ga varnostno kopirati. Sodelujejo trije deli. Strežnik uporabniških računov podpisuje licence in spremlja porabo. `rdc` na delovni postaji zahteva licence in jih prek SSH namešča na stroje. Agent Rediacc na vsakem stroju nameščeno licenco preveri lokalno, ne da bi klical strežnik uporabniških računov.

## Dve vrsti omejitev

- **Licence** pokrivajo stroje: vsaka licenca pokriva do 5 strojev hkrati. Nov stroj je prvih 7 dni brezplačen. Glejte [Stroji in gruče](/sl/docs/subscription-licensing-slots).
- **Licence repozitorijev** so podpisane datoteke, ki pooblaščajo en repozitorij na enem stroju. Vsebujejo omejitve paketa in datum poteka. Glejte [Kaj potrebuje posamezna operacija](/sl/docs/subscription-licensing-operations).

Omejitve paketov izhajajo iz ene tabele v skupnem paketu kode, preizkus pa zagotavlja, da se celice o licencah in ekipah na [strani s cenami](/sl/pricing) ujemajo z isto tabelo. Enterprise prodaja certificirani partner v državi stranke ali neposredno Rediacc.

| Paket | Licence | Stroji | Velikost repozitorija (GB) | Postavitve na mesec | Uporabniki | Repozitoriji | CPU na stroj |
|---|---|---|---|---|---|---|---|
| Brezplačna licenca | 1 | Poljubno število | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 do {{limit:PROFESSIONAL.floatingMax}} | 5 na licenco | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} na licenco | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 do {{limit:BUSINESS.floatingMax}} | 5 na licenco | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} na licenco | Brez omejitve | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | Od {{limit:ENTERPRISE.floatingMin}} naprej | 5 na licenco | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} na licenco | Brez omejitve | Brez omejitve | Brez omejitve |

Velikost repozitorija in število postavitev na mesec sta pri paketu Enterprise privzeti vrednosti, ki ju ponudba Enterprise lahko zviša. Cene so na [strani s cenami](/sl/pricing).

## Kako se licencira ukaz za repozitorij

1. Prijavite se z `rdc auth login`.
2. Zaženite ukaz za repozitorij, na primer `rdc repo create` ali `rdc repo up`.
3. Če potrebna licenca manjka ali je potekla, `rdc` od strežnika uporabniških računov zahteva novo.
4. `rdc` podpisano licenco zapiše na stroj, ta pa jo lokalno preveri, preden se operacija nadaljuje.

Prva licencirana operacija, ki ne najde licence, v interaktivnem terminalu začne postopek odobritve: CLI izpiše URL, poskusi odpreti brskalnik in po odobritvi enkrat poskusi znova. Neinteraktivna okolja na brskalnik nikoli ne čakajo. Namesto tega potrebujejo žeton z omejenim obsegom:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Deluje tudi nastavitev `REDIACC_TOKEN` in `REDIACC_ACCOUNT_SERVER` v okolju. Obseg žetona omejite na operacije, ki jih avtomatizacija potrebuje. Za delitev med delovno postajo in strežnikom glejte [CLI in agent na strežniku](/sl/docs/cli-and-server-agent).

<a id="license-check"></a>

## Kaj pošlje preverjanje licence

`rdc` od strežnika uporabniških računov zahteva licenco, ko se aplikacija ustvari, kopira, preseli ali obnovi. Stroj jo podaljša sam, približno vsakih 30 dni, pri kopiji pa približno vsake 4 dni. Licenca brez računa se podaljša vsakih 48 ur. Aplikacije, ki tečejo, tega stika nikoli ne potrebujejo.

| Poslano | Namen | Hramba |
|---|---|---|
| Koda stroja: zgoščena vrednost ID strojne opreme, ID sistema in naslovov omrežnih kartic | Vezava licence na stroj in štetje strojev | 13 mesecev po zadnji uporabi |
| Število CPU | Preverjanje velikosti stroja po paketu | 400 dni |
| ID aplikacije in njenega izvirnika, ali gre za izvirnik ali kopijo, in zahtevana velikost | Izdaja prave licence | V zgodovini licenc 13 mesecev po zadnji licenci aplikacije, če za aplikacijo ni zabeležene organizacije, pa toliko kot zgodovina. Drugo 400 dni |
| ID aplikacije, shranjen z organizacijo, ki ji pripada | Obnovitev lastnih podatkov stranke kadar koli in zaščita pred zlorabo | Dokler obstaja uporabniški račun, nato kontrolna vsota ID brez uporabniškega računa 24 mesecev. Pri brezplačni licenci ID nima končnega datuma: ena taka licenca na aplikacijo |
| ID shrambe | Vezava licence nanjo | 400 dni |
| Pri aplikacijah, ki niso en šifriran disk, na primer Kubernetes: vrsta, velikost, čas spremembe in pravice dostopa shrambe. Sicer ID šifriranega diska | Zaznava licence, uporabljene drugje | Se ne hrani |
| Prijavljeni uporabniški račun | Podatek, kdo je zahteval licenco | 400 dni |
| Ali gre za novo delo ali za obnovitev in katere aplikacije | Obnovitev nikoli ne čaka | Se ne hrani |
| Ali `rdc` teče za agenta UI | Stroj se zabeleži kot agentov | Toliko kot stroj |
| Pri podaljšanju trenutna licenca ali njeni datumi | Dokazilo o podaljšanju in preskok tega, kar še ni na vrsti | Se ne hrani |
| Različica `rdc` | Zavrnitev prestarih različic | Se ne hrani. Pri brezplačni licenci 3 leta skupaj s sprejemom |
| Samo pri brezplačni licenci sprejem Pogojev in izjava o zaprtih državah | Dokazilo | Sprejem 3 leta, izjava 5 let od konca leta, v katerem je bila dana |

Naslov IP se ne shrani z licenco. Pri brezplačni licenci se njegova zgoščena vrednost s ključem hrani 72 ur. Država naslova odloča, ali je tam mogoče dobiti novo licenco. To državo hranimo toliko časa kot izjavo. Glejte [Zaprte države](/sl/docs/installation#closed-countries).

Zahteva za licenco ne vsebuje imen strojev in aplikacij ali vsebine datotek. Ločeno od tega `rdc` zapisuje [dnevnik dejavnosti](/sl/docs/account-security-activity) organizacije: imeni stroja in aplikacije, ukaz, njegov rezultat in besedilo napake, shranjeno tri mesece. Z [lastnim strežnikom uporabniških računov](/sl/docs/on-premise) stroji komunicirajo samo s tem strežnikom.

## Kako se plačljivi paketi začnejo, podaljšujejo in končajo

Plačljivi paketi se začnejo takoj in se zaračunajo z računom. Rok plačila je 14 dni, uporabniški račun, katerega račun je približno 7 dni po tem še vedno neplačan, pa se vrne na paket, ki je bil že plačan, sicer na brezplačni paket. Prva licenca podjetja, ki v portalu uporabniškega računa naroči eno leto in nam še nikoli ni plačalo nobenega računa, se začne z zgodnejšim končnim datumom, ki ga navede stran naročila. S plačilom dobi celotno trajanje od prvega dne. Plačljivi paketi nimajo preizkusnega obdobja. Certificirani partner Rediacc lahko stranki, ki resno razmišlja o paketu Enterprise, izda preizkusno licenco: do 30 dni na največ 10 strojih, enkrat na stranko.

Mesečni paket se podaljšuje z računom. Račun za naslednji mesec pride 14 dni pred koncem plačanega meseca in zapade na njegov zadnji dan. Lastniki in skrbniki dobijo opomnike po e-pošti. Od roka plačila naprej jim tudi portal prikazuje, kaj je še odprto, bančne podatke in dan, ko bi se paket spremenil.

Tudi letni paket podjetja se podaljšuje z računom. E-poštno sporočilo 60 dni prej navede ceno naslednjega leta. Račun pride 30 dni pred koncem plačanega leta in zapade na njegov zadnji dan. Letni paket zasebne osebe se po enem letu konča: približno mesec prej pride e-poštno sporočilo in isti paket je od takrat mogoče znova naročiti brez izgube plačanih dni.

Ko se Pogoji uporabe spremenijo, plačljivi paket do konca plačanega obdobja teče po sprejeti različici. Naslednje obdobje se zaračuna, ko lastnik ali skrbnik sprejme novo različico.

Paket Free (registriran uporabniški račun brez plačila) je izhodišče vsakega novega uporabniškega računa in vedno ostane na voljo. Uporabniški račun se nanj vrne, ko se plačljiva naročnina konča zaradi odpovedi ali neplačanega računa. Delujoči repozitoriji po koncu naročnine delujejo naprej. Kaj se ustavi in kdaj, je opisano na strani [Kaj potrebuje posamezna operacija](/sl/docs/subscription-licensing-operations).

Kanala Edge in Stable imata isti uporabniški račun, pakete in omejitve. Glejte [Kanali izdaj](/sl/docs/release-channels).

## Naročila, cene in DDV

Stran za naročilo vpraša, kdo naroča: podjetje, javni organ ali druga organizacija ali zasebna oseba. Nad gumbom za naročilo prikaže paket, število licenc, obračunsko obdobje, ceno, DDV in kdaj se paket podaljša ali konča. Država za obračun določa valuto: evri v Evropski uniji, na Islandiji, v Lihtenštajnu, na Norveškem, v Švici, Združenem kraljestvu, Andori, Monaku, San Marinu in Vatikanu, ameriški dolarji povsod drugod. Kjer ima država več kot eno valuto, izbiro ponujata stran za naročilo in meni **Lokacija in jezik**. Cena je nato s cenika te valute, DDV pa po državi za obračun. Plačano obdobje ohrani svojo valuto. Računi se plačujejo z bančnim nakazilom.

| Kdo naroča | Prikazana cena | DDV na računu |
|---|---|---|
| Podjetje v drugi državi EU, potrjena identifikacijska številka za DDV | Brez DDV | Ni ga, podjetje ga obračuna samo (obrnjena davčna obveznost) |
| Podjetje zunaj EU | Brez DDV | Ni ga, razen če zakon države ali zvezne države tam zahteva davek; prikazan pred naročilom |
| Vsako drugo podjetje | Brez DDV | Prišteje se in je prikazan pred naročilom |
| Zasebna oseba v EU | Skupna cena z DDV | Vključen in prikazan na računu |
| Zasebna oseba zunaj EU | Skupna cena | Davek te države, kjer ga je treba plačati, prikazan na računu |

Zasebne stranke lahko naročijo Professional in Business, mesečno ali letno. Stran [Kje je Rediacc na voljo](/sl/availability) za vsako državo prikazuje, kaj lahko naročijo podjetja in zasebne stranke in zakaj nekaj še ni mogoče. Enterprise, ponudbe, krediti Rediacc AI, Maintenance Policies in plačljive storitve so samo za podjetja in druge organizacije. [Stran s cenami](/sl/pricing) pod **Zasebna oseba (z DDV)** prikazuje skupno ceno za vsako državo EU. Cene za podjetja na strani s cenami so brez DDV.

Dodatne licence ali prehod s paketa Professional na Business začnejo veljati takoj. Zaračuna se samo razlika za preostale dni plačanega obdobja, konec obdobja pa ostane isti. Če ta račun ostane neplačan, se razveljavi samo sprememba, plačljivi paket pa teče naprej. Prehod z mesečnega na letno obračunavanje začne novo obdobje, neporabljeni dnevi plačanega meseca pa se odštejejo od novega računa. Manj licenc je mogoče od naslednjega obdobja naprej, prek podpore.

## Odpoved in odstop

Plačljivi paket je mogoče kadar koli odpovedati. Teče do konca že plačanega obdobja, novih računov ne izstavimo več. Na voljo so trije načini:

1. Lastnik paket odpove na strani naročnine v portalu (**/account/subscription**). Do zadnjega dne je odpoved tam mogoče umakniti.
2. Stran [Tukaj odpovejte pogodbe](/sl/cancel-contract) deluje brez prijave. Povezava nanjo je na dnu vsake strani spletnega mesta.
3. E-poštno sporočilo na [contact@rediacc.com](mailto:contact@rediacc.com).

Portal in stran prejem takoj potrdita po e-pošti, z datumom in uro. Po izjavi na strani lastnik uporabniškega računa dobi tudi e-poštno sporočilo z gumbom, ki jo izvede. Brez gumba to naredi človek, izjava pa velja od trenutka, ko je prispela.

Zasebna oseba lahko od naročila tudi odstopi v 14 dneh, brez navedbe razloga, v portalu ali na strani [Odstop od pogodbe](/sl/withdraw-contract). Plačani denar se vrne z bančnim nakazilom v 14 dneh. Dnevi uporabe se zaračunajo samo, če je stranka ob naročilu zahtevala začetek pred koncem teh 14 dni. Uporabniški račun ima nato paket, ki ga je imel pred naročilom. Po odstopu se naslednji paket iste osebe začne, ko prispe njegovo plačilo.

## Preverjanje in osveževanje licenc

Prikaz stanja naročnine ali stanja enega stroja:

```bash
rdc plan status
rdc plan status -m <machine>
```

Osvežitev licence enega repozitorija na stroju:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Sklic `--repo` se mora razrešiti v lokalni konfiguraciji `rdc`. Repozitorij, najden na stroju, ki ga v konfiguraciji ni, se zabeleži kot napaka. Za podrobnosti o nameščenih licencah, vključno s stanjem podaljšanja, zaženite `rdc machine status <machine> --licenses`.

## Preizkusne licence

Zavihek Preizkusne licence v nastavitvah uporabniškega računa (**/account/eval-licenses**) navaja preizkusne licence, izdane organizaciji, običajno prek partnerja Rediacc, ki izvaja preizkusni projekt (proof of concept). Vsaka vrstica prikazuje izdajo, datum izdaje, potek s preostalimi dnevi in stanje. **Prenesi** shrani licenčno datoteko aktivne preizkusne licence in je po poteku onemogočen. Po poteku licenca takoj preneha delovati. E-poštna opozorila upoštevajo nastavitev za potek preizkusne licence na strani [Obvestila v portalu in po e-pošti](/sl/docs/portal-notifications).

## Priporočite in zaslužite

Ko je program odprt, poslovne stranke v portalu najdejo **/account/refer**. Tam sta osebna povezava in kratko besedilo za deljenje. Stran navaja nagrado, to je znesek, odštet od računa, ali več repozitorijev, nagrado pa lahko dobi tudi prijatelj. Pravila programa povedo, kdaj nagrada pride in ali obstaja omejitev. Nagrade ni za lastne uporabniške račune ali podjetje stranke in za prijatelja, ki ga je priporočil partner Rediacc. Novega prijatelja lahko najprej preveri človek.

Znesek, odštet od računa, deluje na dva načina. Za prijatelja je popust in zniža ceno pred DDV. Za stranko, ki je delila povezavo, je nagrada: DDV se obračuna od polne cene, nagrada pa se odšteje od zneska skupaj. Na računu je prikazana pod zneskom skupaj. Nagrada je znesek v ameriških dolarjih. Račun v evrih prikazuje enako vrednost v evrih po tečaju cenika v evrih. Če je račun manjši od nagrade, preostanek propade.

Stranka, ki je za Rediacc izvedela od partnerja, lahko na strani naročnine vnese partnersko kodo. Tam prikazano obdobje se šteje od prve registracije podjetja, ne posameznega uporabniškega računa. To ni koda za popust.

## Povezane strani

- [Stroji in gruče](/sl/docs/subscription-licensing-slots)
- [Kaj potrebuje posamezna operacija](/sl/docs/subscription-licensing-operations)
- [Podaljšanje licenc na strojih](/sl/docs/subscription-licensing-renewal)
- [Veriga licenc in prenos pooblastil](/sl/docs/license-chain)
- [Namestitev na lastni infrastrukturi](/sl/docs/on-premise)
