---
title: "Pravidla pro hlášení zranitelností"
description: "Jak nahlásit bezpečnostní zranitelnost v Rediacc: rozsah, ochrana oznamovatele, způsob hlášení a očekávané doby odezvy."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: cs
sourceHash: "4ffe6edec047bdfd"
---

Rediacc vítá hlášení bezpečnostních zranitelností ve svých produktech a službách. Tato pravidla uvádějí, co do nich spadá, jak hlášení podat a co může oznamovatel očekávat. Strojově čitelný soubor s kontaktem je na `/.well-known/security.txt` (RFC 9116).

## Rozsah

Do rozsahu patří:

- CLI `rdc` a agent Rediacc na serveru.
- Server účtů, jeho webový portál a jeho API.
- Webové stránky Rediacc v doménách `rediacc.com` a `rediacc.cloud`.
- Vydávané artefakty: binární soubory, obrazy kontejnerů a instalátory.

Mimo rozsah jsou:

- Zjištění, která vyžadují fyzický přístup ke stroji nebo koncové zařízení, které už oznamovatel ovládá.
- Odepření služby objemem provozu, spam a sociální inženýrství vůči zaměstnancům.
- Hlášení z automatických skenerů bez prokázaného dopadu.
- Zranitelnosti v softwaru třetích stran, který Rediacc distribuuje beze změny. Ty hlaste původnímu projektu, kopii zde rádi přijmeme.

## Jak hlásit

Hlášení pošlete na [security@rediacc.com](mailto:security@rediacc.com), pokud možno anglicky, a uveďte:

1. Dotčený produkt a verzi, nebo URL.
2. Postup, jak problém vyvolat, nebo proof of concept.
3. Očekávaný dopad.
4. Zda je problém už veřejný nebo zneužívaný.
5. Kontaktní adresu a zda si přejete být uvedeni.

Do hlášení nepatří skutečná data zákazníků: stačí minimální důkaz o přístupu.

## Ochrana oznamovatele

Rediacc nebude podnikat ani podporovat právní kroky proti oznamovateli, který jedná v dobré víře, což znamená, že oznamovatel:

- Testuje jen vlastní účty, stroje a data, nebo prostředky, které vlastní Rediacc.
- Skončí u prokázání problému, aniž by četl, měnil, kopíroval nebo odstraňoval data jiných.
- Nezhoršuje službu ostatním uživatelům.
- Hlásí bez odkladu a podrobnosti až do data zveřejnění drží v tajnosti.

Práce v těchto mezích se považuje za povolenou a Rediacc to sdělí třetí straně, která se zeptá.

## Doby odezvy

| Krok | Cíl |
|---|---|
| Potvrzení přijetí | 2 pracovní dny |
| První posouzení se stanovením závažnosti | 5 pracovních dnů |
| Informace o stavu, dokud je případ otevřený | Nejméně jednou za 14 dní |
| Oprava nebo zmírnění, kritický problém | 14 dní od posouzení |
| Oprava nebo zmírnění, ostatní potvrzené problémy | 90 dní od posouzení |

Pokud hlášení vyžaduje více času, oznamovatel dostane vysvětlení a nový termín.

## Koordinované zveřejnění

Podrobnosti se zveřejňují spolu s opravou, obvykle do 90 dnů od prvního posouzení. Oznamovatel, který si přeje dřívější nebo pozdější zveřejnění, navrhne datum a obě strany se na termínu dohodnou. Zranitelnost, která už je zneužívána v praxi, se řeší jako incident ([Reakce na bezpečnostní incident](/cs/docs/security-incident-response)).

## Uvedení oznamovatele

Potvrzené hlášení se uvede v poznámkách k vydání nebo v bezpečnostním upozornění pod jménem nebo přezdívkou, kterou si oznamovatel zvolí. Rediacc neprovozuje placený program odměn za chyby.

## Související

- [Reakce na bezpečnostní incident](/cs/docs/security-incident-response)
- [Zabezpečení účtu a API](/cs/docs/account-security)
