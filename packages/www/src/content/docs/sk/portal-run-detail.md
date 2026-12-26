---
title: Podrobnosti spustenia v portáli
description: Stránka jedného spustenia s jeho stavom, autorom, trvaním, krokmi a výstupom a tlačidlami Spustiť znova a Spustiť hneď.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: sk
sourceHash: "b631255504a41703"
---

# Podrobnosti spustenia v portáli

Každé uložené spustenie má stránku na adrese **/account/console/runs/:runId**, na ktorú sa dostanete cez odkaz **Podrobnosti spustenia** v riadku na stránke [Spustenia](/sk/docs/portal-runs). Jej nadpis uvádza príkaz a stroj, pod ním je malým písmom ID spustenia.

## Zamknutá konfigurácia
Výstup spustenia je zašifrovaný kľúčom konfigurácie organizácie. Kým je konfigurácia zamknutá, stránka zobrazuje iba zámok a text **Na zobrazenie spustenia odomknite** s výzvou na odomknutie. Kým sa konfigurácia neodomkne, o spustení sa nič nečíta ani nezobrazuje, pretože už príkaz a stav by prezradili, čo bežalo.

## Údaje a kroky
Po odomknutí karta uvádza:

- **Stav** ako text a odznak.
- **Spustil**, prihlásený používateľ alebo kolega z tímu.
- **Spustené**, v miestnom čase prehliadača.
- **Trvanie**, alebo **Prebieha**, kým spustenie ešte beží.
- **Kód chyby** pri neúspešnom spustení.

Spustenie, ktoré nahlásilo časované kroky, pridá kartu **Kroky** s časom každého kroku.

## Výstup
Karta **Výstup** zobrazuje posledných 8 KB toho, čo spustenie vypísalo. Keď bol výstup dlhší, riadok hlási **Zobrazuje sa posledných 8 KB výstupu**. Spustenie, ktoré nič nevypísalo, hlási **Nezaznamenal sa žiadny výstup.** a výstup, ktorý sa aktuálnym kľúčom nedá otvoriť, to oznámi červeným písmom.

## Prebiehajúca úloha
Odpojené spustenie, ktoré ešte beží, pridá časť **Prebiehajúca úloha**, ktorá sleduje úlohu na jej stroji s krokmi a záznamom. Dokončené spustenie sa vykonávača nikdy nepýta, takže stroj, ktorý už úlohu nepozná, nemôže z uloženej odpovede urobiť chybu.

## Spustiť znova a Spustiť hneď
**Spustiť znova** vpíše uložený príkazový riadok do Terminálu a nič nespustí, takže po stlačení klávesu Enter stále platí každá bežná kontrola. Voľby, ktoré odstránilo maskovanie tajomstiev, zostanú prázdne a sú vymenované pod **Zadajte znova**. Voľby, ktoré táto verzia už nemá, sa vynechajú a vymenujú. Tlačidlo čaká, kým spustenie neodpovie, a ak príkaz už neexistuje, je neaktívne s uvedeným dôvodom.

**Spustiť hneď** vidí iba autor spustenia a iba pri príkaze, ktorý nie je deštruktívny a nemal žiadny maskovaný argument. Jedno kliknutie odošle uložené argumenty a otvorí stránku nového spustenia. Spustenie, ktoré začal asistent, namiesto toho ponúka **Otvoriť konverzáciu**.

## Nedostupné spustenia
Spustenie, ktoré bolo po 30 dňoch vymazané, nikdy neexistovalo alebo patrí tímu, ktorý používateľ nevidí, má jednu neutrálnu stránku: **Toto spustenie nie je dostupné. Spustenia sa uchovávajú 30 dní.** s odkazom späť na Spustenia. Odpoveď je vo všetkých prípadoch rovnaká, takže neprezrádza nič o spusteniach iného tímu. Ak načítanie zlyhá z iného dôvodu, zobrazí sa vysvetlenie a tlačidlo **Načítať znova**, ktoré údaje iba znova načíta.
