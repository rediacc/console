---
title: "Súlad s ISO 27001"
description: "Ako Rediacc zodpovedá opatreniam z prílohy A normy ISO 27001 pre správu aktív, kryptografiu, zálohovanie, zaznamenávanie udalostí a sieťovú bezpečnosť."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: sk
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 je medzinárodná norma pre systémy riadenia informačnej bezpečnosti (ISMS). Odkaz: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc je jednou zo súčastí technických opatrení v ISMS. Nepokrýva všetky opatrenia a necertifikuje organizáciu. Tabuľka uvádza opatrenia, ktoré podporuje.

## Priradenie k prílohe A

Vydanie z roku 2022 delí prílohu A na organizačné, personálne, fyzické a technologické opatrenia. Označenia nižšie pomenúvajú tému opatrenia.

| Téma opatrenia | Funkcia Rediacc |
|---------------|--------------------|
| Evidencia aktív | Každý repozitár má jedinečný GUID. `rdc machine status <machine> --repositories` vypíše repozitáre na stroji. |
| Kryptografia | Každý repozitár je uložený zašifrovaný vlastným kľúčom. Vzdialené operácie bežia cez SSH. Úložisko konfigurácií sa šifruje na strane klienta. |
| Riadenie prístupu | Kľúče SSH, tokeny API s viazaním na IP adresu a obmedzením na tím, voliteľné dvojfaktorové overenie. |
| Zálohovanie | `rdc repo push` a `rdc repo pull` do šifrovaných cieľov. `rdc repo admin validate` kontroluje integritu. Pozrite si [Ciele zálohovania](/sk/docs/backup-destinations). |
| Zaznamenávanie a monitorovanie | Auditný záznam zaznamenáva overovanie, tokeny API, úložisko konfigurácií, licencovanie a operácie na strojoch. `rdc machine status` zobrazuje stav stroja. |
| Sieťová bezpečnosť | Jeden démon Docker a jedna sieť na repozitár, takže repozitáre medzi sebou nekomunikujú. |
| Bezpečný vývoj | Forky poskytujú testovacie prostredia zhodné s produkčnými. Fork stále obsahuje produkčné údaje, ak ich neodstránite alebo neanonymizujete. |

## Správa aktív

Každý repozitár je samostatné aktívum:

- Pri vytvorení dostane GUID.
- `rdc machine status <machine> --repositories` zobrazuje repozitáre na každom stroji.
- Vzťahy medzi forkmi zaznamenávajú, odkiaľ naklonované prostredie pochádza.

## Riadenie zmien

Postup s forkmi zapadá do procesu riadenia zmien:

1. **Fork.** `rdc repo fork` skopíruje produkčný repozitár.
2. **Test.** Zmenu uplatnite a overte na forku.
3. **Povýšenie.** `rdc repo promote` nasadí fork na miesto produkcie.
4. **Audit.** Auditný záznam zaznamenáva každú operáciu s časovou pečiatkou a identitou, ktorá ju vykonala.

Auditný záznam ukazuje, čo sa urobilo, nie či bola zmena schválená. Schvaľovanie zostáva vo vlastnom procese organizácie.

## Monitorovanie

- Export auditného záznamu podporuje pravidelné bezpečnostné kontroly.
- `rdc machine status <machine> --system` zobrazuje stav stroja.
- `rdc repo admin validate` overí integritu repozitára po neočakávanom vypnutí alebo zálohe.

## Bezpečnostné nastavenia organizácie

Vlastníci a správcovia nastavujú tieto opatrenia pre celú organizáciu na stránke Zabezpečenie organizácie v portáli. Export pre súlad s predpismi na tejto stránke uvádza pri každom nastavení aktuálnu hodnotu, hodnotu na každej úrovni zabezpečenia a nižšie uvedené opatrenia z prílohy A, takže audítor môže export vzorkovo porovnať s touto tabuľkou. Pozrite si [Zabezpečenie organizácie](/sk/docs/organization-security).

| Nastavenie | Kľúč v exporte | Opatrenia z prílohy A |
|---|---|---|
| Vyžadovať dvojfaktorové overenie | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Dodatočná lehota pre dvojfaktorové overenie (dni) | `identity.twoFactorGraceDays` | A.8.5 |
| Časový limit nečinnosti relácie (minúty) | `session.idleMinutes` | A.8.5 |
| Trvanie relácie (hodiny) | `session.absoluteHours` | A.8.5 |
| Maximum pre token API (dni) | `token.apiMaxDays` | A.5.17, A.8.5 |
| Tokeny API musia mať obmedzenú platnosť | `token.apiExpiryRequired` | A.5.18 |
| Maximum pre povolenie agenta (dni) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Pripojené AI nesmú žiadať o odstránenie originálov | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Maximum okna bez dozoru (hodiny) | `console.unattendedMaxHours` | A.8.2 |
| Povinné bezpečnostné e-maily | `notice.mandatorySecurityMails` | A.8.15 |
| Domény pre pozvánky | `membership.inviteDomains` | A.5.16 |
| Maximum zámku úložiska pri nečinnosti (minúty) | `config.maxIdleLockMinutes` | A.8.5 |
| Maximum okna na schválenie (minúty) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Rizikové povolenie | `config.dangerousAllow` | A.8.2 |
| Po zmene kľúča pozvať znova | `config.reinviteAfterKeyChange` | A.5.18 |
| Minimum dodatočného overenia | `config.stepupMinimum` | A.5.17, A.8.5 |
| Zakázané režimy AI | `console.aiModesDisabled` | A.8.2 |
| Platnosť priepustky SSH (dni) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Prevzatie repozitára inou organizáciou | `repository.takeover` | A.5.15, A.5.18 |
| Najotvorenejší stav kópie aplikácie pri spustení | `exposure.copiesStart` | A.5.15 |
| Automaticky zatvoriť každú aplikáciu pri kritickej zraniteľnosti | `exposure.autoClose` | A.8.16 |
| Najotvorenejší stav aplikácie (zatiaľ sa neponúka) | `exposure.appState` | A.5.15 |
| Na odomknutie vyžadovať prístupový kľúč | `config.requirePasskey` | A.8.5 |
| Samostatný schvaľovací kľúč | `config.requireSeparateApprovalKey` | A.8.2 |
| Izolácia tímov | `config.teamIsolation` | A.5.15 |
| Bezpečnostný kontakt | `notice.securityContact` | A.5.24 |

## Súvisiace

- [Čo súlad skutočne vyžaduje](/sk/docs/legal-overview)
- [Architektúra](/sk/docs/architecture)
- [Repozitáre](/sk/docs/repositories)
