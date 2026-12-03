---
title: "Turvanõuanded: kontrollid ja parandused"
description: "Ohustatuse kontroll ja parandusstrateegiad, mida agent mõjutatud hoidlale pakub, mida kumbki andmetega teeb ja küsimused enne proovihargnemist."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: et
sourceHash: "66174d75f0915d59"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Turvanõuanded: kontrollid ja parandused

Ohustatuse kontroll ütleb, kas hoidla on mõjutatud. Kui on, pakub agent sobivaid strateegiaid, soovitatav esimesena, ühe küsimuskaardina koos väljaga oma vastuse jaoks. Andmekadu on igal valikul välja öeldud. Kaardile vastab meeskonna administraator ([Turvanõuanded](/et/docs/security-advisories#approvals)).

## Ohustatuse kontroll

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Kontroll käivitab nõuande sondi konteinerite vastu, ilma mudelikutseta. Sond loeb versiooni, keskkonnaväärtust, seadistuse vastet või konteineri ohustatust, kasutades ainult lubatud loendi binaarfaile, ja selle allkiri kontrollitakse esmalt. Iga konteiner saab ühe otsuse.

| Otsus | Tähendus |
|---|---|
| Exposed | Mõjutatud ja kättesaadav |
| Vulnerable, unreachable | Mõjutatud, kuid kättesaamatu |
| Unaffected | Mõjutamata |
| Unknown | Ei õnnestunud lugeda; ei loeta kunagi ohutuks |

Käsk väljub koodiga `1`, kui hoidlat ei õnnestunud lugeda.

## Strateegiad

| Strateegia | Mis juhtub | Andmekadu |
|---|---|---|
| Harjuta hargnemisel, seejärel rakenda kohapeal | Parandus töötab esmalt hargnemisel, seejärel hoidlal pärast hetktõmmist. Soovitatav | Edu korral puudub. Tagasipööramine kaotab hilisemad kirjutused |
| Kohapeal hetktõmmisega | Hetktõmmis, rakenda, kontrolli. Paiga tasemel uuenduste jaoks | Tagasipööramine kaotab hilisemad kirjutused |
| Paranda hargnemisel, seejärel edenda | Hargnemine edendatakse ja vanad andmed jäävad varukoopia hargnemisena | Kirjutused hargnemise ja edenduse vahel. Kaart nimetab lünga minutites |
| Edenda kirjutuskülmutusega | Kirjutused külmutatakse, viimane hargnemine parandatakse ja edendatakse, seejärel kirjutused jätkuvad | Puudub. Seisak võrdub külmutusega |
| Edenda järelejõudmisega | Muudatused alates hargnemisest liidetakse enne edendust | Võimalik, sest liitmine töötab failidel. Andmebaasiköitega hoidlatel väljas |
| Sinine-roheline marsruudi vahetusega | Liiklus lülitub parandatud hargnemisele ja saab kohe tagasi lülituda | Kirjutused, mida hargnemine ei näinud |
| Kanaar | Kaalutud osa liiklusest läheb esmalt parandatud tõmmisele. Ainult klastri hoidlad | Puudub |
| Esmalt varukoopia | Tee varukoopia, rakenda kohapeal, ebaõnnestumisel taasta | Taastamine kaotab hilisemad kirjutused |
| Leevenda ilma uuenduseta | Seadistuse muudatus eemaldab päästiku | Saadavus, mitte andmed |
| Jäta vahele, lükka edasi või aktsepteeri risk | Juhtumi olek muutub koos põhjendusega | Puudub |

## Enne proovihargnemist

Agent esitab kaks küsimust ja soovitab kõige kitsama valiku:

1. Hargnemise **võrgust väljuv liiklus**: ainult register, register pluss loetletud hostid, avatud internet või puudub.
2. **Andmete haakimine**: kas hargnemise andmed haagitakse kirjutuskaitstuna.

Peamine paranduse viip ilmub vestluses kirjutuskaitstuna kui „Prompt from Rediacc, revision N“.

## Valik

- Eelista harjutust, kui hoidlas on andmeid, mida ei saa uuesti ehitada.
- Kasuta kirjutuskülmutust, kui ühtegi kirjutust ei tohi kaotada ja lühike seisak on vastuvõetav.
- Kasuta leevendust, kui parandatud versiooni veel pole.

## Seotud

- [Turvanõuanded](/et/docs/security-advisories)
- [Hargnemised](/et/docs/repositories)
- [Varundamine ja taastamine](/et/docs/backup-restore)
