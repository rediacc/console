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
sourceHash: "daf20c1e0a4bccaf"
sourceCommit: "47659c6c80c69b7d26dbb7e2e50c4ee974a79f8a"
---

# Konfiguratsioonisalv

Konfiguratsioonisalv hoiab organisatsiooni CLI konfiguratsioonid seadmete ja meeskonnaliikmete vahel sünkroonis. Konfiguratsioonid krüptitakse seadmes enne üleslaadimist, seega salvestab server ainult šifritesti ega hoia kunagi võtit, mis ühe avaks. Leht [Turvalisus](/et/docs/config-storage-security) ütleb, mille eest see kaitseb ja mille eest mitte.

## Kuidas see töötab

- **Organisatsiooni võti.** Üks võti krüptib kõigi meeskondade konfiguratsioonid. Igal liikmel on pitseeritud koopia.
- **Avamisvõtmed.** PRF-passkey või taastekood. Iga üks avab konfiguratsiooni.
- **Kinnitusvõtmed.** Mis tahes passkey. See allkirjastab ohtlikke käske ega ava kunagi konfiguratsiooni.

Avamine on seadmepõhine. Pärast ühte avamist ei vaja igapäevane CLI töö passkey puudutust.

## Seadistamine

Eeltingimused: kaheastmeline autentimine kontol, PRF-toega passkey pakkuja (või telefon QR-i kaudu) ning Chrome 133+, Edge 133+, Firefox 130+ või Safari 17+.

1. Ava portaali külgribal **Config Storage** ja klõpsa **Set Up Config Storage**.
2. Registreeri avamisvõti ja klõpsa **Create config store**.
3. Salvesta **taastekomplekt**. Seadistus ei lõpe ilma selleta.
4. Lisa teine avamisvõti, et ühe seadme kaotamine ei tähendaks väljalukustust.
5. Ühenda CLI:

```bash
rdc vault enable
```

Käsk prindib lingi ja sidumiskoodi. Ava link brauseris, mis on sisse logitud samale kontole, kinnita kood ja ava. Üksikasjad on lehel [Registreerimine ja sünkroonimine](/et/docs/config-storage-sync).

## Avamisvõtmed ja kinnitusvõtmed

Vaikimisi teeb üks passkey mõlemat tööd, kui see saab avada. Liige või kogu organisatsioon võib nõuda eraldi kinnitusvõtit. Passkey ühilduvus ja taastekomplekt on lehel [Võtmed ja taaste](/et/docs/config-storage-keys).

## Kinnitused

Ohtlik käsk muudab või kustutab andmeid masinas või hoidlas.

- **Ohutu režiim (vaikimisi).** Iga ohtlik käsk küsib ühte kinnitusvõtme puudutust, mis kehtib selle käsu jaoks üks kord.
- **Dangerously allow.** Vaikimisi väljas. Omanik või administraator lubab selle organisatsioonile ja seejärel lülitab liige selle sisse 15 minutiks kuni 8 tunniks. Bänner on näha kuni selle lõpuni.
- **Ei ole hõlmatud.** Grand-hoidlad ja terve hoidla kustutamised küsivad ka siis, kui Dangerously allow on sisse lülitatud, ning Dangerously allow ei hõlma käske, mida AI pakub.

## Konfiguratsioonid meeskonna kohta

Organisatsiooni säte otsustab, mitu konfiguratsiooni meeskond hoida tohib. Omanik või administraator muudab seda konfiguratsioonisalve lehel pärast oma identiteedi kinnitamist.

| Säte | Käitumine |
|---|---|
| **One** (vaikimisi) | Iga meeskond hoiab ühte konfiguratsiooni. |
| **Several** | Meeskond võib hoida rohkem kui ühte. |

- Organisatsioonid, kus meeskonnal oli juba mitu konfiguratsiooni, algavad režiimil **Several**. Tagasi režiimile **One** lülitamisest keeldutakse, kuni mõni meeskond hoiab rohkem kui ühte.
- Meeskonna esimene konfiguratsioon on selle **vaikimisi** konfiguratsioon ja konsool avab selle. Vaikimisi konfiguratsiooni kustutamine edendab meeskonna vanima järelejäänud konfiguratsiooni.
- Režiimis **One** pakub `rdc vault enable` meeskonnal, kellel on juba konfiguratsioon, sellega ühendamist. Terminalita väljub see veaga, mis nimetab konfiguratsiooni ID. Käivita uuesti lipuga `--config-id <id>`, et ühendada.

## Konfiguratsioonide nimetamine

Konfiguratsioonil võib olla nimi, näiteks `prod-eu`. Nimi krüptitakse brauseris või CLI-s enne üleslaadimist, nii et server salvestab ainult šifreeritud teksti ega loe nime kunagi. Nimed on meeskonna piires unikaalsed, neid võrreldakse tõstutundlikkuse ja üleliigsete tühikuteta ning need on 1 kuni 64 märki pikad. Nimeta konfiguratsioon näitab oma lühikest ID-d.

```bash
rdc vault enable --name prod-eu
```

- **Olemasolev nimi.** CLI ühendub selle nimega meeskonna konfiguratsiooniga ilma küsimata.
- **Uus nimi.** CLI loob selle nimega konfiguratsiooni.
- **Hõivatud nimi.** Käsk väljub ja nimetab olemasoleva konfiguratsiooni ID. Vali teine nimi või ühendamiseks anna `--config-id <id>`.
- **Vaikimisi.** Ilma liputa `--name` kasutatakse kohaliku konfiguratsiooni nime.

Portaalis annab **Name it** nimetule konfiguratsioonile nime ja ümbernimetamine muudab seda. Võtmevahetus krüpteerib iga nime uuesti.

## Teiste liikmete muudatused

Kui teine liige teeb pushi, saab portaal uuest versioonist teada viie minuti jooksul või fookusesse naastes kohe ning iga lugeja näeb, kes selle kirjutas.

- **Toast.** Lukustamata portaal laadib uuema versiooni ise ja näitab toasti nagu `v43 by <name>, 2 min ago: machines/x changed`, kus on kaks esimest muudetud teed ja ülejäänute arv.
- **Lukus.** Lukustatud portaal ei laadi midagi ja näitab teadet `Config changed (v43 by <name>). Unlock to load.`, üks kord versiooni kohta.
- **Redaktori liitmine.** Konfiguratsiooniredaktor ei kirjuta kunagi salvestamata muudatusi üle. See näitab bännerit, et uuem versioon on olemas, ja liidab salvestamisel: eri väljade muudatused ühendatakse ning mõlemal poolel muudetud väli kuvatakse loendis, et iga rida saaks säilitada oma muudatuse või võtta teise versiooni. Salvestamine jääb keelatuks, kuni iga rida on valitud ja tulemus läbib skeemikontrolli.
- **CLI.** `rdc vault status` näitab vahemällu salvestatud versiooni ja serveri versiooni koos autori ja ajaga. Võrguühenduseta prindib see `serverVersion: unknown`. Push, mis on pärast kolme katset ikka konfliktis, nimetab serveri versiooni ja autori ning viitab käsule `rdc vault refresh`.

## Meeskondade eraldamine

Organisatsiooni omanik saab anda igale meeskonnale oma konfiguratsioonisalve ja võtme. Omanik kinnitab passkey'ga ja hoiab lehte avatuna, kuni brauser viib iga meeskonna konfiguratsioonide kõik salvestatud versioonid selle meeskonna uue võtme alla. Lõpus kuvatakse üks kord taastekomplekt, mis avab iga uue salve. Kes hoidis organisatsiooni võtit enne muutust, see jääb sellele alles, mistõttu juba kogutu jääb loetavaks; eraldamine kaitseb seda, mis kirjutatakse pärast seda.

## Veel pole saadaval

Teise vaikekonfiguratsiooni valimine portaalist pole veel saadaval. Kuni meeskondade eraldamine pole sisse lülitatud, jagavad kõigi meeskondade konfiguratsioonid ühte organisatsiooni võtit ja meeskonnapõhine ulatus on serveripoolne ligipääsukontroll, mitte krüptograafiline eraldatus.

## Seotud

- [Võtmed ja taaste](/et/docs/config-storage-keys), passkey'd, taastekomplekt, liikmed ja võtmevahetus
- [Registreerimine ja sünkroonimine](/et/docs/config-storage-sync), peata registreerimine, võrguühenduseta lugemised, versioonid
- [Turvalisus](/et/docs/config-storage-security), kaitse, piirangud ja tõrkeotsing
- [Turvamudel](/et/docs/security-model), kes mida näha saab
- [Veebikonsool](/et/docs/web-console), avamine brauseris
