---
title: "Usklađenost s ISO 27001"
description: "Kako se Rediacc povezuje s kontrolama iz Priloga A norme ISO 27001 za upravljanje imovinom, kriptografiju, sigurnosne kopije, vođenje dnevnika i mrežnu sigurnost."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: hr
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 međunarodna je norma za sustave upravljanja informacijskom sigurnošću (ISMS). Referenca: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc je jedna od sastavnica tehničkih kontrola u ISMS-u. Ne pokriva svaku kontrolu i ne certificira organizaciju. Tablica povezuje kontrole koje podupire.

## Povezivanje s Prilogom A

Izdanje iz 2022. dijeli Prilog A na organizacijske, kadrovske, fizičke i tehnološke kontrole. Oznake u nastavku imenuju temu kontrole.

| Tema kontrole | Što pruža Rediacc |
|---------------|--------------------|
| Popis imovine | Svaki repozitorij ima jedinstveni GUID. `rdc machine status <machine> --repositories` prikazuje repozitorije na stroju. |
| Kriptografija | Svaki je repozitorij u mirovanju šifriran vlastitim ključem. Udaljene radnje izvode se preko SSH-a. Spremište konfiguracija šifrira se na klijentu. |
| Kontrola pristupa | SSH ključevi, API tokeni s vezivanjem na IP i ograničenjem na tim, neobavezna dvofaktorska autentifikacija. |
| Sigurnosne kopije | `rdc repo push` i `rdc repo pull` prema šifriranim odredištima. `rdc repo admin validate` provjerava cjelovitost. Pogledajte [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations). |
| Vođenje dnevnika i nadzor | Revizijski dnevnik bilježi autentifikaciju, API tokene, spremište konfiguracija, licenciranje i radnje na strojevima. `rdc machine status` prikazuje ispravnost stroja. |
| Mrežna sigurnost | Jedan Docker daemon i jedna mreža po repozitoriju, pa repozitoriji ne komuniciraju međusobno. |
| Siguran razvoj | Forkovi daju testna okruženja jednaka produkcijskima. Fork i dalje sadrži produkcijske podatke ako se podaci ne pročiste. |

## Upravljanje imovinom

Svaki je repozitorij zasebna stavka imovine:

- Ima GUID dodijeljen pri stvaranju.
- `rdc machine status <machine> --repositories` prikazuje repozitorije po stroju.
- Veze forkova bilježe odakle potječe klonirano okruženje.

## Upravljanje promjenama

Rad s forkovima uklapa se u postupak upravljanja promjenama:

1. **Fork.** `rdc repo fork` kopira produkcijski repozitorij.
2. **Testiranje.** Primijenite i provjerite promjenu na forku.
3. **Uvođenje.** `rdc repo promote` uvodi fork u produkciju.
4. **Revizija.** Revizijski dnevnik bilježi svaku radnju s vremenskom oznakom i identitetom onoga tko ju je izveo.

Revizijski dnevnik pokazuje što je učinjeno, a ne je li promjena odobrena. Odobravanje ostaje u vlastitom postupku organizacije.

## Nadzor

- Izvoz revizijskog dnevnika podupire povremene sigurnosne preglede.
- `rdc machine status <machine> --system` prikazuje ispravnost stroja.
- `rdc repo admin validate` provjerava cjelovitost repozitorija nakon neočekivanog gašenja ili sigurnosnog kopiranja.

## Sigurnosne postavke organizacije
<!-- proof: settings-controls -->

Vlasnici i administratori postavljaju ove kontrole za cijelu organizaciju na stranici portala Sigurnost organizacije. Izvoz za usklađenost na toj stranici navodi svaku postavku s njezinom trenutačnom vrijednošću, vrijednošću na svakoj razini sigurnosti i kontrolama iz Priloga A navedenima u nastavku, pa revizor može uzorkovati izvoz prema ovoj tablici. Pogledajte [Sigurnost organizacije](/hr/docs/organization-security).

| Postavka | Ključ u izvozu | Kontrole iz Priloga A |
|---|---|---|
| Obavezna dvofaktorska autentifikacija | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Odgoda za dvofaktorsku autentifikaciju (dani) | `identity.twoFactorGraceDays` | A.8.5 |
| Istek sesije zbog neaktivnosti (minute) | `session.idleMinutes` | A.8.5 |
| Trajanje sesije (sati) | `session.absoluteHours` | A.8.5 |
| Najdulje trajanje API tokena (dani) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API tokeni moraju imati rok isteka | `token.apiExpiryRequired` | A.5.18 |
| Najdulje trajanje ovlaštenja agentu (dani) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Povezani AI-ji ne smiju tražiti brisanje izvornika | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Najdulje razdoblje rada bez nadzora (sati) | `console.unattendedMaxHours` | A.8.2 |
| Obavezna sigurnosna e-pošta | `notice.mandatorySecurityMails` | A.8.15 |
| Domene za pozivnice | `membership.inviteDomains` | A.5.16 |
| Najdulje do zaključavanja spremišta (minute) | `config.maxIdleLockMinutes` | A.8.5 |
| Najdulje razdoblje odobrenja (minute) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Opasno dopusti | `config.dangerousAllow` | A.8.2 |
| Ponovna pozivnica nakon promjene ključa | `config.reinviteAfterKeyChange` | A.5.18 |
| Minimum dodatne provjere | `config.stepupMinimum` | A.5.17, A.8.5 |
| Onemogućeni AI načini | `console.aiModesDisabled` | A.8.2 |
| Horizont SSH propusnice (dani) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Preuzimanje repozitorija od strane druge organizacije | `repository.takeover` | A.5.15, A.5.18 |
| Najotvorenije pokretanje kopije aplikacije | `exposure.copiesStart` | A.5.15 |
| Automatsko zatvaranje svake aplikacije pri kritičnom propustu | `exposure.autoClose` | A.8.16 |
| Najotvorenije stanje aplikacije (još se ne nudi) | `exposure.appState` | A.5.15 |
| Pristupni ključ za otključavanje | `config.requirePasskey` | A.8.5 |
| Zaseban ključ za odobravanje | `config.requireSeparateApprovalKey` | A.8.2 |
| Izolacija timova | `config.teamIsolation` | A.5.15 |
| Sigurnosni kontakt | `notice.securityContact` | A.5.24 |

## Povezano

- [Pregled usklađenosti](/hr/docs/legal-overview)
- [Arhitektura](/hr/docs/architecture)
- [Repozitoriji](/hr/docs/repositories)
