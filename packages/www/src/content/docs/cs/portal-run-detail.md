---
title: Podrobnosti běhu v portálu
description: Stránka jednoho běhu se stavem, autorem, trváním, kroky a výstupem a s tlačítky Spustit znovu a Spustit hned.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: cs
sourceHash: "b631255504a41703"
---

# Podrobnosti běhu v portálu

Každý uložený běh má stránku na adrese **/account/console/runs/:runId**, na kterou vede odkaz **Podrobnosti běhu** v řádku na stránce [Běhy](/cs/docs/portal-runs). V nadpisu je příkaz a stroj, na kterém běžel, a pod ním je malým písmem ID běhu.

## Zamčená konfigurace
<!-- proof: run-facts -->

Výstup běhu je zašifrovaný klíčem konfigurace organizace. Dokud je konfigurace zamčená, stránka ukazuje jen zámek a **Pro zobrazení běhu odemkněte** s výzvou k odemčení. Dokud konfiguraci neodemknete, o běhu se nic nečte ani nezobrazuje, protože už příkaz a stav by prozradily, co běželo.

## Údaje a kroky
<!-- proof: run-facts -->

Po odemčení karta uvádí:

- **Stav** jako text a štítek.
- **Autor**, přihlášený uživatel nebo kolega z týmu.
- **Začátek** v místním čase prohlížeče.
- **Trvání**, nebo **Probíhá**, dokud běh pokračuje.
- **Kód chyby** u neúspěšného běhu.

Běh, který nahlásil časované kroky, má navíc kartu **Kroky** s časem každého kroku.

## Výstup
<!-- proof: run-output -->

Karta **Výstup** ukazuje posledních 8 KB toho, co běh vypsal. Když byl výstup delší, stojí tam řádek **Zobrazeno posledních 8 KB výstupu**. U běhu, který nic nevypsal, je **Žádný výstup nebyl zaznamenán.** a výstup, který nelze otevřít aktuálním klíčem, to oznámí červeně.

## Běžící úloha
<!-- proof: run-live -->

Odpojený běh, který ještě probíhá, má navíc sekci **Běžící úloha**, která sleduje úlohu na jejím stroji s kroky a protokolem. Dokončený běh se vykonavatele nikdy neptá, takže stroj, který už úlohu nezná, nemůže uloženou odpověď změnit v chybu.

## Spustit znovu a spustit hned
<!-- proof: run-again -->

**Spustit znovu** napíše uložený příkaz do Terminálu a nic nespustí, takže po stisku Enter platí všechny obvyklé kontroly. Volby, které odstranilo maskování tajných údajů, zůstanou prázdné a jsou vyjmenované pod **Zadejte znovu**, a volby, které tato verze už nemá, se vynechají a vyjmenují. Tlačítko čeká, dokud běh neodpoví, a když příkaz už neexistuje, je neaktivní a uvádí důvod.

**Spustit hned** se zobrazí jen autorovi běhu a jen u příkazu, který není destruktivní a neměl žádný maskovaný argument. Jedno kliknutí odešle uložené argumenty a otevře stránku nového běhu. Běh, který spustil asistent, nabízí místo toho **Otevřít konverzaci**.

## Nedostupné běhy
<!-- proof: run-facts -->

Běh, který byl po 30 dnech odstraněn, nikdy neexistoval nebo patří týmu, který uživatel nevidí, má jednu neutrální stránku: **Tento běh není dostupný. Běhy se uchovávají 30 dní.** s odkazem zpět na Běhy. Odpověď je ve všech případech stejná, takže nic neprozradí o bězích jiného týmu. Když čtení selže z jiného důvodu, zobrazí se věta a **Načíst znovu**, které jen čte znovu.
