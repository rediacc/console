---
title: Veebikonsool
description: Käivita kogu rdc CLI brauserist vormide, ressursivalijate, kinnituste ja käivituste ajalooga
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: et
sourceHash: "4b1ca8c6ba7c7344"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Veebikonsool

Veebikonsool on brauseriliides kogu `rdc` CLI-le. Iga CLI käsk ilmub konsoolis koos vormi, valideerimise, ressursivalijate ja nupuga Käivita. Konsool genereeritakse CLI lepingust, nii et iga CLI käsk on olemas ka konsoolis ja uued käsud ilmuvad automaatselt.

Leiad selle veebiportaalist aadressil `/account/console`.

## Saadavus

Veebikonsool on tasuline funktsioon. See kuulub tasuliste pakettide hulka ja Community paketis on see peidetud. Ligipääs sõltub ka rollist, nii et organisatsiooni administraator otsustab, kes seda näeb.

## Seos konfiguratsioonisalvega

Konsool loeb ressursse (masinad, repositooriumid jne) krüpteeritud konfiguratsioonihoidlast ja dekrüpteerib need ainult brauseris.

- **Lukustatuna** on kogu käskude kataloog, iga käsu vorm ja selle parameetrid vabalt sirvitavad.
- **Käskude käivitamiseks ja valijate kasutamiseks** avatakse konfiguratsioon esmalt avamisvõtmega: PRF-i toega passkey või taastekood (vt [Konfiguratsioonisalv](/et/docs/config-storage)).

Organisatsiooni võti jääb brauseri ühte taustatöölisse (worker) ja seda ei saa eksportida. Üks avamine teenindab kõiki avatud vahelehti ning lehe uuesti laadimisel jääb konfiguratsioon avatuks. Saladused kuvatakse maskeeritult ja korraga tehakse nähtavaks üks väärtus 2 minutiks. Konfiguratsioon lukustub soovi korral, väljalogimisel või pärast liikme valitud tegevusetuse aega (5 minutist 4 tunnini, vaikimisi 30), mille ülempiiri määrab organisatsioon.

## Ressursivalijad

Pärast avamist asendavad käsuvormides vabateksti väljad valijad, mida toidab dekrüpteeritud konfiguratsioon: masinad, repositooriumid, datastore'id, salvestusruumid, klastrid, pilveteenuse pakkujad ja varundusstrateegiad. Mõned valijad lahendatakse otse, käsku käivitades, näiteks masina konteinerid või datastore'i hetktõmmised.

Valijad filtreerivad üksteist: masina valimine kitsendab repositooriumide valija selle masinaga. Repositooriumi viidete jaoks koostab viiteehitaja täisvormi `name:tag@machine` üksikutest valikutest. Valijad on vihjed, mitte piirangud, ja käsitsi sisestatud väärtus võetakse samuti vastu.

## Käskude käivitamine

Nupp Käivita saadab käsu käsuteenusele otsast lõpuni pitseeritult, koos ainult nende saladustega, mida see käsk vajab. Teenus täidab käsu, voogedastab väljundi pitseeritult tagasi ja unustab saladused, kui käsk lõpeb. Selle toimimise ja selle kohta, millised käsud nii töötavad, loe lehelt [Proxy ja Executor](/et/docs/proxy-and-executor).

Käsud, mis ainult muudavad konfiguratsiooni (näiteks masinakirje loomine), ei jookse üldse kaugkäivitusena. Konsool suunab need sisseehitatud konfiguratsiooniredaktorisse, kus muudatus krüpteeritakse ja saadetakse nagu iga teine konfiguratsiooni muudatus.

Iga vorm näitab ka samaväärset CLI käsurida, nii et kõik konsoolis seadistatu saab otse terminali või skripti kopeerida.

## Kinnitused

Ohtlik käsk, mis muudab või kustutab andmeid masinas või repositooriumis, vajab kinnitust.

- **Turvarežiim (vaikimisi).** Konsool näitab kogu käsku ja palub ühe puudutuse kinnitusvõtmega. Kinnitus katab täpselt selle käsu ja kehtib ainult ühe korra.
- **Dangerously allow.** Kui organisatsioon selle lubab, lülitab liige selle sisse 15 minutiks kuni 8 tunniks. Ohtlikud käsud jooksevad siis ilma puudutuseta, igal lehel näitab ribaviide lõppaega ning kui konfiguratsioon lukustub, lõpeb režiim varem.
- **Küsib alati.** Grand-repositooriumid, kogu repositooriumi kustutamine ja iga tehisintellekti pakutud käsk vajavad kinnitust igas režiimis.

Kinnitusvõti võib olla mis tahes passkey; vaikimisi kinnitab ka avamise passkey. Vt [Konfiguratsioonisalv](/et/docs/config-storage#unlock-keys-and-approval-keys).

## Masinad ja hosti identiteet

Käsuteenus ühendub ainult masinatega, mille hosti identiteet on registreeritud. Uue masina registreerib administraator ühe korra: konsool skannib masina hostivõtme ja näitab selle sõrmejälge ning administraator kinnitab selle. Masin, mille hostivõti muutub, lükatakse tagasi, kuni administraator uue kinnitab.

## Konsoolis orienteerumine

- **Ressursilehed**: masinatel, repositooriumidel ja töödel on igaühel loendi- ja üksikasjade leht, kuhu on toimingutena lisatud asjakohased käsud.
- **Käsupalett**: Cmd-K (Ctrl-K) viib nime järgi mis tahes käsu või ressursini.
- **Käivituste ajalugu**: varasemaid käivitusi hoitakse sessiooni kaupa, et väljundit üle vaadata ja neid samade parameetritega uuesti käivitada.

## Seotud lehed

- [Konfiguratsioonisalv](/et/docs/config-storage), krüpteeritud konfiguratsioonihoidla seadistamine ja avamine
- [Proxy ja Executor](/et/docs/proxy-and-executor), käivitusmudel Käivita nupu taga
- [Turvamudel](/et/docs/security-model), kinnitused, käsuteenus ja see, mida brauser kaitseb
