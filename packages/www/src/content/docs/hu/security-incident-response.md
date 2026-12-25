---
title: "Biztonsági incidensek kezelése"
description: "Hogyan kezeli a Rediacc a saját biztonsági incidenseit: a szakaszos ügyfélértesítések, a GDPR 33. cikk (3) bekezdésének adatai, a CRA szerinti bejelentés, és hogy mit kapnak az ügyfelek."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: hu
sourceHash: "5872c4e2491707fc"
---

Ez az oldal azt írja le, mi történik, ha magánál a Rediaccnál következik be biztonsági incidens, például a saját rendszerei feltörése vagy a termékeiben lévő, aktívan kihasznált sebezhetőség. Az ügyfél saját adattárain belüli incidenseket az ügyfélnek kell kivizsgálnia és bejelentenie, a Rediacc pedig a bizonyítékgyűjtő eszközöket adja ([Incidenskezelés](/hu/docs/incident-response)). A kívülről érkező sebezhetőségi bejelentésekre a [bejelentési szabályzat](/hu/docs/security-disclosure-policy) vonatkozik.

## Szakaszok

Minden incidensnél egy határidő-számláló indul, amikor a Rediacc tudomást szerez róla. Az információk szakaszokban kerülnek nyilvánosságra, mert a teljes kép ritkán ismert az első napon, és a GDPR 33. cikk (4) bekezdése megengedi a részletekben történő tájékoztatást.

| Szakasz | Határidő | Tartalom |
|---|---|---|
| Korai előrejelzés | 24 órán belül | Amit addig tudni lehet, és hogy felmerül-e rosszindulatú cselekmény gyanúja |
| Bejelentés | 72 órán belül | Az incidens jellege, egy első értékelés és a megtett intézkedések |
| Zárójelentés | A bejelentéstől számított egy hónapon belül; aktívan kihasznált sebezhetőségnél legkésőbb 14 nappal azután, hogy elérhetővé vált a javító vagy enyhítő intézkedés | Részletes leírás, a kiváltó ok, valamint a már alkalmazott és a folyamatban lévő intézkedések |

## A 33. cikk (3) bekezdésének adatai

Minden szakasz tartalmazza a GDPR 33. cikk (3) bekezdésének négy elemét:

1. Az adatvédelmi incidens jellege, az érintettek és a nyilvántartási rekordok kategóriáival és hozzávetőleges számával.
2. A kapcsolattartó pont neve és elérhetősége.
3. A valószínűsíthető következmények.
4. A megtett vagy tervezett intézkedések, beleértve a hátrányos hatások enyhítését célzó intézkedéseket.

A még nem ismert értéket ekként jelöljük, azzal a dátummal, ameddig ismertté válik.

## Mit kapnak az ügyfelek

Ha egy incidens érint egy szervezetet:

- Minden szakasz portálértesítésként és e-mailben érkezik a tulajdonosoknak, az adminisztrátoroknak és a biztonsági kapcsolattartónak. Az értesítési beállítások itt nem érvényesülnek, mert ezek biztonsági közlemények.
- A portálon egy sáv az incidens oldalára mutat, amely minden közzétett szakaszt megjelenít.
- Minden szakaszhoz egy STIX 2.1 csomag tartozik a kompromittálódásra utaló jelekkel a biztonsági eszközök számára.

Az a szervezet, amelyet az incidens nem érint, nem kap semmit. A biztonsági kapcsolattartót a tulajdonosok és az adminisztrátorok állítják be a portálon.

## Hatósági bejelentés

- **GDPR.** Ahol a Rediacc adatfeldolgozó, a szakaszos értesítés indokolatlan késedelem nélkül tájékoztatja az adatkezelőt (33. cikk (2) bekezdés), és az adatkezelő dönt a hatóságának történő bejelentésről. Ahol a Rediacc adatkezelő, lehetőség szerint 72 órán belül bejelenti az incidenst az illetékes felügyeleti hatóságnak (33. cikk (1) bekezdés).
- **Cyber Resilience Act.** 2026. szeptember 11-től az (EU) 2024/2847 rendelet 14. cikke előírja, hogy a gyártó az aktívan kihasznált sebezhetőséget vagy súlyos incidenst az egységes bejelentési platformon keresztül jelentse a kijelölt CSIRT-nek és az ENISA-nak, ugyanabban a 24 órás, 72 órás és záró lépésben. Egyetlen incidensbejegyzésből készül az ügyfélértesítés és a hatósági bejelentés is.

## Feltételezett incidens bejelentése

Aki a Rediaccot érintő incidensre gyanakszik, beleértve azt az ügyfelet is, aki váratlan viselkedést tapasztal egy Rediacc-összetevőben, írjon a [security@rediacc.com](mailto:security@rediacc.com) címre.

## Kapcsolódó oldalak

- [Sebezhetőségek bejelentésének szabályzata](/hu/docs/security-disclosure-policy)
- [Incidenskezelés](/hu/docs/incident-response)
- [Incidensjelentések](/hu/docs/incident-reports)
