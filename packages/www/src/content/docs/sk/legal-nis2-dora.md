---
title: "NIS2 a DORA"
description: "Ako Rediacc pristupuje k požiadavkám smernice EÚ o kybernetickej bezpečnosti NIS2 a nariadenia DORA o digitálnej prevádzkovej odolnosti."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: sk
sourceHash: "a0e6498565264559"
---

NIS2 a DORA stanovujú požiadavky na kybernetickú bezpečnosť a prevádzkovú odolnosť pre kritické odvetvia a finančný sektor EÚ. Rediacc dodáva technické opatrenia a dôkazy o incidentoch. Zaradenie medzi kľúčové subjekty, posúdenia rizík a podania zostávajú na organizácii.

## NIS2

[Smernica (EÚ) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) sa vzťahuje na „kľúčové“ a „dôležité“ subjekty.

| Požiadavka | Funkcia Rediacc |
|-------------|--------------------|
| Riadenie rizík (čl. 21) | Šifrovanie uložených údajov každého repozitára, izolácia každého repozitára, prístup k strojom iba cez SSH, auditný záznam. |
| Riešenie incidentov (čl. 21 ods. 2 písm. b)) | V platených balíkoch záznamy sieťových tokov každého repozitára na úrovni, ktorá sa preň zvolí, a časová os vyšetrovania. Záznamy tokov ukazujú objem a cieľ, nie obsah. |
| Kontinuita prevádzky (čl. 21 ods. 2 písm. c)) | `rdc repo push` a `rdc repo pull` do šifrovaných cieľov zálohovania a forky na návrat do predošlého stavu. |
| Dodávateľský reťazec (čl. 21 ods. 2 písm. d)) | Údaje repozitárov zostávajú na strojoch zákazníka, s výnimkou hosťovaných záloh a toho, čo čítajú [hosťovaná služba príkazov](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat. Hosťované zálohy sa ukladajú šifrované v spoločnosti Cloudflare, ktorá je z USA. Služba účtov Rediacc zostáva dodávateľom, ak ju neprevádzkuje zákazník. Pri Rediacc AI je Anthropic ďalším dodávateľom v reťazci. |
| Bezpečnosť siete (čl. 21 ods. 2 písm. e)) | Jeden démon Docker a jedna sieť na repozitár. |
| Šifrovanie (čl. 21 ods. 2 písm. h)) | Uložené údaje každého repozitára sú zašifrované jeho vlastným kľúčom. Úložisko konfigurácií sa šifruje na strane klienta. |
| Riadenie prístupu (čl. 21 ods. 2 písm. i)) | Kľúče SSH, tokeny API s rozsahom a viazaním na IP, voliteľné dvojfaktorové overenie. |
| Hlásenie incidentov (čl. 23) | Vyhlásenie incidentu spustí lehoty 24 hodín a 72 hodín. Mesiac na záverečnú správu plynie od oznámenia. |

### Hlásenie incidentov

Vyhlásenie incidentu zaznamená okamih, keď ste sa o ňom dozvedeli, a od neho spustí tri lehoty: 24 hodín na včasné varovanie, 72 hodín na oznámenie a jeden kalendárny mesiac po oznámení na záverečnú správu. Každá fáza sa pripraví ako podpísaná správa vo formátoch PDF, JSON a STIX 2.1 s mapou polí na smernicu.

Či je incident významný a čo sa odošle jednotke CSIRT alebo príslušnému orgánu, zostáva na posúdení a podaní zákazníka. Pozrite si [Reakciu na incidenty](/sk/docs/incident-response) a [Správy o incidentoch](/sk/docs/incident-reports).

## DORA

[Nariadenie (EÚ) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) sa vzťahuje na banky, poisťovne, investičné spoločnosti a poskytovateľov služieb kryptoaktív.

| Požiadavka | Funkcia Rediacc |
|-------------|--------------------|
| Riadenie rizík v oblasti IKT (čl. 6) | Šifrovanie, izolácia, auditný záznam a zálohovanie ako vrstva technických opatrení. |
| Ochrana (čl. 9) | Šifrovanie uložených údajov každého repozitára, izolácia každého repozitára, prístup iba cez SSH. |
| Detekcia (čl. 10) | Detektory anomálií vydajú bezpečnostné oznámenie pri nezvyčajnej prevádzke oproti naučenej základnej hodnote repozitára. Nedokazujú narušenie a pokrývajú iba repozitáre so zachytávaním tokov v platenom balíku. Auditný záznam umožňuje kontrolu podľa používateľov a tímov. |
| Reakcia a obnova (čl. 11) | Forky na návrat do predošlého stavu a skúšanie obnovy, plus zálohovanie do viacerých cieľov. |
| Riziko IKT tretích strán (čl. 28-30) | Údaje repozitárov zostávajú na infraštruktúre inštitúcie, s výnimkou hosťovaných záloh a toho, čo čítajú hosťovaná služba príkazov a AI chat. Hosťované zálohy sa ukladajú šifrované v spoločnosti Cloudflare, ktorá je z USA. Používanie služby účtov Rediacc možno aj tak bude potrebné evidovať ako službu IKT. |
| Testovanie odolnosti (čl. 24-27) | Testujte na forku namiesto produkcie. |

### Testovanie na forku

1. Vytvorte fork produkčného repozitára príkazom `rdc repo fork`.
2. Spustite testy na forku.
3. Odstráňte fork príkazom `rdc repo delete name:tag`.

Fork je kópia na tom istom stroji, ktorá obsahuje produkčné údaje, preto preň platia riadenie prístupu a prípadná anonymizácia rovnako ako pre produkciu.

## Súvisiace

- [Čo súlad skutočne vyžaduje](/sk/docs/legal-overview)
- [Ciele zálohovania](/sk/docs/backup-destinations)
- [Reakcia na bezpečnostné incidenty](/sk/docs/security-incident-response)
