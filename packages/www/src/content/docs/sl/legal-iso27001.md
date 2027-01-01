---
title: "Skladnost z ISO 27001"
description: "Kako se Rediacc ujema s kontrolami iz priloge A standarda ISO 27001 za upravljanje sredstev, kriptografijo, varnostne kopije, beleženje in varnost omrežja."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: sl
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 je mednarodni standard za sisteme upravljanja informacijske varnosti (ISMS). Vir: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc je en del tehničnih kontrol v ISMS. Ne pokriva vseh kontrol in organizacije ne certificira. Tabela navaja kontrole, ki jih podpira.

## Preslikava na prilogo A

Izdaja iz leta 2022 razdeli prilogo A na organizacijske, kadrovske, fizične in tehnološke kontrole. Oznake spodaj imenujejo temo kontrole.

| Tema kontrole | Zmožnost Rediacc |
|---------------|--------------------|
| Popis sredstev | Vsak repozitorij ima enoličen GUID. `rdc machine status <machine> --repositories` izpiše repozitorije na stroju. |
| Kriptografija | Vsak repozitorij je v mirovanju šifriran z lastnim ključem. Oddaljene operacije tečejo prek SSH. Shramba konfiguracij je šifrirana na odjemalcu. |
| Nadzor dostopa | Ključi SSH, žetoni API z vezavo na IP in omejitvijo na ekipo, neobvezno dvofaktorsko preverjanje pristnosti. |
| Varnostne kopije | `rdc repo push` in `rdc repo pull` na šifrirane cilje. `rdc repo admin validate` preveri celovitost. Glejte [Cilji varnostnih kopij](/sl/docs/backup-destinations). |
| Beleženje in spremljanje | Revizijski dnevnik beleži preverjanje pristnosti, žetone API, shrambo konfiguracij, licenciranje in operacije na strojih. `rdc machine status` prikaže stanje stroja. |
| Varnost omrežja | En demon Docker in eno omrežje na repozitorij, zato repozitoriji med seboj ne komunicirajo. |
| Varen razvoj | Forki dajejo testna okolja, enakovredna produkciji. Fork še vedno vsebuje produkcijske podatke, razen če jih očistite. |

## Upravljanje sredstev

Vsak repozitorij je ločeno sredstvo:

- Ima GUID, dodeljen ob ustvarjanju.
- `rdc machine status <machine> --repositories` prikaže repozitorije na posameznem stroju.
- Razmerja forkov beležijo, od kod izvira klonirano okolje.

## Upravljanje sprememb

Delovni tok s forkom se prilega postopku sprememb:

1. **Fork.** `rdc repo fork` kopira produkcijski repozitorij.
2. **Preizkus.** Spremembo uvedite in preverite na forku.
3. **Povišanje forka.** `rdc repo promote` produkcijski repozitorij zamenja s forkom.
4. **Revizija.** Revizijski dnevnik zabeleži vsako operacijo s časovnim žigom in identiteto izvajalca.

Revizijski dnevnik pokaže, kaj je bilo narejeno, ne pa, ali je bila sprememba odobrena. Odobritev ostane v lastnem postopku organizacije.

## Spremljanje

- Izvoz revizijskega dnevnika podpira redne varnostne preglede.
- `rdc machine status <machine> --system` prikaže stanje stroja.
- `rdc repo admin validate` preveri celovitost repozitorija po nepričakovani zaustavitvi ali varnostnem kopiranju.

## Varnostne nastavitve organizacije

Lastniki in skrbniki te kontrole nastavijo za celotno organizacijo na strani Varnost organizacije v portalu. Izvoz za skladnost na tej strani navaja vsako nastavitev z njeno trenutno vrednostjo, vrednostjo na vsaki ravni varnosti in spodnjimi kontrolami iz priloge A, zato lahko revizor vzorči izvoz glede na to tabelo. Glejte [Varnost organizacije](/sl/docs/organization-security).

| Nastavitev | Ključ v izvozu | Kontrole iz priloge A |
|---|---|---|
| Zahtevaj dvofaktorsko preverjanje | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Odlog za dvofaktorsko preverjanje (dni) | `identity.twoFactorGraceDays` | A.8.5 |
| Omejitev nedejavnosti seje (minute) | `session.idleMinutes` | A.8.5 |
| Trajanje seje (ure) | `session.absoluteHours` | A.8.5 |
| Najdaljša veljavnost žetona API (dni) | `token.apiMaxDays` | A.5.17, A.8.5 |
| Žetoni API morajo poteči | `token.apiExpiryRequired` | A.5.18 |
| Najdaljše dovoljenje za agenta (dni) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Povezane UI ne smejo zahtevati izbrisa izvirnikov | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Najdaljše okno za delo brez nadzora (ure) | `console.unattendedMaxHours` | A.8.2 |
| Obvezna varnostna e-sporočila | `notice.mandatorySecurityMails` | A.8.15 |
| Domene za povabila | `membership.inviteDomains` | A.5.16 |
| Najdaljše zaklepanje shrambe ob nedejavnosti (minute) | `config.maxIdleLockMinutes` | A.8.5 |
| Najdaljše okno za odobritev (minute) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Način Nevarno dovoli | `config.dangerousAllow` | A.8.2 |
| Ponovno povabilo po menjavi ključa | `config.reinviteAfterKeyChange` | A.5.18 |
| Minimalno dodatno preverjanje | `config.stepupMinimum` | A.5.17, A.8.5 |
| Onemogočeni načini UI | `console.aiModesDisabled` | A.8.2 |
| Vnaprej podpisane prepustnice SSH (dni) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Prevzem repozitorija s strani druge organizacije | `repository.takeover` | A.5.15, A.5.18 |
| Najbolj odprt zagon kopije aplikacije | `exposure.copiesStart` | A.5.15 |
| Samodejno zapri vsako aplikacijo ob kritični ranljivosti | `exposure.autoClose` | A.8.16 |
| Najbolj odprto stanje aplikacije (še ni na voljo) | `exposure.appState` | A.5.15 |
| Za odklepanje zahtevaj ključ za dostop | `config.requirePasskey` | A.8.5 |
| Ločen ključ za odobritve | `config.requireSeparateApprovalKey` | A.8.2 |
| Izolacija ekip | `config.teamIsolation` | A.5.15 |
| Varnostni stik | `notice.securityContact` | A.5.24 |

## Povezane strani

- [Pregled skladnosti](/sl/docs/legal-overview)
- [Arhitektura](/sl/docs/architecture)
- [Repozitoriji](/sl/docs/repositories)
