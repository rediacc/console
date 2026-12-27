---
title: "CCPA-megfelelőség"
description: "Hogyan kezeli a Rediacc saját üzemeltetésű modellje a California Consumer Privacy Act fogyasztói adatvédelmi követelményeit."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: hu
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

A California Consumer Privacy Act (CCPA) kaliforniai állami törvény, amely jogokat ad a kaliforniai fogyasztóknak a személyes adataik felett, köztük a jogot annak megismerésére, hogy milyen adatokat gyűjtenek, a törlés jogát és az értékesítés megtiltásának jogát.

Forrás: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## A fogyasztói jogok megfeleltetése

A CCPA a személyes adatokkal kapcsolatos fogyasztói jogokra összpontosít. A Rediacc az Ön infrastruktúráján telepített, saját üzemeltetésű eszköz, nem olyan külső szolgáltatás, amely fogyasztói adatokat gyűjt vagy értékesít. Az alábbi táblázat azt mutatja, hogyan támogatja a Rediacc a szervezet megfelelését a CCPA egyes jogainál.

| CCPA-jog | Követelmény | A Rediacc képessége |
|-----------|-------------|-------------------|
| Megismerés joga (1798.100) | A gyűjtött adatok kategóriáinak és céljainak közlése | Az auditnaplók minden adatműveletet követnek. Saját üzemeltetés: a szervezet teljes rálátást tart meg arra, milyen adatok vannak az egyes adattárakban. |
| Törlés joga (1798.105) | A fogyasztó személyes adatainak törlése kérésre | Az `rdc repo delete` leállítja az alkalmazást, és legalább 7 nap után eltávolítja a titkosított kötetét. Ha e várakozás nélkül kell törölni, egy ember a `--now` kapcsolót adja meg terminálon. A törölt fork azonnal eltávolításra kerül. A [Törlés](/hu/docs/legal-gdpr#erasure) szakasz megnevezi azokat a másolatokat, amelyek megmaradnak, amíg nem kezelik őket. |
| Az értékesítés megtiltásának joga (1798.120) | Személyes adatok értékesítésének és megosztásának mellőzése | Az adattárak adatai az ügyfél kiszolgálóin maradnak. A Rediacc csak titkosított biztonsági mentésként kapja meg őket, ha az ügyfél a Rediacc üzemeltetett mentési tárhelyét használja, valamint abban a formában, amit az üzemeltetett parancsszolgáltatás és az AI-csevegés beolvas, ha az ügyfél használja őket. A Rediacc nem értékesít személyes adatot. A konfigurációtár a kliensoldalon titkosított, ezért a kiszolgálója nem tudja olvasni. |
| Adatbiztonság (1798.150) | Ésszerű biztonsági intézkedések | Adattáranként AES-256 titkosítás nyugalmi állapotban, hálózati elkülönítés, csak SSH-n keresztüli hozzáférés, elkülönített Docker-démonok, auditnaplózás. A konfigurációtár a kliensoldalon titkosított. |

## Szolgáltatói státusz

A Rediacc nem fér hozzá az ügyfél adattáraiban lévő fogyasztói adatokhoz, kivéve azt, amit [az üzemeltetett parancsszolgáltatás](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) és az AI-csevegés beolvas, amikor az ügyfél használja őket. A Rediaccot az ügyfél informatikai csapata üzemelteti az ügyfél saját infrastruktúráján. A Rediacc mint vállalat megkapja a fiókadatokat, a licencadatokat és a telemetriát, ahogy az [Adatkezelési tájékoztató](/hu/privacy-policy) leírja, valamint a titkosított konfigurációkat és biztonsági mentéseket, ha az ügyfél az üzemeltetett tárhelyet használja. Ebből következik:

- Az üzemeltetett parancsszolgáltatás és az AI-csevegés nélkül a Rediacc nem dolgozza fel az ügyfél gépein lévő adattárak adatait
- Az üzemeltetett szolgáltatásokra, például a konfiguráció- és mentési tárhelyre, az üzemeltetett parancsszolgáltatásra és az AI-csevegésre az [Adatfeldolgozási megállapodás](/hu/data-processing-agreement) vonatkozik
- A CCPA szerinti kötelezettségei a szervezet és a fogyasztói között állnak fenn

## Adatleltár

Minden Rediacc-adattár önálló, titkosított adategység egyedi GUID azonosítóval. Pontosan leltározhatja, milyen adat hol található:

- Az `rdc machine status <machine> --repositories` a gép összes adattárát felsorolja mérettel és csatolási állapottal
- Minden adattár el van különítve a fájlrendszer, a hálózat és a konténerek szintjén
- A rendszer nyomon követi a forkkapcsolatokat, így egy adatkészlet minden másolata azonosítható

A CCPA adattérképezést ír elő. A Rediacc adattármodellje ezt biztosítja: adatkészletenként egy GUID, gépenként felsorolva, nyomon követett forkleszármazással.
