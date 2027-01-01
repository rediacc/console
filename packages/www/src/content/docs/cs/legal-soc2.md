---
title: "Soulad se SOC 2"
description: "Jak auditní log, postup změn a řízení přístupu v Rediacc pomáhají doložit kritéria SOC 2 Trust Services Criteria."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: cs
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 je rámec pro atestaci od organizace AICPA. Auditor ověřuje, zda opatření organizace fungují vzhledem k pěti kritériím Trust Services Criteria: bezpečnost, dostupnost, integrita zpracování, důvěrnost a ochrana soukromí. Odkaz: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc nemá pro své nástroje provozované na vlastních serverech zprávu SOC 2 a nemůže zajistit, že organizace bude v souladu. Dodává technická opatření a důkazy, ze kterých si auditor může vybrat vzorky.

## Přiřazení ke kritériím

| Kritérium | Co nabízí Rediacc |
|----------|--------------------|
| Bezpečnost (CC6) | Šifrování uložených dat každého repozitáře zvlášť, přístup ke strojům pomocí klíčů SSH, jeden démon Dockeru a jedna síť na repozitář. Přihlašovací údaje jsou uložené v konfiguraci zákazníka. |
| Dostupnost (A1) | Šifrované zálohy pomocí `rdc repo push` a `rdc repo pull` a forky pro návrat zpět. Viz [Cíle záloh](/cs/docs/backup-destinations). |
| Integrita zpracování (PI1) | Hooky `up` a `down` v Rediaccfile zajišťují opakovatelné nasazení. `rdc repo admin validate` kontroluje integritu repozitáře. |
| Důvěrnost (C1) | Šifrování a izolace každého repozitáře zvlášť. Úložiště konfigurací se šifruje u klienta a server drží jen šifrový text. |
| Ochrana soukromí (P1-P8) | Data repozitářů zůstávají na strojích zákazníka, s výjimkou hostovaných záloh, které jsou šifrované, a toho, co čtou [hostovaná příkazová služba](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat. Šifrovací údaje jsou uložené v konfiguraci zákazníka. |

## Auditní záznam

Auditní log zaznamenává:

- **Ověřování identity.** Přihlášení, odhlášení, změny hesla, změny dvoufaktorového ověřování a odvolání relací.
- **Oprávnění.** Vytvoření a odvolání API tokenů, změny rolí a členství v týmu.
- **Konfigurace.** Push a pull úložiště konfigurací, správa členů a neúspěšné pokusy o přístup.
- **Licencování.** Vydávání licencí a změny předplatného.
- **Operace na strojích.** Vytvoření, spuštění, zastavení a odstranění repozitáře, fork, push a pull záloh, synchronizace souborů a terminálové relace.

Správci organizace filtrují podle typu a data na stránce Aktivita v portálu a exportují JSON pro vlastní nástroje. Viz [Zabezpečení účtu](/cs/docs/account-security).

## Řízení změn

Fork poskytuje přezkoumatelnou cestu změny vycházející ze stavu produkce.

1. Vytvořte fork produkčního repozitáře pomocí `rdc repo fork`.
2. Proveďte a otestujte změnu na forku.
3. Povyšte fork pomocí `rdc repo promote`.

Operace na strojích se zapisují do auditního logu s časovým razítkem a identitou toho, kdo je provedl. Schvalování a přezkum jsou vlastní proces organizace, protože log ukazuje, co se udělalo, ne zda to bylo schváleno.

## Řízení přístupu

- **Stroje.** Ověřování klíčem SSH.
- **API tokeny.** Omezená oprávnění a volitelná vazba na IP adresu. Když člen opustí tým, jeho tokeny se odvolají.
- **Repozitáře.** Přístup k jednomu repozitáři nedává přístup k jinému na stejném stroji.
- **Úložiště konfigurací.** Rotující tokeny a okamžité odebrání přístupu členovi. Viz [Úložiště konfigurací](/cs/docs/config-storage).

## Nastavení zabezpečení organizace
<!-- proof: settings-controls -->

Vlastníci a správci nastavují tato opatření pro celou organizaci na stránce Zabezpečení organizace v portálu. Export pro doložení souladu na této stránce uvádí u každého nastavení jeho aktuální hodnotu, hodnotu na každé úrovni zabezpečení a níže uvedená kritéria, takže auditor může export porovnat s touto tabulkou. Viz [Zabezpečení organizace](/cs/docs/organization-security).

| Nastavení | Klíč v exportu | Kritéria SOC 2 |
|---|---|---|
| Vyžadovat dvoufaktorové ověřování | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Lhůta pro dvoufaktorové ověřování (dny) | `identity.twoFactorGraceDays` | CC6.1 |
| Limit nečinnosti relace (minuty) | `session.idleMinutes` | CC6.1 |
| Délka relace (hodiny) | `session.absoluteHours` | CC6.1 |
| Max. platnost API tokenu (dny) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API tokeny musí mít konec platnosti | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Max. platnost oprávnění agenta (dny) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Připojené AI nesmějí žádat o odstranění originálů | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Max. okno bez dohledu (hodiny) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Povinné bezpečnostní e-maily | `notice.mandatorySecurityMails` | CC7.2 |
| Domény pro pozvánky | `membership.inviteDomains` | CC6.2 |
| Max. prodleva zámku úložiště (minuty) | `config.maxIdleLockMinutes` | CC6.1 |
| Max. okno pro schválení (minuty) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Režim Nebezpečně povolit | `config.dangerousAllow` | CC6.3, CC8.1 |
| Nové pozvání po změně klíče | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minimální dodatečné ověření | `config.stepupMinimum` | CC6.1 |
| Zakázané režimy AI | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Platnost propustky SSH (dny) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Převzetí repozitáře jinou organizací | `repository.takeover` | CC6.2, CC6.3 |
| Nejotevřenější stav při spuštění kopie aplikace | `exposure.copiesStart` | CC6.1, CC6.6 |
| Při kritické díře každou aplikaci automaticky zavřít | `exposure.autoClose` | CC6.6, CC7.3 |
| Nejotevřenější stav aplikace (zatím není v nabídce) | `exposure.appState` | CC6.6 |
| K odemčení vyžadovat přístupový klíč | `config.requirePasskey` | CC6.1 |
| Samostatný schvalovací klíč | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Izolace týmů | `config.teamIsolation` | CC6.1, CC6.3 |
| Bezpečnostní kontakt | `notice.securityContact` | CC7.3 |

## Související

- [Přehled souladu s předpisy](/cs/docs/legal-overview)
- [Model zabezpečení](/cs/docs/security-model)
- [Repozitáře](/cs/docs/repositories)
