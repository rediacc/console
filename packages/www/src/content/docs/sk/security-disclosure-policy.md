---
title: "Pravidlá nahlasovania zraniteľností"
description: "Ako nahlásiť bezpečnostnú zraniteľnosť v Rediacc: rozsah, ochrana pred právnymi krokmi, spôsob nahlásenia a lehoty na odpoveď."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: sk
sourceHash: "4ffe6edec047bdfd"
---

Rediacc víta hlásenia bezpečnostných zraniteľností vo svojich produktoch a službách. Tieto pravidlá uvádzajú, čo patrí do rozsahu, ako hlásiť a čo môže nahlasovateľ očakávať. Strojovo čitateľný kontaktný súbor je na `/.well-known/security.txt` (RFC 9116).

## Rozsah

Do rozsahu patrí:

- CLI `rdc` a agent Rediacc na serveri.
- Server účtov, jeho webový portál a API.
- Webové stránky Rediacc pod `rediacc.com` a `rediacc.cloud`.
- Vydávané artefakty: binárne súbory, obrazy kontajnerov a inštalátory.

Do rozsahu nepatrí:

- Nálezy, ktoré vyžadujú fyzický prístup k stroju alebo ku koncovému zariadeniu, ktoré už nahlasovateľ ovláda.
- Odopretie služby objemom požiadaviek, spam a sociálne inžinierstvo voči zamestnancom.
- Správy z automatických skenerov bez preukázaného dopadu.
- Zraniteľnosti v softvéri tretích strán, ktorý Rediacc distribuuje bez zmien. Tie patria do pôvodného projektu, kópia je tu vítaná.

## Ako nahlásiť

Hlásenie pošlite na [security@rediacc.com](mailto:security@rediacc.com), podľa možnosti po anglicky, a uveďte:

1. Dotknutý produkt a verziu alebo adresu URL.
2. Kroky na reprodukciu alebo dôkaz konceptu.
3. Očakávaný dopad.
4. Či je problém už verejný alebo zneužívaný.
5. Kontaktnú adresu a či chcete byť uvedení ako nálezca.

Skutočné údaje zákazníkov do hlásenia nepatria: stačí minimálny dôkaz prístupu.

## Ochrana pred právnymi krokmi (safe harbour)

Rediacc nepodnikne ani nepodporí právne kroky proti nahlasovateľovi, ktorý koná v dobrej viere, čo znamená, že nahlasovateľ:

- Testuje iba vlastné účty, stroje a údaje alebo aktíva, ktoré vlastní Rediacc.
- Zastaví sa pri preukázaní problému, bez čítania, zmeny, kopírovania alebo odstraňovania údajov iných.
- Nezhoršuje službu ostatným používateľom.
- Hlási bez zbytočného odkladu a podrobnosti uchová v tajnosti do dátumu zverejnenia.

Práca v týchto medziach sa považuje za oprávnenú a Rediacc to potvrdí aj tretej strane, ktorá sa opýta.

## Lehoty na odpoveď

| Krok | Cieľ |
|---|---|
| Potvrdenie prijatia | 2 pracovné dni |
| Prvé posúdenie so závažnosťou | 5 pracovných dní |
| Informácie o stave, kým je prípad otvorený | Aspoň každých 14 dní |
| Oprava alebo zmiernenie, kritický problém | 14 dní od posúdenia |
| Oprava alebo zmiernenie, ostatné potvrdené problémy | 90 dní od posúdenia |

Keď hlásenie potrebuje viac času, nahlasovateľ dostane vysvetlenie a nový termín.

## Koordinované zverejnenie

Podrobnosti sa zverejňujú spolu s opravou, spravidla do 90 dní od prvého posúdenia. Nahlasovateľ, ktorý chce skoršie alebo neskoršie zverejnenie, navrhne dátum a obe strany sa na ňom dohodnú. So zraniteľnosťou, ktorá sa už zneužíva v praxi, sa nakladá ako s incidentom ([Reakcia na bezpečnostné incidenty](/sk/docs/security-incident-response)).

## Uvedenie nálezcu

Potvrdené hlásenie sa uvedie v poznámkach k vydaniu alebo v bezpečnostnom upozornení pod menom alebo prezývkou, ktorú si nahlasovateľ zvolí. Rediacc neprevádzkuje platený program odmien za chyby.

## Súvisiace

- [Reakcia na bezpečnostné incidenty](/sk/docs/security-incident-response)
- [Zabezpečenie účtu a API](/sk/docs/account-security)
