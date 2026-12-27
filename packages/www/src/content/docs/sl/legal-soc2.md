---
title: "Skladnost s SOC 2"
description: "Kako revizijski dnevnik, potek sprememb in nadzor dostopa v Rediacc podpirajo dokaze za merila Trust Services Criteria po SOC 2."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: sl
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 je okvir za potrjevanje združenja AICPA. Revizor preveri, ali kontrole organizacije delujejo glede na pet meril Trust Services Criteria: varnost, razpoložljivost, celovitost obdelave, zaupnost in zasebnost. Referenca: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc za orodja za lastno gostovanje nima poročila SOC 2 in organizacije ne more narediti skladne. Zagotavlja tehnične kontrole in dokaze, iz katerih lahko revizor vzorči.

## Preslikava meril

| Merilo | Zmožnost Rediacc |
|----------|--------------------|
| Varnost (CC6) | Šifriranje vsakega repozitorija v mirovanju, dostop do strojev s ključem SSH, po en demon Docker in omrežje na repozitorij. Poverilnice so shranjene v strankini konfiguraciji. |
| Razpoložljivost (A1) | Šifrirane varnostne kopije z `rdc repo push` in `rdc repo pull` ter forki za vračanje v prejšnje stanje. Glejte [Cilji varnostnih kopij](/sl/docs/backup-destinations). |
| Celovitost obdelave (PI1) | Kljuki `up` in `down` v datoteki Rediaccfile omogočata ponovljive uvedbe. `rdc repo admin validate` preveri celovitost repozitorija. |
| Zaupnost (C1) | Šifriranje in izolacija vsakega repozitorija. Shramba konfiguracij je šifrirana na odjemalcu, strežnik pa hrani samo šifrirano besedilo. |
| Zasebnost (P1-P8) | Podatki repozitorijev ostanejo na strojih stranke, razen gostovanih varnostnih kopij, ki so šifrirane, in tistega, kar prebereta [gostovana ukazna storitev](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) in klepet z UI. Poverilnice za šifriranje so shranjene v strankini konfiguraciji. |

## Revizijska sled

Revizijski dnevnik beleži:

- **Preverjanje pristnosti.** Prijava, odjava, spremembe gesla, spremembe dvofaktorskega preverjanja in preklic sej.
- **Pooblaščanje.** Ustvarjanje in preklic žetonov API, spremembe vlog in članstvo v ekipah.
- **Konfiguracija.** Pošiljanje in prevzemanje iz shrambe konfiguracij, upravljanje članov in neuspešni dostopi.
- **Licenciranje.** Izdaja licenc in spremembe naročnin.
- **Operacije na strojih.** Ustvarjanje, zagon, ustavitev in brisanje repozitorijev, forkanje, potiskanje in vlečenje varnostnih kopij, sinhronizacija datotek in terminalske seje.

Skrbniki organizacije na strani Dejavnost v portalu filtrirajo po vrsti in datumu ter izvozijo JSON za lastna orodja. Glejte [Varnost uporabniškega računa](/sl/docs/account-security).

## Upravljanje sprememb

Fork omogoča pregledno pot spremembe iz produkcijskega stanja.

1. Z `rdc repo fork` naredite fork produkcijskega repozitorija.
2. Spremembo uporabite in preizkusite na forku.
3. Fork povišajte z `rdc repo promote`.

Operacije na strojih se zapišejo v revizijski dnevnik s časovnim žigom in identiteto izvajalca. Koraki odobritve in pregleda so proces organizacije same, saj dnevnik pokaže, kaj je bilo narejeno, ne pa, ali je bilo odobreno.

## Nadzor dostopa

- **Stroji.** Preverjanje pristnosti s ključem SSH.
- **Žetoni API.** Omejena dovoljenja in neobvezna vezava na naslov IP. Ko član zapusti ekipo, se žetoni prekličejo.
- **Repozitoriji.** Dostop do enega repozitorija ne daje dostopa do drugega na istem stroju.
- **Shramba konfiguracij.** Menjavajoči se žetoni in takojšen preklic dostopa članov. Glejte [Shramba konfiguracij](/sl/docs/config-storage).

## Varnostne nastavitve organizacije

Lastniki in skrbniki te kontrole za celotno organizacijo nastavijo na strani Varnost organizacije v portalu. Izvoz za skladnost na tej strani za vsako nastavitev navede trenutno vrednost, vrednost na vsaki ravni varnosti in spodnja merila, zato lahko revizor izvoz vzorči po tej tabeli. Glejte [Varnost organizacije](/sl/docs/organization-security).

| Nastavitev | Ključ v izvozu | Merila SOC 2 |
|---|---|---|
| Zahtevaj dvofaktorsko preverjanje | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Odlog za dvofaktorsko preverjanje (dni) | `identity.twoFactorGraceDays` | CC6.1 |
| Omejitev nedejavnosti seje (minute) | `session.idleMinutes` | CC6.1 |
| Trajanje seje (ure) | `session.absoluteHours` | CC6.1 |
| Najdaljša veljavnost žetona API (dni) | `token.apiMaxDays` | CC6.1, CC6.2 |
| Žetoni API morajo poteči | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Najdaljše dovoljenje za agenta (dni) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Povezane UI ne smejo zahtevati izbrisa izvirnikov | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Najdaljše okno brez nadzora (ure) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Obvezna varnostna e-sporočila | `notice.mandatorySecurityMails` | CC7.2 |
| Domene za povabila | `membership.inviteDomains` | CC6.2 |
| Najdaljše zaklepanje shrambe ob nedejavnosti (minute) | `config.maxIdleLockMinutes` | CC6.1 |
| Najdaljše okno za odobritev (minute) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Način Nevarno dovoli | `config.dangerousAllow` | CC6.3, CC8.1 |
| Ponovno povabilo po menjavi ključa | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minimalno dodatno preverjanje | `config.stepupMinimum` | CC6.1 |
| Onemogočeni načini UI | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Vnaprej podpisane prepustnice SSH (dni) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Prevzem repozitorija s strani druge organizacije | `repository.takeover` | CC6.2, CC6.3 |
| Najbolj odprt zagon kopije aplikacije | `exposure.copiesStart` | CC6.1, CC6.6 |
| Samodejno zapri vsako aplikacijo ob kritični ranljivosti | `exposure.autoClose` | CC6.6, CC7.3 |
| Najbolj odprto stanje aplikacije (še ni na voljo) | `exposure.appState` | CC6.6 |
| Za odklepanje zahtevaj ključ za dostop | `config.requirePasskey` | CC6.1 |
| Ločen ključ za odobritve | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Izolacija ekip | `config.teamIsolation` | CC6.1, CC6.3 |
| Varnostni stik | `notice.securityContact` | CC7.3 |

## Povezane strani

- [Pregled skladnosti](/sl/docs/legal-overview)
- [Varnostni model](/sl/docs/security-model)
- [Repozitoriji](/sl/docs/repositories)
