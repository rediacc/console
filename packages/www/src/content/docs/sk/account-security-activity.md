---
title: Aktivita, relácie a nastavenia
description: Skontrolujte prihlásené relácie a udalosti účtu a spravujte profil, heslo a dvojfaktorové overenie.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: sk
sourceHash: "26539a11dfb215b1"
---

# Aktivita, relácie a nastavenia

Osobného zabezpečenia sa týkajú dve stránky portálu: Aktivita ukazuje, kto čo urobil a odkiaľ, a nastavenia účtu obsahujú prihlasovacie údaje.

## Aktivita a relácie

Stránka Aktivita na adrese **/account/activity** vypisuje všetky prihlásené relácie s IP adresou a zariadením.

- **Ukončiť** ukončí jednu reláciu.
- **Ukončiť ostatné relácie** ukončí všetky okrem aktuálnej.

Pod reláciami je história udalostí s filtrom podľa typu, zdrojom a pôvodcom každej udalosti a tlačidlom **Zobraziť podrobnosti** pre úplný záznam.

História má dva rozsahy. Osobný zobrazuje len vlastné udalosti člena. Rozsah organizácie zobrazuje vlastníkom a správcom udalosti všetkých členov a prepínač rozsahu ho zúži na aktuálny tím alebo na všetky tímy.

`rdc` pridáva do tejto histórie svoje príkazy na strojoch. Takáto udalosť obsahuje názvy stroja a aplikácie, príkaz, jeho výsledok a po zlyhaní aj text chyby. Uchováva sa tri mesiace. Na [vlastnom serveri účtov](/sk/docs/on-premise) sa uchováva tak dlho ako ostatné udalosti na ňom.

## Nastavenia účtu

Karta Účet v dialógu nastavení na adrese **/account/settings** obsahuje prihlasovacie údaje. Súhrn zabezpečenia zobrazuje počet aktívnych relácií a poslednú bezpečnostnú udalosť s odkazom na Aktivitu.

- **Profil.** Názov spoločnosti a e-mail účtu. Zmena e-mailu sa overuje e-mailom.
- **Zobrazovaný názov.** Zmena sa odosiela s dôvodom a začne platiť, keď ju schváli správca. Čakajúca alebo zamietnutá žiadosť zobrazuje svoju poznámku.
- **Heslo.** Zmeňte aktuálne heslo alebo si ho nastavte v účte, do ktorého sa prihlasuje len prihlasovacími odkazmi z e-mailu.
- **Dvojfaktorové overenie.** Zapnite overovaciu aplikáciu alebo ju vypnite potvrdením overovacieho kódu.
- **Hlásenia spätnej väzby.** Vyberte, či sa hlásenia o zlyhaniach z CLI zdieľajú so správcami organizácie a či konzola ponúkne odoslanie hlásenia o chybe, keď problém v Rediacc spôsobí zlyhanie.

## Súvisiace

- [Zabezpečenie účtu a API](/sk/docs/account-security)
- [Správa účtu](/sk/docs/account-management)
