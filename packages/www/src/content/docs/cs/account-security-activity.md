---
title: Aktivita, relace a nastavení
description: Zkontrolujte přihlašovací relace a události účtu a spravujte profil, heslo a dvoufaktorové ověřování.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: cs
sourceHash: "26539a11dfb215b1"
---

# Aktivita, relace a nastavení

Osobní zabezpečení pokrývají dvě stránky portálu: Aktivita ukazuje, kdo co udělal a odkud, a nastavení účtu obsahuje přihlašovací údaje.

## Aktivita a relace

Stránka Aktivita na adrese **/account/activity** vypisuje všechny přihlášené relace s jejich IP adresou a zařízením.

- **Odvolat** ukončí jednu relaci.
- **Ukončit ostatní relace** ukončí všechny kromě aktuální.

Pod relacemi je historie událostí s filtrem podle typu, se zdrojem a původcem každé události a s volbou **Zobrazit podrobnosti** pro úplný záznam.

Historie má dva rozsahy. Osobní ukazuje jen vlastní události člena. Organizace ukazuje vlastníkům a správcům události všech členů a přepínač rozsahu je zúží na aktuální tým nebo na všechny týmy.

`rdc` do této historie přidává své příkazy na strojích. Taková událost obsahuje názvy stroje a aplikace, příkaz, jeho výsledek a po selhání text chyby. Uchovává se tři měsíce, na [vlastním serveru účtů](/cs/docs/on-premise) stejně dlouho jako ostatní události na něm.

## Nastavení účtu

Karta Účet v dialogu nastavení na adrese **/account/settings** obsahuje přihlašovací údaje. Bezpečnostní přehled ukazuje počet aktivních relací a poslední bezpečnostní událost s odkazem na Aktivitu.

- **Profil.** Název společnosti a e-mail účtu. Změna e-mailu se ověřuje e-mailem.
- **Zobrazovaný název.** Změna se odesílá s odůvodněním a projeví se, až ji schválí správce. U čekající nebo zamítnuté žádosti se zobrazuje poznámka.
- **Heslo.** Změňte současné heslo, nebo ho nastavte u účtu, který se přihlašuje jen přes přihlašovací odkazy.
- **Dvoufaktorové ověřování.** Zapněte ověřovací aplikaci, nebo ji vypněte potvrzením ověřovacího kódu.
- **Hlášení zpětné vazby.** Zvolte, zda se hlášení o selhání z CLI sdílejí se správci organizace a zda konzole nabídne odeslání hlášení o chybě, když je příčinou selhání problém v Rediacc.

## Související

- [Zabezpečení účtu a API](/cs/docs/account-security)
- [Správa účtu](/cs/docs/account-management)
