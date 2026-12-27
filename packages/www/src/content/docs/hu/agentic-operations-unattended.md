---
title: Felügyelet nélküli időablak és gépkulcs
description: "Az ügynök éjszaka is dolgozhat, amikor senki sincs jelen: 8, 12 vagy 24 órás időablakban vagy gépkulccsal, és mindkettő kockázatai."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: hu
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Alapértelmezés szerint semmi nem történik egy csapat gépein, amíg senki nincs jelen. Egy csapatadminisztrátor engedélyezheti, hogy az ügynök meghatározott időablakban felügyelet nélkül tovább dolgozzon, a szervezet tulajdonosa pedig ehelyett gépkulcsot is bekapcsolhat, amely legfeljebb 30 napig működik. Mindkettő csak az automatikusan biztonságosnak minősített javításokra vonatkozik ([Ügynöki műveletek](/hu/docs/agentic-operations#findings)).

## Időablak megnyitása

1. A feloldáskor egy csapatadminisztrátor bejelöli ezt: **Az ügynök dolgozhasson akkor is, amikor senki nincs itt**.
2. Válasszon 8, 12 vagy 24 órát.
3. Olvassa el az alatta lévő figyelmeztetést, és jelölje be a jelölőnégyzetét. Alapból nincs bejelölve, és az időablak csak a bejelölése után nyílik meg. Az elfogadást a rendszer a szöveg verziójával, az időponttal, a felhasználóval és a szervezettel együtt rögzíti. Új szövegverzió esetén a következő használat előtt újra megkérdezi.

Az időablak alatt:

- A végrehajtó a munkamemóriájában nyitja meg a jóváhagyott gépeket és adattárakat, valamint a konfiguráció SSH-kulcsát és beállításait ([részletek](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). A jóváhagyás lepecsételve a fiókkiszolgálón van, amíg le nem jár.
- A csapatnál beállított időközönként futtatja az ellenőrzéseket, és csak az automatikusan biztonságos javításokat alkalmazza.
- Minden más javítás és minden olyan döntés, amely adatvesztéssel járhat, kérdéskártyaként vár az automatizált csevegésben, a csapatadminisztrátorok pedig értesítést és riasztást kapnak.
- A végrehajtó 2 percenként jelentkezik. Ha egy időablakból 10 percig nem érkezik jelentés, a rendszer leálltként jelöli meg, „agent-stopped” megállapítást nyit, és riasztást kap az időablakot megnyitó adminisztrátor, valamint a csapatadminisztrátorok.

## Az időablak vége

A végrehajtó nem kezd új műveletbe, és megkéri az időablakot megnyitó adminisztrátort, hogy két lehetőség közül válasszon. A **Folytatás a jelenlegi feladat befejezéséig (legfeljebb 2 óra)** hagyja a futó feladatot folytatódni, amíg el nem készül, de legfeljebb a jóváhagyás lejártáig, majd eltávolítja a konténert. A **Konténer eltávolítása most** azonnal eltávolítja. Amikor a munka befejeződött, a végrehajtó eldobja a konfiguráció megnyitott részeit. Az ügynök csevegési előzményei megmaradnak.

## Kockázatok

Amíg senki nem figyel, az ügynök leállíthat egy szolgáltatást, törölhet olyan adatot, amelyet egy javítás érint, vagy rossz módosítást alkalmazhat. A Rediacc AI-t használ, és az AI hibázhat. A Rediacc feltételei mindenre vonatkoznak, amit az ügynök egy időablakban tesz.

Az adatvesztéssel járó lépésekre soha nem terjed ki időablak, keret vagy engedély. Mindegyik külön kérdést tesz fel a futtatásakor. A mód minden telepítésnél kikapcsolva marad, amíg a Rediacc átnézettként meg nem jelöli az érvényes hozzájárulási szöveget. Addig a beállítás ezzel az indoklással le van tiltva.

## A gépkulcs

A szervezet tulajdonosa bekapcsolhat egy gép által birtokolt kulcsot az időablak nélküli, felügyelet nélküli ellenőrzésekhez. Ez a jóváhagyott gépeket és adattárakat, a konfiguráció SSH-kulcsát és beállításait nyitja meg, és a szervezeti kulcsot nem birtokolja. Ugyanaz az automatikusan biztonságos korlát és ugyanaz az átnézési feltétel érvényes rá.

A veszélyre figyelmeztető szöveg szigorúbb: amíg vissza nem vonják vagy le nem jár (legfeljebb 30 nap után), a gépen lévő kulccsal megnyithatók a jóváhagyott gépek és adattárak a titkaikkal együtt. Az elfogadást a rendszer külön rögzíti, a kulcs pedig a listában **Visszavonás** gombbal jelenik meg. Az ellopott kulcs adatvédelmi incidens, amelyről a tulajdonos incidensértesítést kap. Csak olyan gépen kapcsolja be, amely fizikailag és adminisztratív szempontból is megbízható.

## Kapcsolódó oldalak

- [Ügynöki műveletek](/hu/docs/agentic-operations)
- [Biztonsági közlemények](/hu/docs/security-advisories)
- [Biztonsági modell](/hu/docs/security-model)
