---
title: "Stranke, posli in ponudbe partnerjev"
description: "Kako partnerji upravljajo stranke in preizkusne licence, registrirajo posle in pripravljajo ponudbe za stranke."
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: sl
sourceHash: "8923f161751aa8d1"
---

# Stranke, posli in ponudbe partnerjev

Te strani v razdelku **/account/partner** pokrivajo komercialno delo partnerja: stranke, preizkusne licence, registrirane posle in ponudbe.

## Stranke

Stran na **/account/partner/customers** navaja organizacije, ki jih partner upravlja, in omogoča iskanje po podjetju ali kontaktni osebi. Vpisani naslov ne ustvari uporabniškega računa in ne pošlje e-pošte. Stranka se poveže tako, da sprejme povezavo:

1. Izberite **Dodaj stranko** in vpišite podjetje, ime kontaktne osebe in po želji kontaktni e-poštni naslov. E-poštni naslov je samo opomba.
2. Kopirajte povezavo, ki jo prikaže portal, in jo pošljite stranki. Deluje enkrat, do prikazanega datuma.
3. Stranka odpre povezavo, se prijavi s svojim uporabniškim računom in sprejme. Sprejme lahko samo lastnik njene organizacije.

Stranka je nato prikazana kot sprejeta in ne več kot čakajoča. Dokler stranka čaka, **Ustvari novo povezavo** razveljavi starejše povezave, kontaktni e-poštni naslov pa lahko zapišete ali popravite. Stranka pripada samo enemu partnerju.

### Razveljavitev napačnega sprejema

Če je povezavo sprejel napačen uporabniški račun, skrbnik partnerja odpre stran stranke in izbere **Napačen uporabniški račun?**. Stranka spet čaka, stare povezave prenehajo delovati in mogoče je poslati novo. Portal to zavrne, dokler ima stranka aktivno preizkusno licenco (najprej jo prekličite), izdano ponudbo (najprej jo arhivirajte) ali delujočo plačljivo licenco (obrnite se na podporo). Podpora uredi tudi stranko, ki je bila povezana pred uvedbo povezav za stranke.

## Preizkusne licence

Stran stranke na **/account/partner/customers/:id** prikazuje kontaktne podatke in preizkusne licence. Spodnja dejanja zahtevajo stranko, ki je povezavo sprejela.

- **Pošlji povezavo za prijavo** stranki po e-pošti pošlje povezavo za prijavo.
- **Izdaj preizkusno licenco** je za stranko, ki resno razmišlja o paketu Enterprise. Velja izbrano število dni, do največje dovoljene vrednosti. Za vsako stranko je na voljo ena preizkusna licenca; če je bila izdana pomotoma, jo je mogoče v 24 urah preklicati in izdati znova. Partner ima omejeno število hkrati veljavnih licenc.
- Vsako licenco je mogoče prenesti, znova poslati po e-pošti ali preklicati. Preklic stranki odvzame dostop.

Stranke svojo preizkusno licenco vidijo na zavihku Preizkusne licence, opisanem na strani [Naročnina in licenciranje](/sl/docs/subscription-licensing).

## Posli

Registracija posla po njegovi odobritvi za 90 dni zaščiti partnerjevo maržo pri priložnosti. V tem času lahko za stranko velja samo ena odobrena registracija, stranka pa je določena z domeno podjetja. Drugo registracijo je še vedno mogoče oddati. Portal takrat pove, da odobrena že obstaja, druge pa ni mogoče odobriti, dokler prva velja.

1. Odprite **/account/partner/deals/new**.
2. Izberite obstoječo stranko ali vpišite novo (podjetje in domena).
3. Vpišite vrednost in valuto, dovolj oddaljen pričakovani datum sklenitve in opis. Podaljšanj ni mogoče registrirati kot nove posle.
4. Oddajte v odobritev.

Seznam na **/account/partner/deals** prikazuje številko, stranko, vrednost, stanje in obdobje zaščite, filtrirati pa ga je mogoče po stanju. Stran posla na **/account/partner/deals/:id** prikazuje opis, časovnico stanj, obdobje zaščite in povezane ponudbe. Dokler je posel odobren in znotraj obdobja, za povezane ponudbe velja popust za registrirani posel. **Označi kot dobljen** in **Označi kot izgubljen** delujeta samo, dokler je obdobje odprto.

## Ponudbe

Stran na **/account/partner/offers** navaja predloge za stranke s številko ponudbe, stanjem in zadnjo posodobitvijo. **Nova ponudba** zahteva ime in stranko. Ponudbo je mogoče odpreti ali podvojiti, po izdaji arhivirati, dokler je osnutek, pa izbrisati.

Sestavljalnik na **/account/partner/offers/:id** ima razdelke **Nastavitev**, **Zmogljivost** in **Odpovedi funkcijam**, po enega za vsako storitev (usposabljanje, podpora, selitev, obnovitev in varnost), **Vključene storitve** in **Popust**, `/account/partner/offers/:id/:section` pa odpre posameznega. Spremembe se shranjujejo samodejno, registrirani posel pa povežete v razdelku **Popust**. **Izdaj ponudbo** zamrzne posnetek, dodeli številko ponudbe in ponudbo nastavi samo za branje.

Predlog na **/account/partner/offers/:id/proposal** je pogled, namenjen stranki. **Prenesi PDF** ustvari dokument, ki ga pošljete.

## Vključene storitve

Velik posel prinese dodatne storitve brez plačila: varnostni paket, več mest v javnih skupinskih usposabljanjih in pri največjih poslih podporo 24/7. Razdelek **Vključene storitve** v sestavljalniku pokaže, katere od njih posel ima in kaj manjka do naslednje. Storitve ekipe Rediacc se začnejo na datum, ki je naveden v podpisani pogodbi.

- Pridejo same od sebe. Predlog vsako navede z njeno vrednostjo po ceniku in pove, kdo jo izvede.
- Prag šteje vrednost posla po ceniku za celotno obdobje. Partnerjev lastni popust je ne spremeni.
- Rediacc jih plača in izvede. Partner zanje ne plača nič in z njimi ne zasluži nič.
- Večji paket, ki vsebuje vključenega, stane samo razliko. Partner to razliko kupi po svoji običajni nabavni ceni.

Partner z veljavnim certifikatom lahko za fiksno provizijo v imenu Rediacc izvede varnostni paket ali mesta na usposabljanju:

1. Izdajte ponudbo, odprite razdelek **Vključene storitve** in izberite **Prosi za izvedbo**. Pri vsakem naročilu se morata strinjati obe strani. Rediacc lahko partnerja tudi sam prosi. Ta zahteva se prikaže na strani **Ponudbe**.
2. Ko se obe strani strinjata, predlog navede partnerja kot izvajalca v imenu Rediacc. Partner storitev izvede v 90 dneh po naročilu.
3. Ko stranka potrdi izvedbo, partner pošlje svoj račun in njegovo številko vpiše na strani **Ponudbe**. Rediacc plača v 30 dneh.

## Povezane strani

- [Partnerski portal](/sl/docs/partner-portal)
- [Upravljanje partnerjev](/sl/docs/admin-portal-partners)
