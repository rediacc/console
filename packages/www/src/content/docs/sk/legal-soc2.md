---
title: "Súlad so SOC 2"
description: "Ako auditný záznam, pracovný postup pri zmenách a riadenie prístupu v Rediacc podporujú dôkazy ku kritériám SOC 2 Trust Services Criteria."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: sk
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 je atestačný rámec od AICPA. Audítor preveruje, či opatrenia organizácie spĺňajú päť kritérií Trust Services Criteria: bezpečnosť, dostupnosť, integrita spracovania, dôvernosť a ochrana súkromia. Referencia: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc nemá správu SOC 2 pre nástroje na vlastných serveroch a nedokáže zabezpečiť, že organizácia bude v súlade. Poskytuje technické opatrenia a dôkazy, ktoré môže audítor preveriť na vzorke.

## Priradenie ku kritériám

| Kritérium | Funkcia Rediacc |
|----------|--------------------|
| Bezpečnosť (CC6) | Šifrovanie uložených údajov pre každý repozitár, prístup na stroje pomocou kľúčov SSH, jeden démon Docker a jedna sieť na repozitár. Prihlasovacie údaje sa uchovávajú v konfigurácii zákazníka. |
| Dostupnosť (A1) | Šifrované zálohy pomocou `rdc repo push` a `rdc repo pull` a forky na návrat k predchádzajúcemu stavu. Pozrite si stránku [Ciele zálohovania](/sk/docs/backup-destinations). |
| Integrita spracovania (PI1) | Hooky `up` a `down` v súbore Rediaccfile robia nasadenia opakovateľnými. `rdc repo admin validate` kontroluje integritu repozitára. |
| Dôvernosť (C1) | Šifrovanie a izolácia pre každý repozitár. Úložisko konfigurácií sa šifruje na strane klienta a server uchováva iba šifrovaný text. |
| Ochrana súkromia (P1-P8) | Údaje repozitárov zostávajú na strojoch zákazníka, s výnimkou hosťovaných záloh, ktoré sú šifrované, a toho, čo čítajú [hosťovaná služba príkazov](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat. Prístupové údaje k šifrovaniu sa uchovávajú v konfigurácii zákazníka. |

## Auditná stopa

Auditný záznam zaznamenáva:

- **Overovanie.** Prihlásenie, odhlásenie, zmeny hesla, zmeny dvojfaktorového overenia a zrušenie relácie.
- **Autorizácia.** Vytvorenie a odvolanie tokenov API, zmeny rolí a členstvo v tímoch.
- **Konfigurácia.** Odoslanie do úložiska konfigurácií a stiahnutie z neho, správa členov a neúspešné pokusy o prístup.
- **Licencie.** Vydávanie licencií a zmeny predplatného.
- **Operácie na strojoch.** Vytvorenie, spustenie, zastavenie a odstránenie repozitára, fork, odoslanie a stiahnutie zálohy, synchronizácia súborov a relácie terminálu.

Správcovia organizácie filtrujú záznamy podľa typu a dátumu na stránke Aktivita v portáli a exportujú JSON pre vlastné nástroje. Pozrite si stránku [Zabezpečenie účtu a API](/sk/docs/account-security).

## Riadenie zmien

Fork poskytuje preskúmateľnú cestu zmeny, ktorá vychádza z produkčného stavu.

1. Vytvorte fork produkčného repozitára pomocou `rdc repo fork`.
2. Zmenu vykonajte a otestujte na forku.
3. Povýšte fork pomocou `rdc repo promote`.

Operácie na strojoch sa zapisujú do auditného záznamu s časovou pečiatkou a identitou toho, kto ich vykonal. Schvaľovanie a kontrola sú vlastným procesom organizácie, pretože protokol ukazuje, čo sa urobilo, nie či to bolo schválené.

## Riadenie prístupu

- **Stroje.** Overovanie kľúčom SSH.
- **Tokeny API.** Obmedzené oprávnenia a voliteľná väzba na IP adresu. Keď člen opustí tím, tokeny sa zrušia.
- **Repozitáre.** Prístup k jednému repozitáru nedáva prístup k inému na tom istom stroji.
- **Úložisko konfigurácií.** Rotujúce tokeny a okamžité odobratie prístupu členovi. Pozrite si stránku [Úložisko konfigurácií](/sk/docs/config-storage).

## Bezpečnostné nastavenia organizácie

Vlastníci a správcovia nastavujú tieto opatrenia pre celú organizáciu na stránke Zabezpečenie organizácie v portáli. Export pre súlad s predpismi na tejto stránke uvádza každé nastavenie s aktuálnou hodnotou, s hodnotou na každej úrovni zabezpečenia a s kritériami uvedenými nižšie, takže audítor môže vzorku z exportu porovnať s touto tabuľkou. Pozrite si stránku [Zabezpečenie organizácie](/sk/docs/organization-security).

| Nastavenie | Kľúč v exporte | Kritériá SOC 2 |
|---|---|---|
| Vyžadovať dvojfaktorové overenie | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Dodatočná lehota pre dvojfaktorové overenie (dni) | `identity.twoFactorGraceDays` | CC6.1 |
| Časový limit nečinnosti relácie (minúty) | `session.idleMinutes` | CC6.1 |
| Trvanie relácie (hodiny) | `session.absoluteHours` | CC6.1 |
| Maximum pre token API (dni) | `token.apiMaxDays` | CC6.1, CC6.2 |
| Tokeny API musia mať obmedzenú platnosť | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Maximum pre povolenie agenta (dni) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Pripojené AI nesmú žiadať o odstránenie originálov | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Maximum okna bez dozoru (hodiny) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Povinné bezpečnostné e-maily | `notice.mandatorySecurityMails` | CC7.2 |
| Domény pre pozvánky | `membership.inviteDomains` | CC6.2 |
| Maximum zámku úložiska pri nečinnosti (minúty) | `config.maxIdleLockMinutes` | CC6.1 |
| Maximum okna na schválenie (minúty) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Rizikové povolenie | `config.dangerousAllow` | CC6.3, CC8.1 |
| Po zmene kľúča pozvať znova | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minimum dodatočného overenia | `config.stepupMinimum` | CC6.1 |
| Zakázané režimy AI | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Platnosť priepustky SSH (dni) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Prevzatie repozitára inou organizáciou | `repository.takeover` | CC6.2, CC6.3 |
| Najotvorenejší stav kópie aplikácie pri spustení | `exposure.copiesStart` | CC6.1, CC6.6 |
| Automaticky zatvoriť každú aplikáciu pri kritickej zraniteľnosti | `exposure.autoClose` | CC6.6, CC7.3 |
| Najotvorenejší stav aplikácie (zatiaľ sa neponúka) | `exposure.appState` | CC6.6 |
| Na odomknutie vyžadovať prístupový kľúč | `config.requirePasskey` | CC6.1 |
| Samostatný schvaľovací kľúč | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Izolácia tímov | `config.teamIsolation` | CC6.1, CC6.3 |
| Bezpečnostný kontakt | `notice.securityContact` | CC7.3 |

## Súvisiace

- [Čo súlad skutočne vyžaduje](/sk/docs/legal-overview)
- [Bezpečnostný model](/sk/docs/security-model)
- [Repozitáre](/sk/docs/repositories)
