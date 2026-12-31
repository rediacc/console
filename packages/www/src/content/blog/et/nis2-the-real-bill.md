---
title: "Mida ostjad meile esimese NIS2 audititsükli jooksul rääkisid"
description: "Keskturu NIS2 üksused maksavad sageli viie kattuva tööriista eest ega suuda ikkagi näidata paikamise või taaste teste praeguses tootmises. Kaart sellest, milliseid kuluridu saab asendada üks ise majutatud juhtimistasand ja millised jäävad eelarvesse."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - buyer-guide
  - compliance
  - cost
  - mid-market
featured: false
language: et
audience: "Finantsjuhid, CISO-d ja ostjad keskturu NIS2 üksustes, kes uuendavad varundus-, avariitaaste-, testandmete- või vastavuslepinguid."
readerProblem: "Vastavuseelarve maksab viie kattuva tööriista, kolme lepingu ja kahe auditilogi eest ning lüngad, mille kohta audiitor küsib, on ikka lahti."
benefit: "Varundus, avariitaaste, tootmiskoopiad testimiseks ja taaste ühes ise majutatud tootes, vähemate registrikirjetega, ning selge nimekiri sellest, mis eelarvesse jääb."
proofSource:
  - packages/www/src/content/docs/en/backup-restore.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/cross-backup.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
sourceHash: "c4870fd87350c849"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
translatedFrom: en
---

> **Lühidalt.** Keskturu NIS2 üksused maksavad sageli viie omavahel kattuva turva- ja andmetööriista eest ega suuda ikkagi näidata audiitorile paikamise või taaste testi praeguses tootmises. Kui asendada selle komplekti andmetasandi osa ühe ise majutatud tootega, kaob kuni neli kulurida koos nende registrikirjetega, samas kui GRC, sertifitseerimise, koolituse, läbistustestide ja SOC-i kulud jäävad.
>
> - **Kellele:** finantsjuhid, CISO-d ja ostjad, kes peavad uuesti läbirääkimisi varundus-, avariitaaste-, testandmete- või vastavuslepingute üle.
> - **Probleem:** varundus, avariitaaste, testandmed, läbistustestid ja GRC ostetakse eraldi, need kattuvad ja jätavad samad lüngad lahti.
> - **Tulemus:** üks toode varunduseks, avariitaasteks, tootmiskoopiateks ja taasteks, üks registrikirje selle jaoks ning selge nimekiri sellest, mis eelarvesse jääb.
> - **Üks number:** 128 GB tootmishoidla kopeeriti [meie PocketOS-i testis](/et/blog/i-tested-rediacc-against-the-pocketos-incident) otsast lõpuni 7,2 sekundiga, ja just see teeb iganädalased testid päris andmetel taskukohaseks.

## Probleem

2025. aasta detsembris saatis Saksamaa BSI 47 ametlikku teadet üksustele, mida ta pidas NIS2 kohaldamisalasse kuuluvaks, kuid registreerimata, ning Prantsusmaa ANSSI ja Itaalia ACN alustasid sarnaste aktsioonidega. Esimene laine keskturu üksusi läks oma esimesse NIS2 audititsüklisse turvakomplektiga, mis osteti ajal, mil NIS2 polnud veel kellegi slaididel.

### Makronumber

Frontier Economicsi 2024. aasta uuring Euroopa Komisjonile hindas NIS2 vastavuse otseseks aastakuluks kogu ELis 31,2 miljardit eurot, jaotatuna umbes 160 000 üksuse vahel. Organisatsiooni kohta teeb see 150 000 kuni 250 000 eurot, kusjuures vahemiku määravad sektor ja suurus. Umbes 35 kuni 45 protsenti läheb tööriistadele; personal, koolitus, sertifitseerimine ja audit võtavad suurema osa ülejäänust. Ükski tööriistatarnija ei vähenda personali ja sertifitseerimise osa, nii et lubadus NIS2 kulud poole võrra vähendada arvutab tavaliselt ainult tööriistade rida.

### Viie tööriista komplekt

Tüüpilises keskturu komplektis on viis kategooriat. Tüüpilised aastased vahemikud keskturul:

1. **Varundus.** 15 000 kuni 60 000 eurot. Tavaliselt kõige vanem kulurida.
2. **Avariitaaste asukoht või avariitaaste teenusena.** 8000 kuni 35 000 eurot. Harva testitud; tegevusjuhend on rohkem lootus kui harjumus.
3. **Testandmed või maskeerimine.** 25 000 kuni 90 000 eurot litsentsitud tööriistade eest. Paljud meeskonnad jätavad selle vahele ja toetuvad hoopis testkeskkonnale.
4. **Läbistustestid.** 15 000 kuni 80 000 eurot, autonoomsed või inimeste juhitud. Enamik meeskondi testib kord või kaks aastas.
5. **GRC platvorm.** 12 000 kuni 60 000 eurot tarnijate registri, kontrollimeetmete kinnitamise ja tõendite kogumise eest.

Viis lepingut omavahel harva suhtlevad. Auditilogid on eraldi, väljumisplaanid kirjutatakse eraldi ja tarnijate ülevaatusi teevad erinevad inimesed.

### Kus see kattub ja kuhu jäävad lüngad

Varundus kattub avariitaastega (enamik varundustarnijaid müüb avariitaastet) ja testandmetega (kiirühendamise funktsioonid katavad osa testandmete vajadusest). Läbistusteste ja autonoomset testimist müüakse nii alternatiivide kui ka täiendustena. GRC integreerub kõigega erineva sügavusega, mis tõstatab küsimuse, milline tõend on kanooniline.

Lüngad on olulisemad, sest just lüngad toob NIS2 välja:

- **Paikade valideerimine päris tootmisandmetel.** Varundustööriistad testivad taastatud varukoopial; maskeerimistööriistad kaotavad seadistuse; läbistustestid on tavaliselt suunatud testkeskkonnale.
- **Pidevad tõhususe tõendid.** Artikkel 21(2)(f) eeldab enamat kui iga-aastast testi ja ükski viiest kategooriast ei anna vaikimisi iganädalasi tõendeid (vt [pidev tõhusus](/et/blog/nis2-effectiveness-without-theatre)).
- **Registri paisumine.** Iga tarnija toob kaasa oma andmetöötluslepingu, alamtöötlejad ja väljumisplaani (vt [tarneahela postitus](/et/blog/nis2-supply-chain-self-hosted)).
- **Artikli 23 aruandlus.** 24 tunni, 72 tunni ja ühe kuu aruanded vajavad SIEM-i, SOC-i ja inimest, kes teab, kuidas teavitust esitada.

## Mis muutub

Rediacc katab andmetasandi kategooriad ühe tootega, mis töötab kliendi enda serverites:

- **Varundus.** Ajastatud hetktõmmised, kuumad või külmad, teise masinasse või Rediacci majutatud salvestusse, mis saab ainult krüpteeritud andmeid. Pärast esimest käivitust laaditakse üles ainult muutunud andmed ja säilitusaeg määratakse hoidla kaupa ([Varundamine ja taastamine](/et/docs/backup-restore)).
- **Avariitaaste.** Samad varukoopiad taastuvad igas toetatud Linuxiga masinas, kuhu SSH ulatub, ja `rdc repo migrate orders --to spare` teisaldab hoidla masinate vahel. Avariitaaste asukoht võib olla teine renditud server või kohapealne riiul, ilma avariitaaste tarnija pilveta andmeteel ([Ristivarunduse strateegia](/et/docs/cross-backup)).
- **Tootmiskoopiad testimiseks.** Fork on hoidla täielik koopia (andmed, seaded, konteinerid), mis tehakse sekunditega ja on algsest isoleeritud ([Riskivabad täiendused](/et/docs/risk-free-upgrades)).
- **Tõestatud taaste.** `rdc backup verify orders --restore-test` taastab hetktõmmise ajutise nime all ja võrdleb seda, nii et tõend on taaste, mis töötas, mitte fail, mis üles laaditi ([Varukoopiate kontrollimine ja parandamine](/et/docs/backup-restore-verify)).

See teeb neli kategooriat (varundus, avariitaaste, testandmed, kiirtaaste) ühes litsentsis, ühe uuendusotsuste komplektiga ja ühe registrikirjega.

## Kuidas see välja näeb

Näidisstsenaarium. Ettevõte ja kõik numbrid on välja mõeldud, et näidata muudatuse kuju, mitte mõõdetud tulemusi: 250 töötajaga tootja, mis on liigitatud tähtsaks üksuseks, tootmine 4 kuni 6 serveris, kolmeliikmeline turvameeskond.

**Enne:**

- Varunduslitsents, 24 000 eurot aastas
- Avariitaaste teenusena samalt tarnijalt, 12 000 eurot aastas
- Omatehtud tõmmise-ja-kopeerimise skript testandmete jaoks, litsentsitasuta, kuid iga kahe nädala tagant pool päeva inseneri aega
- Iga-aastane läbistustest, 22 000 eurot
- GRC platvorm, 18 000 eurot aastas

**Pärast:**

- Üks Rediacci tellimus ise majutatud töökoormuste jaoks (paketid on [hinnalehel](/et/pricing))
- Olemasolevad IaaS-serverid põhi- ja varukeskkonnaks, juba eelarves
- Läbistustest ja GRC platvorm jäävad nagu olid
- Testandmete skript lõpetatakse ja inseneri iga kahe nädala tagune pool päeva läheb iganädalasele harjutusele värskel tootmiskoopial

Selles stsenaariumis kahaneb tarnijate registri andmetasandi osa viielt kirjelt kahele (tarkvaralitsents ja IaaS-pakkuja) ning taastelugu liigub ühelt iga-aastaselt testilt iganädalastele taastetele, mis on märgitud `proven`. Iga lepingute komplekt on erinev; seda harjutust tasub enne igasugust otsust teha päris lepingute peal.

## Tõendid

- **Kopeerimiskiirus:** 7,2 sekundit otsast lõpuni 128 GB tootmishoidla puhul ([PocketOS-i test](/et/blog/i-tested-rediacc-against-the-pocketos-incident)). Riistvara ja ülesehitus muudavad numbrit.
- **Taaste tõendid:** oleku `proven` seab ainult kontroll, mis avas paroolifraasiga päris sisu ([Varukoopiate kontrollimine ja parandamine](/et/docs/backup-restore-verify)).
- **Katvus artiklite kaupa:** avalik ülevaade sellest, mida Rediacc iga NIS2 ja DORA artikli puhul teeb, on lehel [NIS2 ja DORA](/et/docs/legal-nis2-dora).

## Piirid

Parem veerg on pikem kui vasak. Just selline on ausalt öeldes NIS2 hind.

| Rediacc kaotab | Jääb eelarvesse, rida realt |
|---|---|
| Varundustarnija litsents | GRC platvorm tarnijate registri, kontrollimeetmete kinnitamise, tõendite kogumise ning SOC 2 või ISO 27001 auditi toe jaoks |
| Avariitaaste asukoha leping või avariitaaste teenusena | Sertifitseerimisauditid (ISO 27001, SOC 2, BSI C5); Rediacc ise ei ole veel sertifitseeritud |
| Testandmete või maskeerimise litsents | Personali koolitus ja teadlikkus (artikkel 21(2)(g)) |
| Varundustarnija kiirtaaste litsents | Ettevõtteülene MFA; Rediacc pakub oma portaalile autentimisrakendusega 2FA-d, mitte ettevõtte MFA platvormi |
| | Läbistustestid; Rediacc annab sihtkeskkonna, mitte testimist |
| | SIEM ja SOC artikli 23 jaoks; tasulistel pakettidel lisab Rediacc intsidendi ajajoone (voogude kirjed ja allkirjastatud etapiviisiliste aruannete mustandid on kavas), mitte operatiivset aruandluskihti |
| | IaaS-pakkuja; Rediacc töötab infrastruktuuril, mitte selle asemel |
| | Inimesed, kes programmi juhivad |

Maskeerimist ei asendata ka seal, kus meeskond vajab anonüümitud andmeid arendajatele väljaspool tootmise usalduspiiri: fork on tootmise koopia koos tootmise andmetega. Ostja, kes järeldab, et Rediacc asendab GRC platvormi, valmistab audiitorile pettumuse; need kaks teevad erinevat tööd.

## Järgmine samm

Loetlege eelmise aasta kolm suurimat turva- ja infrastruktuuri kulurida, paigutage need ülaltoodud viie kategooria alla ja kontrollige, milliseid andmetasandi omadest kataksid [Varundamine ja taastamine](/et/docs/backup-restore) ning [Ristivarunduse strateegia](/et/docs/cross-backup). Ärilised tingimused on lehel [Tellimus ja litsentsid](/et/docs/subscription-licensing).
