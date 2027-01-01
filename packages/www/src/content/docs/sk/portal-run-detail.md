---
title: Podrobnosti spustenia v portáli
description: Stránka jedného spustenia s jeho stavom, autorom, trvaním, krokmi a výstupom a tlačidlami Spustiť znova a Spustiť hneď.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: sk
sourceHash: "774576272a299b44"
---

# Podrobnosti spustenia v portáli

Každé uložené spustenie má stránku na adrese **/account/console/runs/:runId**, na ktorú sa dostanete cez odkaz **Podrobnosti spustenia** v riadku na stránke [Spustenia](/sk/docs/portal-runs). Jej nadpis uvádza príkaz a stroj, pod ním je malým písmom ID spustenia.

## Zamknutá konfigurácia
Výstup spustenia je zašifrovaný kľúčom konfigurácie organizácie. Kým je konfigurácia zamknutá, stránka zobrazuje iba zámok a text **Na zobrazenie spustenia odomknite** s výzvou na odomknutie. Kým sa konfigurácia neodomkne, o spustení sa nič nečíta ani nezobrazuje, pretože už príkaz a stav by prezradili, čo bežalo.

## Údaje

Po odomknutí stránka uvádza:

- **Stav** ako text a odznak.
- **Spustil**, prihlásený používateľ alebo kolega z tímu.
- **Spustené**, v miestnom čase prehliadača.
- **Trvanie**, alebo **Prebieha**, kým spustenie ešte beží.
- **Kód chyby** pri neúspešnom spustení.

Pod údajmi je karta spustenia. Chat aj stránka príkazu zobrazujú spustenie rovnakou kartou.

## Výsledok a výstup

Karta má dve záložky:

- **Spustenie** zobrazuje kroky s časom každého kroku, ktorý ho nahlásil, a výsledok. Neúspešné spustenie uvádza, prečo zlyhalo a čo po ňom zostalo.
- **Výstup** zobrazuje text tak, ako bol vypísaný, najviac posledných 8 KB. **Kopírovať** ho vloží do schránky, a keď bol výstup dlhší, na tlačidle je **Kopírovať (časť)**.

Uložený výstup príkazu, ktorý spustil asistent, sa otvorí jedným stlačením **Zobraziť výstup**, pretože môže obsahovať hodnoty, ktoré boli pred asistentom skryté. Spustenie, ktoré nič nevypísalo, hlási **Nezaznamenal sa žiadny výstup.** Ak sa výstup aktuálnym kľúčom nedá otvoriť, zobrazí sa **Výstup sa nepodarilo otvoriť.**

## Úloha, ktorá pokračuje

Odpojené spustenie, ktoré ešte beží, sleduje svoju úlohu na stroji a kroky pribúdajú na karte tak, ako prichádzajú. Dokončené spustenie sa vykonávača nikdy nepýta, takže stroj, ktorý už úlohu nepozná, nemôže z uloženej odpovede urobiť chybu.

## Spustiť znova a Spustiť hneď
**Spustiť znova** vpíše uložený príkazový riadok do textového poľa asistenta a nič nespustí, takže po stlačení klávesu Enter stále platí každá bežná kontrola. Voľby, ktoré odstránilo maskovanie tajomstiev, zostanú prázdne a sú vymenované pod **Zadajte znova**. Voľby, ktoré táto verzia už nemá, sa vynechajú a vymenujú. Tlačidlo čaká, kým spustenie neodpovie, a ak príkaz už neexistuje, je neaktívne s uvedeným dôvodom.

**Spustiť hneď** vidí iba autor spustenia a iba pri príkaze, ktorý nie je deštruktívny a nemal žiadny maskovaný argument. Jedno kliknutie odošle uložené argumenty a otvorí stránku nového spustenia. Spustenie, ktoré začal asistent, namiesto toho ponúka **Otvoriť konverzáciu**.

## Nedostupné spustenia

Spustenie, ktoré bolo po 30 dňoch vymazané, nikdy neexistovalo alebo patrí tímu, ktorý používateľ nevidí, má jednu neutrálnu stránku: **Toto spustenie nie je dostupné. Spustenia sa uchovávajú 30 dní.** s odkazom **Späť na spustenia**. Odpoveď je vo všetkých prípadoch rovnaká, takže neprezrádza nič o spusteniach iného tímu. Ak načítanie zlyhá z iného dôvodu, zobrazí sa vysvetlenie a tlačidlo **Načítať znova**, ktoré údaje iba znova načíta.
