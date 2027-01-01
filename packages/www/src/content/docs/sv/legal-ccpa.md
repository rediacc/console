---
title: "Efterlevnad av CCPA"
description: "Hur Rediaccs självhostade modell möter kraven i California Consumer Privacy Act på skydd av konsumenters uppgifter."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: sv
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California Consumer Privacy Act (CCPA) är en delstatslag som ger konsumenter i Kalifornien rättigheter över sina personuppgifter, bland annat rätten att få veta vilka uppgifter som samlas in, rätten att få dem raderade och rätten att säga nej till att de säljs.

Referens: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Konsumenternas rättigheter

CCPA handlar om konsumenters rättigheter kring personuppgifter. Rediacc är ett självhostat verktyg som körs i din egen infrastruktur, inte en tredjepartstjänst som samlar in eller säljer konsumentdata. Tabellen nedan visar för varje rättighet i CCPA hur Rediacc hjälper din organisation att följa lagen.

| Rätt enligt CCPA | Krav | Vad Rediacc ger |
|-----------|-------------|-------------------|
| Rätten att få veta (1798.100) | Ange kategorierna av insamlade uppgifter och ändamålen | Granskningsloggar följer alla dataåtgärder. Självhostat: din organisation har full insyn i vilka data som finns i varje repository. |
| Rätten till radering (1798.105) | Radera konsumentens personuppgifter på begäran | `rdc repo delete` stoppar en app och tar bort dess krypterade volym efter minst 7 dagar. För att radera den utan denna väntetid lägger en person vid en terminal till `--now`. En fork tas bort direkt. [Radering](/sv/docs/legal-gdpr#erasure) namnger de kopior som ligger kvar tills de har hanterats. |
| Rätten att säga nej (1798.120) | Inte sälja eller dela personuppgifter | Repositoryns data stannar på kundens servrar. Rediacc får dem bara som krypterade säkerhetskopior, om kunden använder dess lagring för säkerhetskopior, och som det som den hostade kommandotjänsten och AI-chatten läser, om kunden använder dem. Rediacc säljer inte personuppgifter. Konfigurationslagret krypteras hos klienten, så att dess server inte kan läsa det. |
| Datasäkerhet (1798.150) | Vidta rimliga säkerhetsåtgärder | AES-256-kryptering i vila per repository, nätverksisolering, åtkomst endast via SSH, isolerade Docker-daemoner, granskningsloggning. Konfigurationslagret krypteras hos klienten. |

## Status som tjänsteleverantör

Rediacc har ingen åtkomst till konsumentdata i kundens repositoryn, utom det som [den hostade kommandotjänsten](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) och AI-chatten läser när kunden använder dem. Kundens IT-team driver Rediacc i kundens egen infrastruktur. Företaget Rediacc får däremot kontouppgifter, licensuppgifter och telemetri, så som [integritetspolicyn](/sv/privacy-policy) anger, samt krypterade konfigurationer och säkerhetskopior om kunden använder lagringen hos Rediacc. Det innebär följande:

- Utan den hostade kommandotjänsten och AI-chatten behandlar Rediacc inte repositorydata på kundens maskiner
- För de hostade tjänsterna, till exempel lagring av konfigurationer och säkerhetskopior, den hostade kommandotjänsten och AI-chatten, gäller [personuppgiftsbiträdesavtalet](/sv/data-processing-agreement)
- Dina skyldigheter enligt CCPA gäller mellan din organisation och dina konsumenter

## Inventering av data

Varje Rediacc-repository är en avgränsad, krypterad dataenhet med ett unikt GUID. Du kan inventera exakt vilka data som finns var:

- `rdc machine status <machine> --repositories` listar alla repositoryn på en maskin med storlek och monteringsstatus
- Varje repository är isolerat på filsystems-, nätverks- och containernivå
- Forkarnas släktskap spåras, så att du kan hitta alla kopior av en datamängd

CCPA kräver kartläggning av data. Rediaccs repositorymodell ger den: ett GUID per datamängd, som kan listas per maskin, och forkarnas härkomst spåras.
