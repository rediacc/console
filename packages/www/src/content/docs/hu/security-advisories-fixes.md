---
title: "Biztonsági közlemények: ellenőrzések és javítások"
description: "A kitettség-ellenőrzés és az ügynök által az érintett adattárra felkínált javítási stratégiák, hogy melyik mit tesz az adatokkal, valamint a próbafork készítése előtt feltett kérdések."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: hu
sourceHash: "3d13867263b71051"
---

# Biztonsági közlemények: ellenőrzések és javítások

A kitettség-ellenőrzés megmondja, érintett-e egy adattár. Az alábbi stratégiák az érintett adattárra meghatározott javítások, mindegyiknél az adatvesztés feltüntetésével. A javításokat az ügynökben felkínáló kérdéskártya és a javítás csapatadminisztrátori jóváhagyása ([Biztonsági közlemények](/hu/docs/security-advisories#approvals)) tervezett, de még nincs bekötve: ma egy stratégiát a benne megnevezett `rdc` parancsokkal lehet végrehajtani.

## Kitettség-ellenőrzés

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Az ellenőrzés a közlemény próbáját futtatja a konténereken, modellhívás nélkül. A próba egy verziót, környezeti értéket, konfigurációs egyezést vagy a konténer kitettségét olvassa ki, csak engedélyezőlistán szereplő binárisokkal, és a rendszer előbb a próba aláírását ellenőrzi. Minden konténer egy minősítést kap.

| Minősítés | Jelentés |
|---|---|
| Exposed (kitett) | Érintett és elérhető |
| Vulnerable, unreachable (sebezhető, nem elérhető) | Érintett, de nem elérhető |
| Unaffected (nem érintett) | Nem érintett |
| Unknown (ismeretlen) | Nem sikerült kiolvasni; soha nem számít biztonságosnak |

A parancs `1` kilépési kóddal lép ki, ha egy adattárat nem sikerült kiolvasni.

## Stratégiák

| Stratégia | Mi történik | Adatvesztés |
|---|---|---|
| Próba forkon, majd alkalmazás helyben | A javítás először forkon fut, majd pillanatkép után az adattáron. Ajánlott | Siker esetén nincs. Visszagörgetéskor a későbbi írások elvesznek |
| Helyben, pillanatképpel | Pillanatkép, alkalmazás, ellenőrzés. Javítószintű verzióemeléshez | Visszagörgetéskor a későbbi írások elvesznek |
| Javítás forkon, majd előléptetés | A forkot előlépteti, a régi adatok mentési forkként megmaradnak | A fork és az előléptetés közötti írások |
| Előléptetés írásbefagyasztással | Az írások leállnak, egy utolsó fork javítása és előléptetése történik, majd az írások folytatódnak | Nincs. A leállás a befagyasztás idejével egyenlő |
| Előléptetés felzárkóztatással | A rendszer az előléptetés előtt egyesíti a forkolás óta történt változásokat | Lehetséges, mert az egyesítés fájlszinten dolgozik. Adatbázis-köteteket tartalmazó adattárhoz nem való; ezt még semmi nem kényszeríti ki |
| Kék-zöld váltás az útvonal átkapcsolásával | A forgalom átvált a javított forkra, és azonnal vissza is válthat | Azok az írások, amelyek a forkba nem kerültek be |
| Kanári | A forgalom súlyozott része először a javított lemezképre megy. Csak fürtbeli adattárakhoz | Nincs |
| Előbb biztonsági mentés | Mentés, alkalmazás helyben, hiba esetén visszaállítás | Visszaállításkor a későbbi írások elvesznek |
| Enyhítés frissítés nélkül | Egy konfigurációmódosítás megszünteti a kiváltó okot | A rendelkezésre állás sérül, az adatok nem |
| Kihagyás, elhalasztás vagy a kockázat elfogadása | Az ügy állapota indoklással megváltozik | Nincs |

## A próbafork előtt

Tervezett: az ügynök a próbafork előtt két kérdést fog feltenni, a legszűkebb lehetőséget ajánlva, és a javítási promptját csak olvasható formában megjeleníti a csevegésben „Prompt from Rediacc, revision N” felirattal. Addig mindkettőt kézzel kell beállítani:

1. A fork **kimenő hálózati forgalma**: az új fork a `registry` beállítást kapja, így maga a fork semmit sem ér el kifelé, és csak a Docker-démonja tölt le lemezképeket. Maga a fork továbbra is fel tud oldani neveket a gépe névszerverein keresztül, a `none` pedig ezt is megszünteti. Az `rdc repo policy set <fork> --egress` a `none`, `registry`, `open` értéket vagy egy gazdagéplistát állíthat be (a fork a felsorolt gazdagépeket éri el), lásd: [A fork kimenő forgalma](/hu/docs/repositories-limits#fork-egress).
2. **Adatcsatolás**: az `rdc repo fork --read-only` a fork konténereit az adatok csak olvasható nézetén futtatja.

## A stratégia kiválasztása

- A próbát válassza, ha az adattár olyan adatokat tárol, amelyeket nem lehet újra előállítani.
- Írásbefagyasztást használjon, ha egyetlen írás sem veszhet el, és egy rövid leállás elfogadható.
- Enyhítést alkalmazzon, ha még nincs javított verzió.

## Kapcsolódó oldalak

- [Biztonsági közlemények](/hu/docs/security-advisories)
- [Forkok](/hu/docs/repositories)
- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
