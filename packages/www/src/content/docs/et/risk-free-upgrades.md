---
title: Riskivabad täiendused
description: "Testi andmebaasi täiendusi riskita hetkeliste hargnemiste, ajastatud varukoopiate ja edenduse abil."
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: et
sourceHash: "723b6fe2c2aba9e6"
sourceCommit: "b8478c7ce6539c18f938db5312fe5a9b54b45ea7"
---

> **Testi kõike. Riskita midagi. Värskendu enesekindlalt.**

Kiire märkus: Rediaccil ei ole veel kliente, kes kasutaksid seda tootmiskeskkonnas. See on kasutusalade näide, mis näitab, kuidas arhitektuuri see stsenaarium praktikas käsitletakse, mitte reaalsest juurutusest pärinev juhtum. Selline maht vajab Enterprise'i tellimust, mis seda lubab: ilma selleta mahutab rakendus kuni 1 TB.

**Kriisistsenarium:** Andmebaasi täienduse käigus esines **oodamatu viga**, mis ei võimaldanud tagasi vanade versioonile pöörduda ega jätkata uue versiooniga. Kliendid ei pääsenud süsteemidele ligi ja 5000+ töötajat ei saanud töötada. Ainus lahendus oli süsteemi täielik taastamine, mis nõudis tundide jagu inseneride tööd, kuigi ettevõte oli ühenduseta.

## Probleem

Mehmet haldab tootmisandmebaase, mida tema tiim ei saa lubada võrgust võtta. Täna on ta täiendamas **100 TB PostgreSQL andmebaasi versioonilt 13 versiooni 14**. Tema plaan:

1. **Varukoopia tegemine** → Siiski võtab varukoopia tegemine **mitme päeva aega** andmete suuruse tõttu
2. **Täienduse läbiviimine nädalavahetusel** → Osakondi teavitatakse ühenduseta jäämisest **laupäeval 01:00-05:00**

## Kriisi mõju

* **Oodamatu viga** esineb täienduse käigus
* Andmebaasi **ei saa tagasi vanade versioonile pöörduda ega jätkata uue versiooniga**
* Isegi välised tugitöötajad ei saa probleemi lahendada

**Mõjud:**
* Kliendid **ei pääse maksmis- ja tellimuste süsteemidele ligi**
* Organisatsiooni töötajad (**5000+ inimest**) ei saa töötada
* **Mainekahju** ja kasvavad kaebused algavad

**Ajutine lahendus:**
* Viimane varukoopia laaditakse **uuele serverile** → **Riistvara maksumus kahekordistub**
* Neljapäeva ja reede andmed on **ainult elussüsteemis**, seega tekib andmete kaotus
* **Kaks andmebaasi erinevate versioonidega** luuakse → Vastuolud kasvavad

## Rediacci lahendus

Siin näete, mis muutub Rediacciga:

![Risk-Free Upgrades](/img/risk-free-upgrades.svg)

### 1. **Hetkekloonimine**
* **100 TB andmebaasi klooni luuakse sekundites**
* Täienduse teste teostatakse **ilma elussüsteemi mõjutamata**

### 2. **Ajastatud varukoopiad**
* Igatunnine [varundusstrateegia](/et/docs/backup-restore-schedules) hoiab iga tunni kohta taastepunkti ja iga käivitus laadib üles ainult muutunud lahtrid
* Harjutuse ebaõnnestunud etappi korratakse värskelt hargnemiselt; varukoopiad on elussüsteemi taastepunktid, mitte ülevaade sellest, milline etapp ebaõnnestus

### 3. **Edendus**
* Kui täiendus hargnemisel ebaõnnestub, **ei mõjutata elussüsteemi**
* Kui see õnnestub, vahetab `rdc repo promote` hargnemise andmed elushoidla identiteedi alla ja jätab vanad andmed varukoopia hargnemisena, nii et selle hargnemise edendus pöörab muudatuse tagasi
* Edendus peatab vahetuseks mõlemad hoidlad ning kirjutused, mille elussüsteem pärast hargnemist vastu võttis, ei ole edendatud andmetes, kui täiendust ei korrata elushoidlal või kirjutusi enne ei külmutata (`rdc repo freeze`)

## Tulemus

**Aja ja kulude kokkuhoid:**
* Täielik koopia harjutamiseks valmis **sekunditega mitmepäevase varukoopia asemel**; 100 TB esimene varukoopia võtab endiselt nii kaua kui üleslaadimine

**Riskivaba täiendus:**
* Vead leiti esmalt hargnemisel, **enne kui töötavat süsteemi puudutati**

**Lühike, planeeritud seisak:**
* Ainus katkestus on edenduse peatamine ja vahetus, mitte nädalavahetuse aken
