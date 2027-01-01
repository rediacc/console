---
title: Konfiguratsioonisalv
description: Krüptitud CLI konfiguratsiooni sünkroonimine seadmete ja meeskonnaliikmete vahel avamisvõtmete, kinnituste ja meeskonnapõhiste konfiguratsioonidega
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: et
sourceHash: "3e4b39aca00657ee"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Konfiguratsioonisalv

Konfiguratsioonisalv hoiab organisatsiooni CLI konfiguratsioonid seadmete ja meeskonnaliikmete vahel sünkroonis. Konfiguratsioonid krüptitakse seadmes enne üleslaadimist, seega salvestab server ainult šifritesti ega hoia kunagi võtit, mis ühe avaks. Leht [Turvalisus](/et/docs/config-storage-security) ütleb, mille eest see kaitseb ja mille eest mitte.

## Kuidas see töötab

- **Organisatsiooni võti.** Üks võti krüptib kõigi meeskondade konfiguratsioonid, kui [meeskondade eraldamine](#team-isolation) pole sisse lülitatud. Igal liikmel on pitseeritud koopia.
- **Avamise viisid.** Avamisvõti, mis on seifi avav pääsuvõti, või taastekood. Kumbki neist avab konfiguratsiooni.
- **Kinnitusvõtmed.** Mis tahes pääsuvõti. See allkirjastab ohtlikke käske ega ava kunagi konfiguratsiooni.

Avamine on seadmepõhine. Pärast ühte avamist ei vaja igapäevane CLI töö pääsuvõtme puudutust.

## Seadistamine

Eeltingimused: kaheastmeline autentimine kontol, PRF-toega pääsuvõtme pakkuja (või telefon QR-i kaudu) ning Chrome 133+, Edge 133+, Firefox 130+ või Safari 17+.

1. Ava portaali seadetes **Seif** ja klõpsa **Seadista seif**.
2. Registreeri avamisvõti ja klõpsa **Loo konfiguratsioonihoidla**.
3. Salvesta **taastekomplekt**. Seadistus ei lõpe ilma selleta.
4. Lisa teise seadmesse eraldi kinnitusvõti, et kinnitused toimiksid ka siis, kui üks seade kaob.
5. Ühenda CLI:

```bash
rdc vault enable
```

Käsk prindib lingi ja sidumiskoodi. Ava link brauseris, mis on sisse logitud samale kontole, kinnita kood ja ava. Üksikasjad on lehel [Registreerimine ja sünkroonimine](/et/docs/config-storage-sync).

## Avamisvõtmed ja kinnitusvõtmed

Vaikimisi teeb üks pääsuvõti mõlemat tööd, kui see saab avada. Liige või kogu organisatsioon võib nõuda eraldi kinnitusvõtit. Pääsuvõtmete ühilduvus ja taastekomplekt on lehel [Võtmed ja taaste](/et/docs/config-storage-keys).

## Kinnitused

Ohtlik käsk muudab või kustutab andmeid masinas või hoidlas.

- **Ohutu režiim (vaikimisi).** Iga ohtlik käsk küsib ühte kinnitusvõtme puudutust, mis kehtib selle käsu jaoks üks kord.
- **Ohtlik lubamine.** Vaikimisi väljas. Omanik või administraator lubab selle organisatsioonile ja seejärel lülitab liige selle sisse 15 minutiks kuni 8 tunniks. Bänner on näha kuni selle lõpuni.
- **Ei ole hõlmatud.** Grand-hoidlad ja terve hoidla kustutamised küsivad ka siis, kui Ohtlik lubamine on sisse lülitatud, ning Ohtlik lubamine ei hõlma käske, mida AI pakub. Tehisintellekt küsib sinult enne mõnda sammu, teised sammud võivad käivituda ilma küsimata.

## Konfiguratsioonid meeskonna kohta

Organisatsiooni säte otsustab, mitu konfiguratsiooni meeskond hoida tohib. Omanik või administraator muudab seda lehel Seif pärast oma identiteedi kinnitamist.

| Säte | Käitumine |
|---|---|
| **Üks** (vaikimisi) | Iga meeskond hoiab ühte konfiguratsiooni. |
| **Mitu** | Meeskond võib hoida rohkem kui ühte. |

- Organisatsioonid, kus meeskonnal oli juba mitu konfiguratsiooni, algavad režiimil **Mitu**. Tagasi režiimile **Üks** lülitamisest keeldutakse, kuni mõni meeskond hoiab rohkem kui ühte.
- Meeskonna esimene konfiguratsioon on selle **vaikimisi** konfiguratsioon ja konsool avab selle. Vaikimisi konfiguratsiooni kustutamine edendab meeskonna vanima järelejäänud konfiguratsiooni.
- Režiimis **Üks** pakub `rdc vault enable` meeskonnal, kellel on juba konfiguratsioon, sellega ühendamist. Terminalita väljub see veaga, mis nimetab konfiguratsiooni ID. Käivita uuesti lipuga `--config-id <id>`, et ühendada.

## Konfiguratsioonide nimetamine

Konfiguratsioonil võib olla nimi, näiteks `prod-eu`. Nimi krüptitakse brauseris või CLI-s enne üleslaadimist, nii et server salvestab ainult šifreeritud teksti ega loe nime kunagi. Nimed on meeskonna piires unikaalsed, neid võrreldakse tõstutundlikkuse ja üleliigsete tühikuteta ning need on 1 kuni 64 märki pikad. Nimeta konfiguratsioon näitab oma lühikest ID-d.

```bash
rdc vault enable --name prod-eu
```

- **Olemasolev nimi.** CLI ühendub selle nimega meeskonna konfiguratsiooniga ilma küsimata.
- **Uus nimi.** CLI loob selle nimega konfiguratsiooni.
- **Hõivatud nimi.** Käsk väljub ja nimetab olemasoleva konfiguratsiooni ID. Vali teine nimi või ühendamiseks anna `--config-id <id>`.
- **Vaikimisi.** Ilma liputa `--name` kasutatakse kohaliku konfiguratsiooni nime.

Portaalis annab **Pane nimi** nimetule konfiguratsioonile nime ja ümbernimetamine muudab seda. Võtmevahetus krüpteerib iga nime uuesti.

## Teiste liikmete muudatused

Kui teine liige teeb pushi, saab portaal uuest versioonist teada viie minuti jooksul või fookusesse naastes kohe ning iga lugeja näeb, kes selle kirjutas.

- **Toast.** Lukustamata portaal laadib uuema versiooni ise ja näitab toasti nagu `v43 by <name>, 2 min ago: machines/x changed`, kus on kaks esimest muudetud teed ja ülejäänute arv. Inimese enda muudatus, mis on tehtud teises arvutis või CLI kaudu, kuvatakse kujul `v43 by you, outside this tab`. Kui nimi pole teada, kuvatakse `a member of the organization`.
- **Lukus.** Lukustatud portaal ei laadi midagi ja näitab teadet `Config changed (v43 by <name>). Unlock to load.`, üks kord versiooni kohta, samade sõnadega ka inimese enda muudatuse puhul.
- **Redaktori liitmine.** Konfiguratsiooniredaktor ei kirjuta kunagi salvestamata muudatusi üle. See näitab bännerit, et uuem versioon on olemas, ja liidab salvestamisel: eri väljade muudatused ühendatakse ning mõlemal poolel muudetud väli kuvatakse loendis, et iga rida saaks säilitada oma muudatuse või võtta teise versiooni. Salvestamine jääb keelatuks, kuni iga rida on valitud ja tulemus läbib skeemikontrolli.
- **CLI.** `rdc vault status` näitab vahemällu salvestatud versiooni ja serveri versiooni koos autori ja ajaga. Võrguühenduseta prindib see `serverVersion: unknown`. Push, mis on pärast kolme katset ikka konfliktis, nimetab serveri versiooni ja autori ning viitab käsule `rdc vault refresh`.

## Meeskondade eraldamine

Vaikimisi jagavad kõigi meeskondade konfiguratsioonid ühte organisatsiooni võtit ja server otsustab, kes millist meeskonda loeb. Kui meeskondade eraldamine on sees, on igal meeskonnal oma konfiguratsioonisalv ja oma võti, seega ühe meeskonna liikmel pole ühtegi võtit teise meeskonna konfiguratsioonide jaoks.

Organisatsiooni üleminek ühele salvele meeskonna kohta pole selles versioonis saadaval. Varem üle läinud organisatsioon säilitab oma meeskondade salved ja saab tagasi minna.

### Mida liikmed näevad

- **Portaal.** Järgmine avamine avab liikme meeskondade salved. Kui liige avab salve esimest korda, küsib portaal selle seifi koodi, mille omanik või administraator loeb ette kõne ajal või kohapeal.
- **CLI.** Esimene käsk pärast muudatust teatab, et konfiguratsioon on teisaldatud. Kui seadmel on juba juurdepääs meeskonna salvele, piisab käsu uuesti käivitamisest. Muul juhul näitab teade käivitatavat käsku `rdc vault enable`.

### Väljalülitamine

Seda saab teha ainult omanik, portaalis aadressil `/account/config-storage/isolation` nupuga **Lülita meeskondade eraldamine välja**. Brauser teisaldab iga salvestatud versiooni tagasi organisatsiooni salve ja kustutab meeskondade salved. Kõigepealt sisestab omanik iga liikme koodi, kellel oli ainult meeskonna salv. Seejärel näitab leht linki, millega need liikmed avavad organisatsiooni salve.

Meeskondade konfiguratsioonid on kuni teisaldamise lõpuni kirjutuskaitstud. Kui vaheleht suletakse, tuleb leht uuesti avada: see jätkab allesjäänud meeskondadega.

### Mida see ei kaitse

- **Varasemad koopiad.** Kellel oli enne muudatust organisatsiooni võti, saab endiselt avada enne seda tehtud koopiaid, näiteks võrguühenduseta vahemälu või varukoopiat. Eraldamine kaitseb seda, mis kirjutatakse pärast seda.
- **Organisatsiooni tasandi konfiguratsioon.** See pole eraldatud, seega saladus, mida üks meeskond näha ei tohi, sinna ei kuulu.
- **Omanikud ja administraatorid.** Nad saavad avada iga meeskonna salve.
- **Vaenulik server.** See edastab portaali koodi, seega võiks see lugeda, mida brauser dekrüpteerib.

Pärast muudatust tuleb [organisatsiooni võti välja vahetada](/et/docs/config-storage-keys#change-the-organization-key), et endiste liikmete vana võti ei avaks enam organisatsiooni tasandi konfiguratsiooni.

## Veel pole saadaval

- Teise vaikekonfiguratsiooni valimine portaalist.
- Organisatsiooni üleminek ühele konfiguratsioonisalvele meeskonna kohta.

## Seotud

- [Võtmed ja taaste](/et/docs/config-storage-keys), pääsuvõtmed, taastekomplekt, liikmed ja võtmevahetus
- [Registreerimine ja sünkroonimine](/et/docs/config-storage-sync), peata registreerimine, võrguühenduseta lugemised, versioonid
- [Turvalisus](/et/docs/config-storage-security), kaitse, piirangud ja tõrkeotsing
- [Turvamudel](/et/docs/security-model), kes mida näha saab
- [Veebikonsool](/et/docs/web-console), avamine brauseris
