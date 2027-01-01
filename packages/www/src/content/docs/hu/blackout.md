---
title: Banki folyamatosság áramszünet idején
description: A banki működés fenntartása áramkimaradás idején interkontinentális adattükrözéssel.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: hu
sourceHash: "deb68d9e91d5ad5a"
---

> **Ha kialszanak a fények, az Ön üzlete akkor is működik.**

**Megjegyzés:** Ez egy **felhasználási példa**, amely bemutatja, hogyan oldhatja meg a Rediacc ezt a problémát. A Rediacc induló vállalkozás, ezek a forgatókönyvek lehetséges alkalmazások, nem lezárt esettanulmányok.

**Válsághelyzet:** 2025. április 28-án hatalmas áramszünet sújtotta Spanyolországot és Portugáliát, miután a spanyol hálózatban gyorsan megemelkedett a feszültség. Az áramkimaradás kritikus informatikai infrastruktúrát bénított meg, és nagy bankok és technológiai vállalatok veszítették el a hozzáférést a rendszereikhez.

## A probléma

Az Ibériai-félsziget villamosenergia-hálózatát katasztrofális láncreakció érte:

* A **hálózati feszültség** gyorsan és ellenőrizhetetlenül **megemelkedett**
* Az erőművek, többségük Spanyolországban, **egymás után lekapcsolódtak**
* Spanyolország és Portugália **villamosan elszigetelődött** az európai hálózattól

**A vállalkozásokra gyakorolt hatás:**
* Spanyolország-szerte az adatközpontokban **azonnal megszűnt az áramellátás**
* A tartalékgenerátorok több helyen a vezérlőrendszerek hibája miatt nem indultak el
* A banki rendszerek leálltak, így országszerte nem lehetett tranzakciókat végrehajtani

**Az informatikai infrastruktúra nehézségei:**
* A **helyi mentési rendszerek** nem segítettek, mert ugyanabban az érintett régióban voltak
* A **vészhelyreállítási eljárások** a fizikai kiszolgálókhoz való helyi hozzáférésre épültek
* Az **üzletmenet-folytonossági tervek** nem számoltak 4 óránál hosszabb, országos áramkimaradással

## A válság hatása

Az informatikai szolgáltatások kiesése a következőkhöz vezetett:
* Országszerte **késtek a pénzügyi tranzakciók**
* A kritikus üzleti adatok órákig elérhetetlenek voltak
* Nagy e-kereskedelmi platformok teljesen leálltak
* Több iparágban is összeomlottak az ügyfélszolgálati rendszerek

## A Rediacc megoldása

Így készülhetne fel egy bank egy másik kontinensen lévő második telephellyel:

![Banki folyamatosság áramszünet idején](/img/blackout-continuity.svg)

### 1. **Interkontinentális adattükrözés**
* A központi banki adatbázisok másolatai **ütemezés szerint** kerülnek egyesült államokbeli adatközpontokba
* Minden másolat annyira régi, amennyire az utolsó futás. A későbbi változások nincsenek benne

### 2. **Zökkenőmentes üzemi átállás**
* Amikor a spanyol kiszolgálók áram nélkül maradnak, a csapat **elindítja a másolatokat** az egyesült államokbeli kiszolgálókon, és rájuk irányítja a domaint
* Az ügyfelek addig kiesést tapasztalnak, amíg a másolatok el nem indulnak és a domain át nem áll

### 3. **Távoli szolgáltatás folytatása**
* A nem érintett országokban lévő telefonos ügyfélszolgálatok elérhetnék a replikált rendszereket, és tovább segíthetnék az ügyfeleket
* A mobilbanki alkalmazások az alternatív adatközpontokhoz csatlakozva működőképesek maradnának

## Lehetséges eredmény

**Üzletmenet-folytonosság:**
* Az a bank, amelynek van másolata egy másik régióban, újra ki tudja szolgálni az ügyfeleket, amikor a helyi áramellátás még mindig nem állt helyre

**Folyamatos szolgáltatás:**
* Tovább dolgozhatná fel a tranzakciókat, miközben a második régió nélküli intézmények erre nem lennének képesek

**Pénzügyi védelem:**
* Elkerülné azokat a meghiúsult tranzakciókból eredő veszteségeket, amelyek a fizetési rendszer leállásának minden órájában felhalmozódnak
* Az utolsó másolat után történt módosítások az áramellátás visszatéréséig a spanyol kiszolgálókon maradnak
