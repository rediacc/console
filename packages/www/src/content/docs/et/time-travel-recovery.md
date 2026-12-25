---
title: Ajarändel põhinev taastamine
description: "Taasta nädalate eest kustutatud andmed hoidla hetktõmmistest, isegi kui tavapärased varukoopiad on sellest ajast juba edasi liikunud."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: et
sourceHash: "e627d20115d988d3"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **Kui teised kaotavad andmed igaveseks, saad sina ajas tagasi rännata.**

**Märkus:** See on **kasutusjuhtumi näide**, mis näitab, kuidas Rediacc seda tüüpi probleeme lahendab. Rediacc on idufirma. Need on realistlikud stsenaariumid, mille jaoks toode on loodud, mitte lõpetatud juhtumiuuringud.

**Kriisistsenaarium:** Uus töötaja **kustutas kogemata** kriitilised read otseandmebaasist 3 nädalat tagasi. Varundussüsteem hoiab alles ainult 2 nädala ajalugu. Tavapärases seadistuses on need andmed kadunud.

## Probleem

Mehmet haldab suure e-kaubanduse platvormi andmebaasi. Ühel hommikul hakkavad kliendid kaebama, et varasemad tellimuste kirjed **ei ole enam nähtavad**. Ta uurib asja. Äsja tööle võetud insener oli **kogemata kustutanud** kriitilised read otseandmebaasist 3 nädalat tagasi, **ühendudes otseandmebaasiga testikeskkonna asemel**. Klassikaline viga, mida iga andmebaasiadministraator on kas ise teinud või nooremalt töötajalt näinud.

**Olemasolev varundussüsteem:**
* Täisvarukoopiad tehakse kord nädalas
* **Inkrementaalsed varukoopiad** salvestatakse iga päev

**Dilemma:** kustutamine toimus **enne vanimat veel alles olevat varukoopiat**, seega pole kadunud andmeid üheski varukoopiafailis. Igapäevased varukoopiad sisaldavad **ainult viimase 2 nädala muudatusi**, seega **kustutatud ridu ei saa taastada**.

## Kriisi mõju

Kadunud andmete tõttu:
* Ettevõte **ei saa oma klientide hüvitistaotlusi töödelda**
* Maksesüsteemis tekivad ebajärjepidevused
* Kaebused levivad kiiresti sotsiaalmeedias

**Tulemused:**
* Klienditeenindusmeeskond on **tugeva surve all**
* Organisatsiooni maine **kahjustub kiiresti**
* Käsitsi andmetaaste toob tagasi **ainult osa andmetest**

**Lisakomistuskivi:**
* Salvestuskulude vähendamiseks hoiab organisatsioon alles **ainult viimase 2 nädala varukoopiad**
* Kustutatud andmed ei ole **hiljutistes varukoopiates**

## Rediacc lahendus

Siin on ajamasina lahendus, mille Mehmet Rediacciga üles ehitab:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Hetktõmmised**
* Varundusstrateegia teeb hoidlast iga tund hetktõmmise ja säilituspoliitika hoiab hetktõmmiseid alles kauem kui 3 nädalat
* Need hetktõmmised katavad ka hetki vahetult enne andmete kustutamist

### 2. **Ajas tagasi minek**
* Mehmet valib käsuga `rdc backup restore --at` hetke vahetult enne kustutamist
* 3 nädala tagune hetktõmmis taastatakse uue nimega töötava andmebaasi kõrvale. Kestus sõltub selle suurusest

### 3. **Täielik taastamine**
* Taastatud koopias on kustutatud read alles. Mehmet kopeerib need tagasi töötavasse andmebaasi
* Taastamine ei too tagasi Rediaccis hoitud saladusi. Mehmet seab koopiale vajalikud uuesti käsuga `rdc repo secret set`

## Tulemus

* Kustutatud read on **tagasi töötavas andmebaasis**
* Töötav andmebaas **töötas taastamise ajal edasi**
* Iga tunnine hetktõmmis salvestas **ainult muutunud andmed**
