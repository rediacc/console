---
title: "Co soulad s předpisy skutečně vyžaduje"
description: "Jak architektura Rediacc provozovaná na vlastních serverech odpovídá hlavním rámcům pro soulad s předpisy a kde zůstává odpovědnost na zákazníkovi."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: cs
sourceHash: "3ac5b816ec5cb564"
---

Rediacc běží na vlastních strojích zákazníka. Data repozitářů zůstávají při vytváření forků i při nasazení na těchto strojích a zákazník je jejich správcem i zpracovatelem. U toho, co čtou [hostovaná příkazová služba](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat, když je zákazník používá, je zpracovatelem Rediacc. Hostované zálohy se ukládají šifrované a klíče má zákazník. Stránky v této části přiřazují technické možnosti Rediacc ke konkrétním předpisům a odkazují na oficiální texty.

Tyto stránky popisují, jak architektura podporuje daný požadavek. Žádná z nich není právní poradenství ani certifikace. Zásady, postupy, školení a audity třetích stran zůstávají na zákazníkovi.

## Rámce

| Rámec | Oblast | Stránka |
|-----------|-------|------|
| GDPR | Ochrana údajů v EU | [GDPR](/cs/docs/legal-gdpr) |
| SOC 2 | Kritéria pro důvěryhodné služby | [SOC 2](/cs/docs/legal-soc2) |
| HIPAA | Zdravotní údaje v USA | [HIPAA](/cs/docs/legal-hipaa) |
| CCPA | Práva na soukromí v Kalifornii | [CCPA](/cs/docs/legal-ccpa) |
| ISO 27001 | Opatření bezpečnosti informací | [ISO 27001](/cs/docs/legal-iso27001) |
| PCI DSS | Údaje o platebních kartách | [PCI DSS](/cs/docs/legal-pci-dss) |
| NIS2 a DORA | Kybernetická bezpečnost EU a odolnost finančního sektoru | [NIS2 a DORA](/cs/docs/legal-nis2-dora) |
| Zákony o umístění dat | PIPL, LGPD, KVKK, PIPA a další | [Datová suverenita](/cs/docs/legal-data-sovereignty) |

## Společné základy

Stránka každého rámce se opírá o stejné možnosti.

- **Šifrování uložených dat.** Uložená data každého repozitáře jsou šifrována jeho vlastním klíčem. Přístupové údaje repozitářů jsou uložené v konfiguraci zákazníka.
- **Izolace.** Každý repozitář běží pod vlastním démonem Dockeru s vlastní sítí, takže kontejnery různých repozitářů spolu nekomunikují.
- **Místní forky.** `rdc repo fork` vytvoří během několika sekund kopii na stejném stroji, bez přenosu po síti.
- **Šifrované zálohy.** `rdc repo push` a `rdc repo pull` přenášejí šifrované svazky přes SSH. Viz [Cíle záloh](/cs/docs/backup-destinations).
- **Auditní log.** Zaznamenává se ověřování totožnosti, API tokeny, operace s úložištěm konfigurací, licencování a operace CLI se stroji. Správci organizace je čtou na stránce Aktivita v portálu, export poskytne na požádání podpora.
- **Volitelné úložiště konfigurací.** Konfigurace se před nahráním šifrují na straně klienta a server drží jen šifrovaný text. Viz [Úložiště konfigurací](/cs/docs/config-storage).
- **Důkazy k incidentům.** Placené tarify přidávají lhůty pro incidenty. Záznamy síťových toků každého repozitáře jsou plánované a na účtech, které hostuje Rediacc, zatím nejsou dostupné. Viz [Reakce na incident](/cs/docs/incident-response).

## Co pokryto není

Službu účtů (portál, licencování, auditní log, úložiště konfigurací) provozuje Rediacc u Cloudflare, americké společnosti, a zpracovává údaje o účtu, například e-mailové adresy členů a auditní události. Kde tato data leží, rozhoduje zvolený region: viz [Datové regiony](/cs/docs/data-regions).

## Přijetí podmínek

Stránka Obchodní podmínky na adrese **/account/terms** zaznamenává, že člen přijal aktuální Obchodní podmínky. Zobrazí se, když začne platit nová verze. Účet, který je už přijal, vidí přijatou verzi s tlačítkem **Pokračovat**.

- **Přijmout a pokračovat** uloží přijetí aktuální verze a vrátí vás na požadovanou stránku.
- **Zobrazit** otevře zveřejněné Obchodní podmínky a Zásady ochrany osobních údajů, a to z oznámení o aktualizaci i z karty Právní informace v nastavení účtu. Karta také uvádí všechny zveřejněné verze a datum, kdy je člen přijal.

## Související

- [Architektura](/cs/docs/architecture)
- [Repozitáře](/cs/docs/repositories)
- [Zabezpečení účtu](/cs/docs/account-security)
