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
sourceHash: "3d13867263b71051"
sourceCommit: "fbaba986ab16064d5a009ec985e70b8ca47ba65d"
---

# Turvanõuanded: kontrollid ja parandused

Ohustatuse kontroll ütleb, kas hoidla on mõjutatud. Allolevad strateegiad on mõjutatud hoidla jaoks määratletud parandused, igaühel on andmekadu nimetatud. Küsimuskaart, mis neid agendis pakub, ja meeskonna administraatori heakskiit parandusele ([Turvanõuanded](/et/docs/security-advisories#approvals)) on planeeritud ning veel ühendamata: täna viiakse strateegia ellu käskudega `rdc`, mida see nimetab.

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
| Paranda hargnemisel, seejärel edenda | Hargnemine edendatakse ja vanad andmed jäävad varukoopia hargnemisena | Kirjutused hargnemise ja edenduse vahel |
| Edenda kirjutuskülmutusega | Kirjutused külmutatakse, viimane hargnemine parandatakse ja edendatakse, seejärel kirjutused jätkuvad | Puudub. Seisak võrdub külmutusega |
| Edenda järelejõudmisega | Muudatused alates hargnemisest liidetakse enne edendust | Võimalik, sest liitmine töötab failidel. Mitte andmebaasiköitega hoidlatele; seda ei jõusta veel miski |
| Sinine-roheline marsruudi vahetusega | Liiklus lülitub parandatud hargnemisele ja saab kohe tagasi lülituda | Kirjutused, mida hargnemine ei näinud |
| Kanaar | Kaalutud osa liiklusest läheb esmalt parandatud tõmmisele. Ainult klastri hoidlad | Puudub |
| Esmalt varukoopia | Tee varukoopia, rakenda kohapeal, ebaõnnestumisel taasta | Taastamine kaotab hilisemad kirjutused |
| Leevenda ilma uuenduseta | Seadistuse muudatus eemaldab päästiku | Saadavus, mitte andmed |
| Jäta vahele, lükka edasi või aktsepteeri risk | Juhtumi olek muutub koos põhjendusega | Puudub |

## Enne proovihargnemist

Planeeritud: agent esitab enne harjutushargnemist kaks küsimust, soovitab kõige kitsama valiku ja näitab oma paranduse viipa vestluses kirjutuskaitstuna kui „Prompt from Rediacc, revision N“. Seni seatakse mõlemad käsitsi:

1. Hargnemise **võrgust väljuv liiklus**: uus hargnemine saab väärtuse `registry`, nii et hargnemine ise ei pääse millegi välise juurde ja ainult selle Dockeri deemon laadib kujutisi alla. Hargnemine ise saab siiski lahendada nimesid oma masina nimeserverite kaudu ja `none` lõpetab ka selle. `rdc repo policy set <fork> --egress` seab väärtuseks `none`, `registry`, `open` või hostide loendi (hargnemine pääseb loetletud hostidele), vt [Hargnemise väljuv liiklus](/et/docs/repositories-limits#fork-egress).
2. **Andmete haakimine**: `rdc repo fork --read-only` käivitab hargnemise konteinerid selle andmete kirjutuskaitstud vaates.

## Valik

- Eelista harjutust, kui hoidlas on andmeid, mida ei saa uuesti ehitada.
- Kasuta kirjutuskülmutust, kui ühtegi kirjutust ei tohi kaotada ja lühike seisak on vastuvõetav.
- Kasuta leevendust, kui parandatud versiooni veel pole.

## Seotud

- [Turvanõuanded](/et/docs/security-advisories)
- [Hargnemised](/et/docs/repositories)
- [Varundamine ja taastamine](/et/docs/backup-restore)
