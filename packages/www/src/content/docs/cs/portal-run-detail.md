---
title: Podrobnosti běhu v portálu
description: Stránka jednoho běhu se stavem, autorem, trváním, kroky a výstupem a s tlačítky Spustit znovu a Spustit hned.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: cs
sourceHash: "774576272a299b44"
---

# Podrobnosti běhu v portálu

Každý uložený běh má stránku na adrese **/account/console/runs/:runId**, na kterou vede odkaz **Podrobnosti běhu** v řádku na stránce [Běhy](/cs/docs/portal-runs). V nadpisu je příkaz a stroj, na kterém běžel, a pod ním je malým písmem ID běhu.

## Zamčená konfigurace
<!-- proof: run-facts -->

Výstup běhu je zašifrovaný klíčem konfigurace organizace. Dokud je konfigurace zamčená, stránka ukazuje jen zámek a **Pro zobrazení běhu odemkněte** s výzvou k odemčení. Dokud konfiguraci neodemknete, o běhu se nic nečte ani nezobrazuje, protože už příkaz a stav by prozradily, co běželo.

## Údaje
<!-- proof: run-facts -->

Po odemčení stránka uvádí:

- **Stav** jako text a štítek.
- **Autor**, přihlášený uživatel nebo kolega z týmu.
- **Začátek** v místním čase prohlížeče.
- **Trvání**, nebo **Probíhá**, dokud běh pokračuje.
- **Kód chyby** u neúspěšného běhu.

Pod údaji je karta běhu. Stejnou kartou zobrazuje běh i chat a stránka příkazu.

## Výsledek a výstup
<!-- proof: run-output -->

Karta má dvě záložky:

- **Běh** ukazuje kroky, s časem u každého kroku, který ho nahlásil, a výsledek. Neúspěšný běh uvádí, proč selhal a co po sobě zanechal.
- **Výstup** ukazuje text tak, jak byl vypsán, nejvýše posledních 8 KB. **Kopírovat** ho vloží do schránky, a když byl výstup delší, je na tlačítku **Kopírovat (část)**.

Uložený výstup příkazu, který spustil asistent, se otevře jedním stisknutím **Zobrazit výstup**, protože může obsahovat hodnoty, které byly před asistentem skryté. U běhu, který nic nevypsal, stojí **Žádný výstup nebyl zaznamenán.** U výstupu, který aktuální klíč neotevře, stojí **Výstup se nepodařilo otevřít.**

## Úloha, která pokračuje
<!-- proof: run-live -->

Odpojený běh, který ještě probíhá, sleduje svou úlohu na stroji a kroky se v kartě objevují tak, jak přicházejí. Dokončený běh se vykonavatele nikdy neptá, takže stroj, který už úlohu nezná, nemůže uloženou odpověď změnit v chybu.

## Spustit znovu a spustit hned
<!-- proof: run-again -->

**Spustit znovu** napíše uložený příkaz do textového pole asistenta a nic nespustí, takže po stisku Enter platí všechny obvyklé kontroly. Volby, které odstranilo maskování tajných údajů, zůstanou prázdné a jsou vyjmenované pod **Zadejte znovu**, a volby, které tato verze už nemá, se vynechají a vyjmenují. Tlačítko čeká, dokud běh neodpoví, a když příkaz už neexistuje, je neaktivní a uvádí důvod.

**Spustit hned** se zobrazí jen autorovi běhu a jen u příkazu, který není destruktivní a neměl žádný maskovaný argument. Jedno kliknutí odešle uložené argumenty a otevře stránku nového běhu. Běh, který spustil asistent, nabízí místo toho **Otevřít konverzaci**.

## Nedostupné běhy
<!-- proof: run-facts -->

Běh, který byl po 30 dnech odstraněn, nikdy neexistoval nebo patří týmu, který uživatel nevidí, má jednu neutrální stránku: **Tento běh není dostupný. Běhy se uchovávají 30 dní.** s odkazem **Zpět na Běhy**. Odpověď je ve všech případech stejná, takže nic neprozradí o bězích jiného týmu. Když čtení selže z jiného důvodu, zobrazí se věta a **Načíst znovu**, které jen čte znovu.
