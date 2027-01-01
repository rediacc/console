---
title: "Usklađenost sa SOC 2"
description: "Kako revizijski dnevnik, tijek promjena i kontrole pristupa sustava Rediacc pomažu pri prikupljanju dokaza za kriterije SOC 2 Trust Services Criteria."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: hr
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 je okvir za atestaciju koji je izdao AICPA. Revizor ispituje funkcioniraju li kontrole organizacije prema pet kriterija Trust Services Criteria: sigurnosti, dostupnosti, cjelovitosti obrade, povjerljivosti i privatnosti. Referenca: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc nema izvješće SOC 2 za alate koje sami hostirate i ne može organizaciju učiniti usklađenom. Pruža tehničke kontrole i dokaze iz kojih revizor može uzeti uzorke.

## Usklađivanje s kriterijima

| Kriteriji | Što pruža Rediacc |
|----------|--------------------|
| Sigurnost (CC6) | Šifriranje u mirovanju po repozitoriju, pristup strojevima SSH ključem, jedan Docker daemon i mreža po repozitoriju. Vjerodajnice se čuvaju u konfiguraciji kupca. |
| Dostupnost (A1) | Šifrirane sigurnosne kopije pomoću `rdc repo push` i `rdc repo pull` te forkovi za povratak na prijašnje stanje. Pogledajte [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations). |
| Cjelovitost obrade (PI1) | Kuke `up` i `down` u datoteci Rediaccfile čine postavljanja ponovljivima. `rdc repo admin validate` provjerava cjelovitost repozitorija. |
| Povjerljivost (C1) | Šifriranje i izolacija po repozitoriju. Spremište konfiguracija šifrira se na klijentu, a poslužitelj drži samo šifrirani tekst. |
| Privatnost (P1-P8) | Podaci repozitorija ostaju na strojevima kupca, osim hostiranih sigurnosnih kopija, koje su šifrirane, i onoga što [hostirana usluga naredbi](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i AI razgovor čitaju. Vjerodajnice za šifriranje čuvaju se u konfiguraciji kupca. |

## Revizijski trag

Revizijski dnevnik bilježi:

- **Autentifikaciju.** Prijave, odjave, promjene lozinke, promjene dvofaktorske autentifikacije i opozive sesija.
- **Autorizaciju.** Stvaranje i opoziv API tokena, promjene uloga i članstvo u timovima.
- **Konfiguraciju.** Push i pull spremišta konfiguracija, upravljanje članovima i neuspjele pristupe.
- **Licenciranje.** Izdavanje licenci i promjene pretplata.
- **Operacije na strojevima.** Stvaranje, pokretanje, zaustavljanje i brisanje repozitorija, fork, push i pull sigurnosnih kopija, sinkronizaciju datoteka i terminalske sesije.

Administratori organizacije filtriraju po vrsti i datumu na stranici Aktivnost na portalu i izvoze JSON za vlastite alate. Pogledajte [Sigurnost korisničkog računa i API](/hr/docs/account-security).

## Upravljanje promjenama

Fork daje provjerljiv put promjene od produkcijskog stanja.

1. Napravite fork produkcijskog repozitorija naredbom `rdc repo fork`.
2. Primijenite i ispitajte promjenu na forku.
3. Promaknite fork naredbom `rdc repo promote`.

Operacije na strojevima bilježe se u revizijski dnevnik s vremenskom oznakom i identitetom onoga tko ih je izveo. Koraci odobravanja i pregleda vlastiti su postupak organizacije jer dnevnik pokazuje što je učinjeno, a ne je li to bilo odobreno.

## Kontrola pristupa

- **Strojevi.** Autentifikacija SSH ključem.
- **API tokeni.** Ograničena dopuštenja i neobavezno vezivanje uz IP adresu. Tokeni se opozivaju kad član napusti tim.
- **Repozitoriji.** Pristup jednom repozitoriju ne daje pristup drugom na istom stroju.
- **Spremište konfiguracija.** Rotirajući tokeni i trenutačni opoziv člana. Pogledajte [Pohrana konfiguracija](/hr/docs/config-storage).

## Sigurnosne postavke organizacije

Vlasnici i administratori postavljaju ove kontrole za cijelu organizaciju na stranici Sigurnost organizacije na portalu. Izvoz za usklađenost na toj stranici navodi svaku postavku s trenutačnom vrijednošću, vrijednošću na svakoj razini sigurnosti i kriterijima u nastavku, pa revizor može uzorke iz izvoza usporediti s ovom tablicom. Pogledajte [Sigurnost organizacije](/hr/docs/organization-security).

| Postavka | Ključ u izvozu | Kriteriji SOC 2 |
|---|---|---|
| Obavezna dvofaktorska autentifikacija | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Odgoda za dvofaktorsku autentifikaciju (dani) | `identity.twoFactorGraceDays` | CC6.1 |
| Istek sesije zbog neaktivnosti (minute) | `session.idleMinutes` | CC6.1 |
| Trajanje sesije (sati) | `session.absoluteHours` | CC6.1 |
| Najdulje trajanje API tokena (dani) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API tokeni moraju imati rok isteka | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Najdulje trajanje ovlaštenja agentu (dani) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Povezani AI-ji ne smiju tražiti brisanje izvornika | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Najdulje razdoblje rada bez nadzora (sati) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Obavezna sigurnosna e-pošta | `notice.mandatorySecurityMails` | CC7.2 |
| Domene za pozivnice | `membership.inviteDomains` | CC6.2 |
| Najdulje do zaključavanja spremišta (minute) | `config.maxIdleLockMinutes` | CC6.1 |
| Najdulje razdoblje odobrenja (minute) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Opasno dopusti | `config.dangerousAllow` | CC6.3, CC8.1 |
| Ponovna pozivnica nakon promjene ključa | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minimum dodatne provjere | `config.stepupMinimum` | CC6.1 |
| Onemogućeni AI načini | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Horizont SSH propusnice (dani) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Preuzimanje repozitorija od strane druge organizacije | `repository.takeover` | CC6.2, CC6.3 |
| Najotvorenije pokretanje kopije aplikacije | `exposure.copiesStart` | CC6.1, CC6.6 |
| Automatsko zatvaranje svake aplikacije pri kritičnom propustu | `exposure.autoClose` | CC6.6, CC7.3 |
| Najotvorenije stanje aplikacije (još se ne nudi) | `exposure.appState` | CC6.6 |
| Pristupni ključ za otključavanje | `config.requirePasskey` | CC6.1 |
| Zaseban ključ za odobravanje | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Izolacija timova | `config.teamIsolation` | CC6.1, CC6.3 |
| Sigurnosni kontakt | `notice.securityContact` | CC7.3 |

## Povezano

- [Pregled usklađenosti](/hr/docs/legal-overview)
- [Sigurnosni model](/hr/docs/security-model)
- [Repozitoriji](/hr/docs/repositories)
