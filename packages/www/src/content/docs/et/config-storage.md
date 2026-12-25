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
sourceHash: "1ee5ff3f323743c4"
sourceCommit: "54c48390a714896a893c354c92b43da3be27837f"
---

# Konfiguratsioonisalv

Konfiguratsioonisalv hoiab organisatsiooni CLI konfiguratsioonid seadmete ja meeskonnaliikmete vahel sünkroonis. Konfiguratsioonid krüptitakse seadmes enne üleslaadimist, seega salvestab server ainult šifritesti ega hoia kunagi võtit, mis ühe avaks. Leht [Turvalisus](/et/docs/config-storage-security) ütleb, mille eest see kaitseb ja mille eest mitte.

## Kuidas see töötab

- **Organisatsiooni võti.** Vaikimisi krüptib üks võti kõigi meeskondade konfiguratsioonid. Igal liikmel on pitseeritud koopia.
- **Avamise viisid.** Avamisvõti, mis on seifi avav pääsuvõti, või taastekood. Kumbki neist avab konfiguratsiooni.
- **Kinnitusvõtmed.** Mis tahes pääsuvõti. See allkirjastab ohtlikke käske ega ava kunagi konfiguratsiooni.

Avamine on seadmepõhine. Pärast ühte avamist ei vaja igapäevane CLI töö pääsuvõtme puudutust.

## Seadistamine

Eeltingimused: kaheastmeline autentimine kontol, PRF-toega pääsuvõtme pakkuja (või telefon QR-i kaudu) ning Chrome 133+, Edge 133+, Firefox 130+ või Safari 17+.

1. Ava portaali seadetes **Seif** ja klõpsa **Seadista seif**.
2. Registreeri avamisvõti ja klõpsa **Loo konfiguratsioonihoidla**.
3. Salvesta **taastekomplekt**. Seadistus ei lõpe ilma selleta.
4. Lisa teine avamisvõti, et ühe seadme kaotamine ei tähendaks väljalukustust.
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

- **Toast.** Lukustamata portaal laadib uuema versiooni ise ja näitab toasti nagu `v43 by <name>, 2 min ago: machines/x changed`, kus on kaks esimest muudetud teed ja ülejäänute arv.
- **Lukus.** Lukustatud portaal ei laadi midagi ja näitab teadet `Config changed (v43 by <name>). Unlock to load.`, üks kord versiooni kohta.
- **Redaktori liitmine.** Konfiguratsiooniredaktor ei kirjuta kunagi salvestamata muudatusi üle. See näitab bännerit, et uuem versioon on olemas, ja liidab salvestamisel: eri väljade muudatused ühendatakse ning mõlemal poolel muudetud väli kuvatakse loendis, et iga rida saaks säilitada oma muudatuse või võtta teise versiooni. Salvestamine jääb keelatuks, kuni iga rida on valitud ja tulemus läbib skeemikontrolli.
- **CLI.** `rdc vault status` näitab vahemällu salvestatud versiooni ja serveri versiooni koos autori ja ajaga. Võrguühenduseta prindib see `serverVersion: unknown`. Push, mis on pärast kolme katset ikka konfliktis, nimetab serveri versiooni ja autori ning viitab käsule `rdc vault refresh`.

## Meeskondade eraldamine

Üleminek igale tiimile oma seifile pole selles versioonis saadaval.

Organisatsiooni omanik saab anda igale meeskonnale oma konfiguratsioonisalve ja võtme. Omanik kinnitab pääsuvõtmega ja hoiab lehte avatuna, kuni brauser viib iga meeskonna konfiguratsioonide kõik salvestatud versioonid selle meeskonna uue võtme alla. Lõpus kuvatakse üks kord taastekomplekt, mis avab iga uue salve. Kes hoidis organisatsiooni võtit enne muutust, see jääb sellele alles, mistõttu juba kogutu jääb loetavaks; eraldamine kaitseb seda, mis kirjutatakse pärast seda.

## Veel pole saadaval

Teise vaikekonfiguratsiooni valimine portaalist pole veel saadaval. Kuni meeskondade eraldamine pole sisse lülitatud, jagavad kõigi meeskondade konfiguratsioonid ühte organisatsiooni võtit ja meeskonnapõhine ulatus on serveripoolne ligipääsukontroll, mitte krüptograafiline eraldatus.

## Seotud

- [Võtmed ja taaste](/et/docs/config-storage-keys), pääsuvõtmed, taastekomplekt, liikmed ja võtmevahetus
- [Registreerimine ja sünkroonimine](/et/docs/config-storage-sync), peata registreerimine, võrguühenduseta lugemised, versioonid
- [Turvalisus](/et/docs/config-storage-security), kaitse, piirangud ja tõrkeotsing
- [Turvamudel](/et/docs/security-model), kes mida näha saab
- [Veebikonsool](/et/docs/web-console), avamine brauseris
