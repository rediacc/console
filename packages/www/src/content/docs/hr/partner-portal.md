---
title: Partnerski portal
description: Stranice za reseller partnere, program preporuka, područje za trgovačke zastupnike, zarada i ljestvica.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: hr
sourceHash: "4b54a5a125460a9c"
---

# Partnerski portal

Partnerski portal dio je web-portala za članove partnerskog programa Rediacc, na adresi **/account/partner**. Obuhvaća pridruživanje programu, certificiranje, upravljanje kupcima i probnim licencama te registraciju poslova i izradu ponuda. Osoba koja pripada i programu i običnom korisničkom računu bira jedno od toga pri prijavi i može se prebacivati iz bočne trake. Korisnički račun izvan programa vidi obavijest da je potreban partnerski pristup. Kupci, poslovi i ponude opisani su na stranici [Kupci, poslovi i ponude partnera](/hr/docs/partner-portal-customers).

Program preporuka i uloga trgovačkog zastupnika imaju vlastite stranice na adresi **/account/partner-program**, opisane od odjeljka [Pridruživanje programu preporuka](#join-the-referral-program) nadalje. Te se stranice prikazuju kada je program otvoren.

## Pridruživanje programu

1. Otvorite poveznicu u poruci e-pošte s pozivnicom. Vodi na **/account/partner/invite/accept**.
2. Poveznica vas pridružuje partnerskoj organizaciji i nastavlja na portal.

Poveznica bez tokena, istekla ili već iskorištena poveznica prikazuje objašnjenje. Partnerski administrator može poslati novu pozivnicu. Ova pozivnica pripada reseller programu. Programu preporuka pridružujete se na samom portalu.

## Nadzorna ploča, tim i profil

| Stranica | Putanja | Namjena |
|---|---|---|
| Nadzorna ploča | `/account/partner` | Napredak po razinama sa zahtjevima za sljedeću razinu, upozorenje kada certifikati istječu unutar 30 dana, nedavni poslovi, postignuća i niz vježbi |
| Tim | `/account/partner/team` | Članovi i pozivnice na čekanju. Partnerski administratori mogu koristiti **Pozivanje člana** s poslovnom adresom e-pošte, **Ukloni** za uklanjanje člana i **Otkaži** za otkazivanje pozivnice. Ostali članovi vide samo popis |
| Javni profil | `/account/partner/profile` | Unos u javnom direktoriju Pronađite partnera. Uvrštavanje je dobrovoljno. Polja su prikazano ime, opis, URL logotipa, države, jezici i usluge. **Spremi unos** ih sprema |
| Ugovor | `/account/partner/agreement` | Reseller ugovor na engleskom i njemačkom, za čitanje, potpisivanje i preuzimanje. Stranica se pojavljuje kada je Rediacc otvori. Potpisati mogu samo vlasnik ili administrator organizacije, a bez potpisa se ništa ne zaustavlja |

Administrator odobrava svaki unos, a promjena bilo kojeg javnog polja vraća ga na odobravanje. Uređivati može samo partnerski administrator.

## Certificiranje

1. Otvorite **/account/partner/study**. Tri smjera (prodajni, tehnički i klasteriranje) nizovi su modula.
2. Otvorite modul. Njegova lekcija sadrži interaktivne aktivnosti, a **Označi kao dovršeno** otključava se nakon što isprobate svaku aktivnost.
3. Kada su moduli jednog smjera dovršeni, **Pristupi ispitu** postaje sljedeći korak.
4. Otvorite **/account/partner/exam/:track** i odaberite **Započni ispit**. Ispit ima 20 pitanja u 30 minuta. **Predaj ispit** ga boduje.
5. Za prolaz je potrebno 10 ili više bodova, a s njima se izdaje standardni certifikat. Za 17 ili više bodova izdaje se certifikat Pro. Nakon neuspjeha prikaz rezultata preporučuje module koje treba ponovno proći.

Dnevna vježba na adresi **/account/partner/drill** sastoji se od pet pitanja na dan bez mjerenja vremena. Pogrešan odgovor ne košta ništa, svaki odgovor ima objašnjenje, a sažetak prikazuje trenutačni i najdulji niz.

## Certifikati

Stranica **/account/partner/certificates** navodi certifikate s brojem, nositeljem, smjerom, datumima i statusom. **Preuzmi PDF** sprema certifikat, a **Kopiraj poveznicu za provjeru** daje poveznicu koju svatko može otvoriti. Upozorenja na nadzornoj ploči prate datume obnove certifikata.

Javna stranica **/account/verify** provjerava broj certifikata, a **/account/verify/:certificateNumber** izravno otvara rezultat. Prijava nije potrebna. Prikazuje nositelja, smjer, program, status i datume ili navodi da broj nije pronađen.

## Priprema za prodaju

Pregled na adresi **/account/partner/enablement** okuplja smjernice za razgovor i vodiče: što je Rediacc, kratko predstavljanje, glavne mogućnosti, vodič za prvi sastanak, odgovore na prigovore, pozicioniranje prema konkurenciji, odabir rješenja, proizvod i usluge te objašnjenje cijena. Svaka se tema otvara na adresi **/account/partner/enablement/:slug**.

## Pridruživanje programu preporuka
<!-- proof: join-steps, join-page, join-sign -->

Kada je program otvoren, organizacija može postati partner za preporuke na adresi **/account/partner-program/join**. Prijaviti se može samo vlasnik ili administrator organizacije. Stranica vodi kroz pet koraka:

1. **Država**: gdje je tvrtka registrirana i iz koje se države pretežno obavlja partnerski posao te vrsta djelatnosti, samozaposlena osoba ili tvrtka. Obje države moraju biti otvorene. Stranica navodi kada neka nije i tada se ništa ne sprema. Neke države traže potvrdu ili broj iz registra. Stranica prikazuje što vrijedi za te države, a odgovori postaju dio ugovora.
2. **Tvrtka**: naziv, web-mjesto i PDV ID broj ili matični broj.
3. **Vaša zarada**: tablica naknada, bonus, ograničenje i pravila na jednoj stranici, s važećim iznosima.
4. **Pravila**: pet kratkih pitanja koja možete rješavati koliko god puta treba.
5. **Ugovor**: ime, radno mjesto i potvrda prava potpisivanja. Portal može najprije zatražiti provjeru identiteta.

Ugovor ima englesku i njemačku verziju teksta, a prekidač prikazuje jednu ili drugu. Obje se potpisuju zajedno i jedan PDF sadrži obje. Mjerodavan je engleski tekst. Ako je njemački tekst povoljniji za partnera, partner se može pozvati na njega. Uz potpis je jedno pitanje koje nije dio ugovora: smije li [ljestvica](#leaderboard-and-leaving-it) prikazati ime. Ništa nije unaprijed odabrano, a potpisivanje radi i uz Da i uz Ne.

Prijava može čekati, primjerice na pregled koji obavlja osoba, na slobodno partnersko mjesto ili na provjeru PDV ID broja. Stranica navodi razlog i sljedeći korak. Odbijena prijava prikazuje što je napisala osoba koja ju je pregledala i kada je moguća nova prijava. Nakon potpisivanja stranica dobrodošlice prikazuje osobnu poveznicu i kod te nudi potpisani ugovor. Partner kojemu je ugovor prestao može se ponovno pridružiti s početne stranice. Provjere se ponovno izvode, a ako je prethodni ugovor raskinuo Rediacc ili njegovu povijest treba pregledati, najprije odlučuje osoba.

## Početna stranica preporuka i poveznica
<!-- proof: referral-home, partner-questions, code-entry -->

Stranica **/account/partner-program** početna je stranica partnera za preporuke. Prikazuje osobnu poveznicu i kod s gumbima za kopiranje te gotovu poruku koja otvoreno kaže da je pošiljatelj plaćen. Partner to navodi gdje god dijeli poveznicu ili kod i ne šalje nenajavljene e-poruke niti obavlja nenajavljene pozive. Ovu stranicu vidi samo vlasnik ili administrator organizacije. Naknade, otkaz i pravila isplate dolaze iz potpisane verzije ugovora, pa novi iznosi do partnera dolaze samo novim potpisom. Taj potpis traži obavijest na vrhu stranice, a potpisani primjerci mogu se ovdje preuzeti.

Tvrtka se računa kada se registrira putem poveznice ili upiše kod na svojoj stranici pretplate. Kod se prihvaća unutar roka koji portal tamo prikazuje, računajući od prve registracije te tvrtke, i samo prije njezina prvog plaćanja. Tvrtka se računa kao jedan kupac, čak i s više korisničkih računa, primjerice s istim vlasnikom, domenom poslovne e-pošte ili PDV ID brojem. Kada dva partnera preporuče istu tvrtku, računa se ranija preporuka. Kupac vidi obavijest koja imenuje partnera. Popis preporuka prikazuje status i dosadašnju naknadu, bez privatnih podataka o kupcu.

| Status | Značenje |
|---|---|
| Registriran | Kupac ima korisnički račun. Još ništa nije zarađeno |
| Kupio | Postoji narudžba. Naknada slijedi nakon plaćanja |
| Plaća | Kupac plaća u dijelovima, a naknada raste sa svakom uplatom |
| Plaćeno | Kupac je platio |
| Ne računa se | Nema naknade. Redak navodi razlog, primjerice da je drugi partner bio prvi |

Pauzirani ili završeni partnerski korisnički račun zadržava svoj popis, a stranica navodi što to znači za poveznicu.

Neke preporuke ne mogu donijeti naknadu jer partner ima i obvezu prema kupcu. Stoga stranica prije prvog plaćanja postavlja nekoliko pitanja, primjerice odlučuje li partner o kupnji za kupca ili ga savjetuje za naknadu. Potvrdan odgovor nije optužba. Osoba ga pregleda i razgovara s partnerom. Odgovori se mogu dati ponovno kada se nešto promijeni. Jednom godišnje stranica pita i dolazi li većina poslovnog prihoda od tvrtke Rediacc. Zbog tog se odgovora ne gubi nijedna naknada.

## Zarada i obračuni
<!-- proof: earnings-page, statement-view, own-invoices -->

Stranica **/account/partner-program/earnings** prikazuje što je zarađeno, što ide u sljedeći obračun, što je preneseno i što je isplaćeno, s datumom sljedećeg obračuna. Za svaki mjesec postoji jedan obračun, a novac stiže najkasnije zadnjeg dana sljedećeg mjeseca. Svaki se obračun može pregledati ili preuzeti kao PDF, a ispravak je naveden s razlogom.

Naknade se izračunavaju u američkim dolarima, a isplaćuju u eurima. Obračun koristi zadnji tečaj Europske središnje banke prije datuma obračuna. Nakon toga iznos u eurima više se ne mijenja.

Za partnera za preporuke iznos manji od najmanje isplate navedene na stranici prenosi se i ne gubi se. Isplaćuje se najmanje jednom godišnje, uz obračun za prosinac, ili uz sljedeći obračun kada ga partner zatraži na stranici. Trgovački zastupnik nema najmanji iznos.

Kada kupac dobije povrat novca, naknada partnera za preporuke može biti niža. Za jednog kupca nikada nije veća od fiksnog udjela novca koji Rediacc zadrži. Ugovor navodi taj udio, a mali povrat često ne mijenja ništa. Obračun prikazuje što je primljeno, vraćeno i zadržano te koliko naknada tada najviše može iznositi. Provizija trgovačkog zastupnika niža je samo kada razlog povrata nije bio na strani tvrtke Rediacc.

Svaki je obračun ujedno i račun, osim ako partner na stranici Zarada odabere slati vlastite račune. Od sljedećeg obračuna partner tada šalje račun u PDF-u na contact@rediacc.com i upisuje njegov broj na stranici obračuna. Isplata čeka taj broj.

**Nešto nije u redu** na obračunu šalje kratku poruku osobi, do datuma koji je ondje prikazan, i nakon isplate. To ne zaustavlja isplatu iznosa iz obračuna. Na odgovor čeka samo dio o kojem se pita.

**Prigovori na račun** nešto je drugo i za pogrešan iznos nije potreban. Zakon dopušta partneru da prigovori na obračun kao na račun. Dokument tada odmah prestaje biti račun, a stranica to ne može poništiti. Iznos se ipak isplaćuje. Partner izdaje vlastiti račun i upisuje njegov broj na stranici obračuna.

## Porezni podaci i podaci za isplatu
<!-- proof: tax-card, tax-save -->

Kartica na stranici Zarada sadrži pravni naziv, adresu i državu, PDV ID broj ili porezni broj, podatak obračunava li se PDV, vlasnika računa, IBAN i neobavezni BIC. Za isplatu ti podaci moraju biti potpuni. Spremanje traži provjeru identiteta. Nakon toga prikazuju se samo zadnja četiri znaka poreznog broja i IBAN-a, a polje ostavljeno prazno zadržava spremljenu vrijednost. Svaka promjena bankovnog računa ili njegova vlasnika šalje i e-poruku vlasnicima i administratorima organizacije.

Bankovni račun mora glasiti na ime partnera ili na naziv njegove tvrtke. Račun na drugo ime najprije pregleda osoba u tvrtki Rediacc, a partner dobiva e-poruku. Novac i dalje pripada partneru. Prva isplata na novi bankovni račun čeka najmanje dva, a najviše sedam dana, i Rediacc nazove partnera prije nego što je pošalje. Time se štiti novac partnera.

## Kalkulator
<!-- proof: calculator-page, calculator-top-fee -->

Stranica **/account/partner-program/calculator** prikazuje koliko donosi narudžba. Unosite paket, broj licenci, mjesečno ili godišnje plaćanje i neobavezni popust. Rezultat pokazuje cijenu za prvu godinu, naknadu i najveći iznos koji narudžba može donijeti. Partner za preporuke vidi i stupnjeve bonusa. Partner s obje uloge bira koju će prikazati. Reselleri određuju cijene vlastitih ponuda u alatu za izradu ponuda. Partner s potpisanim ugovorom vidi iznose iz potpisane verzije ugovora. Veliku narudžbu preporučenog kupca Rediacc prodaje izravno i ona donosi najvišu naknadu, osim ako je tog kupca prvi registrirao reseller.

## Trgovački zastupnici
<!-- proof: agent-home, agent-active, agent-claim -->

Trgovački zastupnici pridružuju se pozivnicom. Stranica **/account/partner-program/agent** prikazuje trenutačni korak:

1. **Prijavite se**: navedite broj zaposlenika i gdje se to može provjeriti, na kojoj se osnovi prijavljujete (partner za preporuke čiji su kupci platili ili etablirana tvrtka), dvije države i odgovore na njihova pitanja, podatke o tvrtki, odgovore na nekoliko pitanja o iskustvu te reference. Zastupnici su tvrtke s najmanje 3 zaposlenika. Manji poslovni subjekt vidi put do programa preporuka i ništa se ne sprema. Svaku prijavu čita osoba.
2. Prođite [razgovor](#agent-interview).
3. Prihvatite pozivnicu prije prikazanog datuma tako da pročitate i potpišete ugovor. Zatim potpisuje i Rediacc, a PDF se može preuzeti. Dva jezika i pitanje o imenu funkcioniraju kao u [programu preporuka](#join-the-referral-program).

Aktivni zastupnik ima karticu s osobnom poveznicom i kodom, zaradom, poveznicama na obračune i kalkulator, kupcima, materijalom koji treba pročitati prije razgovora s kupcima i ugovorom. Potpisani primjerci mogu se preuzeti. Jednom godišnje kratka izjava potvrđuje da je rad i dalje samostalan. Nova verzija ugovora prikazuje se za čitanje i potpisivanje.

Ponekad kupac dođe zahvaljujući radu zastupnika, ali bez poveznice ili koda, ili su sudjelovali i drugi. Zastupnik može prijaviti tog kupca na istoj stranici, čak i nakon prestanka ugovora. Traže se ime, adresa e-pošte korisničkog računa, dan prvog kontakta i što je zastupnik učinio. Zastupnik o tome obavještava kontakt kod kupca prije nego što pošalje prijavu. Odlučuje osoba i navodi razlog. Kada kupca ima drugi partner, zastupnik može dobiti udio.

## Razgovor za zastupnike
<!-- proof: interview-page, interview-delete -->

Stranica **/account/partner-program/interview** namijenjena je pozvanom kandidatu, a na nju vodi stranica zastupnika. Stranica dobrodošlice objašnjava što slijedi, a prije bilo kojeg pitanja prikazuje se tekst privole. Odgovori se mogu izgovoriti ili napisati. Oba načina koriste ista pitanja i jednako se računaju.

U razgovoru s kandidatom govori AI, a ne osoba. Najprije se testira mikrofon, a razgovor se može prekinuti u bilo kojem trenutku i nastaviti pisanim putem. Pisana se skica sprema dok se tipka, a poslani odgovori ne mogu se mijenjati.

Osoba čita odgovore i odlučuje. Nema bodovanja. Odgovori se čuvaju kao tekst do datuma prikazanog na stranici, a zvuk se ne čuva. Na istoj se stranici mogu preuzeti ili izbrisati. Ako o prijavi još nije odlučeno, vraća se osobi koja može pozvati kandidata na novi razgovor. Nakon govornog razgovora kandidat do odluke može pročitati zapisani tekst i navesti što je u njemu pogrešno.

## Otkaz ugovora
<!-- proof: notice-card, close-blockers, close-account -->

Potpisani ugovor može otkazati svaka strana. Vlasnik ili administrator otkazuje ga na portalu gumbom **Otkaži ugovor**, na početnoj stranici preporuka ili na stranici zastupnika. Portal najprije prikazuje datum završetka i može zatražiti provjeru identiteta. Vrijedi i otkaz pismom ili e-poštom, a bilježi ga osoba u tvrtki Rediacc. Do datuma završetka sve ide kao prije. Otkazni rok i pravila za razdoblje nakon prestanka nalaze se u ugovoru, koji ostaje dostupan kao PDF. Trgovački zastupnik koji otkaže može izgubiti isplatu na kraju ugovora, pa se isplati najprije pročitati taj dio.

Nakon prestanka poveznica i kod ne računaju nove kupce, popis preporuka ostaje vidljiv, a zarađene naknade ostaju. Povratak je kasnije moguć, a ponekad najprije odlučuje osoba.

Korisnički račun ne može se zatvoriti dok ima ugovor, dok mu se duguje novac ili dok još može zaraditi naknadu od preporučenog kupca. Nakon prestanka ugovora o preporukama vlasnik može pričekati te naknade ili ih se odreći i odmah zatvoriti korisnički račun. Odricanje se ne može poništiti. Provizije trgovačkog zastupnika ne može se odreći, pa taj korisnički račun ostaje otvoren dok više ne može stići provizija.

## Ljestvica i napuštanje ljestvice
<!-- proof: leaderboard-page, leaderboard-view -->

Stranica **/account/partner-program/leaderboard** prikazuje osobni napredak i značke. Kada sudjeluje dovoljno partnera, dodaje usporedbu, zatim zajedničke prekretnice, a kasnije prvih deset partnera, svakog s rasponom broja kupaca. Ime se prikazuje samo ako je partner rekao da. Svi ostali prikazuju se kao „Partner”. Taj popis počinje tek nakon prethodne obavijesti s prikazom kako će izgledati. Stranica nikada ne prikazuje novac ni tko su kupci.

Pitanje o imenu dolazi pri potpisivanju. Partner bira ime koje će se prikazati, a ono se može razlikovati od naziva tvrtke. Odgovor se na ovoj stranici može promijeniti u bilo kojem trenutku jednim klikom i ne mijenja ništa u ugovoru ni zaradi. Osoba u tvrtki Rediacc može povući ime, primjerice kada ono pripada drugom poslovnom subjektu. Stranica tada prikazuje razlog, a partner može odabrati drugo ime.

**Napusti ljestvicu** uklanja partnera iz onoga što drugi vide, odmah i u bilo kojem trenutku. Ugovor i naknade ostaju isti, a **Vrati se** ponovno ga uključuje.

## Partnerski chat
<!-- proof: partner-chat -->

Na stranici **/account/partner-program/chat** AI odgovara na pitanja o proizvodu i partnerskom programu na temelju javne dokumentacije i prodajnih vodiča, s poveznicama na izvore. Može pogriješiti, pa vrijedi provjeriti povezane stranice. Pitanja najbolje funkcioniraju na engleskom. Imena kupaca i tajne ne pripadaju u chat, a stranica navodi kako se postupa s tekstom. Chat je namijenjen aktivnim partnerima.

## Preporučite i zaradite
<!-- proof: refer-page -->

Stranica **/account/refer** namijenjena je poslovnim kupcima. Aktivni partner umjesto toga dijeli partnersku poveznicu. Opisana je na stranici [Pretplata i licenciranje](/hr/docs/subscription-licensing#refer-and-earn).

## Povezano

- [Kupci, poslovi i ponude partnera](/hr/docs/partner-portal-customers)
- [Administracija partnera](/hr/docs/admin-portal-partners)
- [Pretplata i licenciranje](/hr/docs/subscription-licensing)
