---
title: "Čo súlad skutočne vyžaduje"
description: "Ako architektúra Rediacc na vlastných serveroch zodpovedá hlavným rámcom súladu a kde zostáva zodpovednosť na zákazníkovi."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: sk
sourceHash: "3ac5b816ec5cb564"
---

Rediacc beží na vlastných strojoch zákazníka. Údaje repozitárov zostávajú na týchto strojoch počas forkov aj nasadení a zákazník je ich prevádzkovateľom aj sprostredkovateľom. Pri tom, čo čítajú [hosťovaná služba príkazov](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat, keď ich zákazník používa, je sprostredkovateľom Rediacc. Hosťované zálohy sa ukladajú šifrované a kľúče má zákazník. Stránky v tejto časti priraďujú technické funkcie Rediacc ku konkrétnym predpisom s odkazmi na oficiálne znenie.

Tieto stránky opisujú, ako architektúra podporuje splnenie požiadavky. Žiadna z nich nie je právnym poradenstvom ani certifikáciou. Zásady, postupy, školenia a audity tretích strán zostávajú úlohou zákazníka.

## Rámce

| Rámec | Rozsah | Stránka |
|-----------|-------|------|
| GDPR | Ochrana údajov v EÚ | [GDPR](/sk/docs/legal-gdpr) |
| SOC 2 | Kritériá dôveryhodných služieb | [SOC 2](/sk/docs/legal-soc2) |
| HIPAA | Zdravotné informácie v USA | [HIPAA](/sk/docs/legal-hipaa) |
| CCPA | Práva na súkromie v Kalifornii | [CCPA](/sk/docs/legal-ccpa) |
| ISO 27001 | Opatrenia informačnej bezpečnosti | [ISO 27001](/sk/docs/legal-iso27001) |
| PCI DSS | Údaje platobných kariet | [PCI DSS](/sk/docs/legal-pci-dss) |
| NIS2 a DORA | Kybernetická bezpečnosť a finančná odolnosť v EÚ | [NIS2 a DORA](/sk/docs/legal-nis2-dora) |
| Zákony o umiestnení údajov | PIPL, LGPD, KVKK, PIPA a ďalšie | [Dátová suverenita](/sk/docs/legal-data-sovereignty) |

## Spoločné základy

Každá stránka rámca vychádza z rovnakých funkcií.

- **Šifrovanie uložených údajov.** Uložené údaje každého repozitára sú zašifrované jeho vlastným kľúčom. Prihlasovacie údaje repozitára sa uchovávajú v konfigurácii zákazníka.
- **Izolácia.** Každý repozitár beží vo vlastnom démone Docker s vlastnou sieťou, takže kontajnery rôznych repozitárov spolu nekomunikujú.
- **Lokálne forky.** `rdc repo fork` vytvorí kópiu na tom istom stroji za niekoľko sekúnd, bez prenosu po sieti.
- **Šifrované zálohovanie.** `rdc repo push` a `rdc repo pull` prenášajú šifrované zväzky cez SSH. Pozrite si [Ciele zálohovania](/sk/docs/backup-destinations).
- **Auditný záznam.** Zaznamenávajú sa prihlásenia, tokeny API, operácie úložiska konfigurácií, licencovanie a operácie CLI na strojoch. Správcovia organizácie ich čítajú na stránke aktivity v portáli; export poskytne podpora na požiadanie.
- **Voliteľné úložisko konfigurácií.** Konfigurácie sa pred nahraním šifrujú na strane klienta a server drží iba šifrovaný text. Pozrite si [Úložisko konfigurácií](/sk/docs/config-storage).
- **Dôkazy o incidentoch.** Platené balíky pridávajú lehoty incidentu. Záznamy sieťových tokov každého repozitára sú plánované a v účtoch hosťovaných v Rediacc zatiaľ nie sú dostupné. Pozrite si [Reakciu na incidenty](/sk/docs/incident-response).

## Čo pokryté nie je

Službu účtov (portál, licencovanie, auditný záznam, úložisko konfigurácií) prevádzkuje Rediacc v spoločnosti Cloudflare, ktorá je z USA, a spracúva údaje účtov, napríklad e-mailové adresy členov a auditné udalosti. O tom, kde tieto údaje sú, rozhoduje zvolený región: pozrite si [Dátové regióny](/sk/docs/data-regions).

## Prijatie podmienok

Stránka Obchodné podmienky na adrese **/account/terms** zaznamenáva, že člen prijal aktuálne podmienky. Zobrazí sa, keď nadobudne účinnosť nová verzia. Účet, ktorý ich už prijal, vidí prijatú verziu s ovládacím prvkom **Pokračovať**.

- **Prijať a pokračovať** uloží prijatie aktuálnej verzie a vráti vás na požadovanú stránku.
- **Zobraziť** otvorí zverejnené Obchodné podmienky a Zásady ochrany osobných údajov, z oznámenia o aktualizácii a z karty Právne informácie v nastaveniach účtu. Karta uvádza aj všetky zverejnené verzie a dátum prijatia členom.

## Súvisiace

- [Architektúra](/sk/docs/architecture)
- [Repozitáre](/sk/docs/repositories)
- [Zabezpečenie účtu a API](/sk/docs/account-security)
