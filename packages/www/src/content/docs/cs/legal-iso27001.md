---
title: "Soulad s ISO 27001"
description: "Jak Rediacc odpovídá opatřením z přílohy A normy ISO 27001 pro správu aktiv, kryptografii, zálohování, protokolování a zabezpečení sítě."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: cs
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 je mezinárodní norma pro systémy řízení bezpečnosti informací (ISMS). Odkaz: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc je jednou ze součástí technických opatření v ISMS. Nepokrývá všechna opatření a organizaci necertifikuje. Tabulka ukazuje opatření, která podporuje.

## Mapování na přílohu A

Vydání z roku 2022 dělí opatření v příloze A na organizační, personální, fyzická a technologická. Označení níže uvádějí téma opatření.

| Téma opatření | Schopnost Rediacc |
|---------------|--------------------|
| Soupis aktiv | Každý repozitář má jedinečný GUID. `rdc machine status <machine> --repositories` vypíše repozitáře na stroji. |
| Kryptografie | Každý repozitář je v klidu zašifrován vlastním klíčem. Vzdálené operace probíhají přes SSH. Úložiště konfigurací se šifruje na straně klienta. |
| Řízení přístupu | Klíče SSH, API tokeny s vazbou na IP adresu a omezením na tým, volitelné dvoufaktorové ověřování. |
| Zálohování | `rdc repo push` a `rdc repo pull` do šifrovaných cílů. `rdc repo admin validate` kontroluje integritu. Viz [Cíle záloh](/cs/docs/backup-destinations). |
| Protokolování a monitorování | Auditní log zaznamenává ověřování, API tokeny, úložiště konfigurací, licencování a operace se stroji. `rdc machine status` ukazuje stav stroje. |
| Zabezpečení sítě | Jeden démon Dockeru a jedna síť na repozitář, takže repozitáře spolu nekomunikují. |
| Bezpečný vývoj | Forky poskytují testovací prostředí odpovídající produkci. Fork dál obsahuje produkční data, dokud nejsou anonymizována. |

## Správa aktiv

Každý repozitář je samostatné aktivum:

- Má GUID přidělený při vytvoření.
- `rdc machine status <machine> --repositories` ukazuje repozitáře na jednotlivých strojích.
- Vazby mezi forky zaznamenávají, odkud klonované prostředí pochází.

## Řízení změn

Postup s forkem zapadá do procesu řízení změn:

1. **Fork.** `rdc repo fork` zkopíruje produkční repozitář.
2. **Test.** Změnu použijte a ověřte na forku.
3. **Nasazení do produkce.** `rdc repo promote` nasadí fork na místo produkce.
4. **Audit.** Auditní log zaznamenává každou operaci s časovou značkou a identitou toho, kdo ji provedl.

Auditní log ukazuje, co bylo provedeno, ne zda byla změna schválena. Schvalování zůstává součástí vlastního procesu organizace.

## Monitorování

- Export auditního logu podporuje pravidelné bezpečnostní kontroly.
- `rdc machine status <machine> --system` ukazuje stav stroje.
- `rdc repo admin validate` ověřuje integritu repozitáře po neočekávaném vypnutí nebo po záloze.

## Bezpečnostní nastavení organizace
<!-- proof: settings-controls -->

Tato opatření nastavují vlastníci a správci pro celou organizaci na stránce Zabezpečení organizace v portálu. Export pro doložení souladu na této stránce uvádí u každého nastavení jeho aktuální hodnotu, jeho hodnotu na každé úrovni zabezpečení a níže uvedená opatření z přílohy A, takže auditor může export namátkově porovnat s touto tabulkou. Viz [Zabezpečení organizace](/cs/docs/organization-security).

| Nastavení | Klíč v exportu | Opatření z přílohy A |
|---|---|---|
| Vyžadovat dvoufaktorové ověřování | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Lhůta pro dvoufaktorové ověřování (dny) | `identity.twoFactorGraceDays` | A.8.5 |
| Limit nečinnosti relace (minuty) | `session.idleMinutes` | A.8.5 |
| Délka relace (hodiny) | `session.absoluteHours` | A.8.5 |
| Max. platnost API tokenu (dny) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API tokeny musí mít konec platnosti | `token.apiExpiryRequired` | A.5.18 |
| Max. platnost oprávnění agenta (dny) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Připojené AI nesmějí žádat o odstranění originálů | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Max. okno bez dohledu (hodiny) | `console.unattendedMaxHours` | A.8.2 |
| Povinné bezpečnostní e-maily | `notice.mandatorySecurityMails` | A.8.15 |
| Domény pro pozvánky | `membership.inviteDomains` | A.5.16 |
| Max. prodleva zámku úložiště (minuty) | `config.maxIdleLockMinutes` | A.8.5 |
| Max. okno pro schválení (minuty) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Režim Nebezpečně povolit | `config.dangerousAllow` | A.8.2 |
| Nové pozvání po změně klíče | `config.reinviteAfterKeyChange` | A.5.18 |
| Minimální dodatečné ověření | `config.stepupMinimum` | A.5.17, A.8.5 |
| Zakázané režimy AI | `console.aiModesDisabled` | A.8.2 |
| Platnost propustky SSH (dny) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Převzetí repozitáře jinou organizací | `repository.takeover` | A.5.15, A.5.18 |
| Nejotevřenější stav při spuštění kopie aplikace | `exposure.copiesStart` | A.5.15 |
| Při kritické díře každou aplikaci automaticky zavřít | `exposure.autoClose` | A.8.16 |
| Nejotevřenější stav aplikace (zatím není v nabídce) | `exposure.appState` | A.5.15 |
| K odemčení vyžadovat přístupový klíč | `config.requirePasskey` | A.8.5 |
| Samostatný schvalovací klíč | `config.requireSeparateApprovalKey` | A.8.2 |
| Izolace týmů | `config.teamIsolation` | A.5.15 |
| Bezpečnostní kontakt | `notice.securityContact` | A.5.24 |

## Související

- [Přehled souladu s předpisy](/cs/docs/legal-overview)
- [Architektura](/cs/docs/architecture)
- [Repozitáře](/cs/docs/repositories)
