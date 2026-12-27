---
title: "Soulad s CCPA"
description: "Jak model Rediacc provozovaný na vlastních serverech pomáhá plnit požadavky zákona California Consumer Privacy Act na ochranu údajů spotřebitelů."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: cs
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California Consumer Privacy Act (CCPA) je zákon státu Kalifornie, který dává kalifornským spotřebitelům práva k jejich osobním údajům, včetně práva vědět, jaké údaje se shromažďují, práva na jejich odstranění a práva odmítnout jejich prodej.

Reference: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Mapování práv spotřebitelů

CCPA se zaměřuje na práva spotřebitelů týkající se osobních údajů. Rediacc je nástroj, který provozujete sami na vlastní infrastruktuře, ne služba třetí strany, která shromažďuje nebo prodává údaje spotřebitelů. Následující tabulka ukazuje, jak Rediacc podporuje vaši organizaci při plnění práv podle CCPA.

| Právo podle CCPA | Požadavek | Možnosti Rediacc |
|-----------|-------------|-------------------|
| Právo vědět (1798.100) | Sdělit kategorie shromažďovaných údajů a účely | Auditní logy zaznamenávají všechny operace s daty. Vlastní provoz: vaše organizace si ponechává úplný přehled o tom, jaká data jsou v každém repozitáři. |
| Právo na odstranění (1798.105) | Na žádost odstranit osobní údaje spotřebitele | `rdc repo delete` zastaví aplikaci a její šifrovaný svazek odstraní po nejméně 7 dnech. Má-li se vymazat bez tohoto čekání, přidá člověk u terminálu `--now`. Fork se odstraní ihned. Oddíl [Výmaz](/cs/docs/legal-gdpr#erasure) jmenuje kopie, které zůstávají, dokud se o ně někdo nepostará. |
| Právo odmítnout (1798.120) | Osobní údaje neprodávat ani nesdílet | Data repozitářů zůstávají na serverech zákazníka. Rediacc je dostává jen jako šifrované zálohy, pokud zákazník používá jeho hostované úložiště záloh, a jako to, co čtou hostovaná příkazová služba a AI chat, pokud je zákazník používá. Rediacc osobní údaje neprodává. Konfigurace se šifrují na straně klienta, takže je server úložiště konfigurací nedokáže přečíst. |
| Zabezpečení dat (1798.150) | Zavést přiměřená bezpečnostní opatření | Šifrování uložených dat AES-256 pro každý repozitář, izolace sítě, přístup jen přes SSH, izolovaní démoni Dockeru, auditní log. Úložiště konfigurací se šifruje na straně klienta. |

## Postavení poskytovatele služeb

Rediacc nemá přístup k údajům spotřebitelů v repozitářích zákazníka, s výjimkou toho, co čtou [hostovaná příkazová služba](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat, když je zákazník používá. Rediacc provozuje IT tým zákazníka na vlastní infrastruktuře zákazníka. Společnost Rediacc však dostává údaje o účtu, licenční údaje a telemetrii, jak uvádějí [zásady ochrany osobních údajů](/cs/privacy-policy), a šifrované konfigurace a zálohy, pokud zákazník používá její hostované úložiště. Z toho plyne:

- Bez hostované příkazové služby a AI chatu Rediacc data repozitářů na strojích zákazníka nezpracovává
- Na hostované služby, například úložiště konfigurací a záloh, hostovanou příkazovou službu a AI chat, se vztahuje [smlouva o zpracování osobních údajů](/cs/data-processing-agreement)
- Vaše povinnosti podle CCPA platí mezi vaší organizací a vašimi spotřebiteli

## Soupis dat

Každý repozitář Rediacc je samostatná šifrovaná jednotka dat s jedinečným GUID. Můžete tak přesně sepsat, jaká data kde jsou:

- `rdc machine status <machine> --repositories` vypíše všechny repozitáře na stroji s velikostí a stavem připojení
- Každý repozitář je izolovaný na úrovni souborového systému, sítě i kontejnerů
- Vztahy mezi forky se sledují, takže dokážete najít všechny kopie datové sady

CCPA vyžaduje mapování dat. Model repozitářů Rediacc ho poskytuje: každá datová sada má jedno GUID, datové sady lze vypsat pro každý stroj a původ forků se sleduje.
