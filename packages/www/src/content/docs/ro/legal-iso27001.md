---
title: "Conformitatea cu ISO 27001"
description: "Cum corespunde Rediacc controalelor din anexa A a ISO 27001 pentru gestionarea activelor, criptografie, backup, jurnalizare și securitatea rețelei."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: ro
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 este standardul internațional pentru sistemele de management al securității informațiilor (ISMS). Referință: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc este o componentă a controalelor tehnice dintr-un ISMS. Nu acoperă toate controalele și nu certifică o organizație. Tabelul arată controalele pe care le sprijină.

## Corespondența cu anexa A

Ediția din 2022 grupează anexa A în controale organizaționale, referitoare la persoane, fizice și tehnologice. Etichetele de mai jos numesc tema controlului.

| Tema controlului | Capabilitatea Rediacc |
|---------------|--------------------|
| Inventarul activelor | Fiecare depozit are un GUID unic. `rdc machine status <machine> --repositories` listează depozitele de pe un sistem. |
| Criptografie | Fiecare depozit este criptat în repaus cu propria cheie. Operațiunile la distanță rulează prin SSH. Spațiul de configurații este criptat pe partea de client. |
| Controlul accesului | Chei SSH, tokenuri API legate de IP și limitate la echipă, autentificare cu doi factori opțională. |
| Backup | `rdc repo push` și `rdc repo pull` către destinații criptate. `rdc repo admin validate` verifică integritatea. Consultați [Destinații de backup](/ro/docs/backup-destinations). |
| Jurnalizare și monitorizare | Jurnalul de audit înregistrează autentificarea, tokenurile API, spațiul de configurații, licențierea și operațiunile pe sisteme. `rdc machine status` arată starea sistemului. |
| Securitatea rețelei | Un daemon Docker și o rețea pentru fiecare depozit, așa că depozitele nu comunică între ele. |
| Dezvoltare securizată | Forkurile oferă medii de test echivalente cu producția. Un fork conține în continuare date de producție, dacă acestea nu sunt eliminate sau anonimizate. |

## Gestionarea activelor

Fiecare depozit este un activ distinct:

- Are un GUID atribuit la creare.
- `rdc machine status <machine> --repositories` arată depozitele de pe fiecare sistem.
- Relațiile de fork consemnează din ce provine un mediu clonat.

## Gestionarea schimbărilor

Fluxul cu forkuri se potrivește într-un proces de schimbare:

1. **Fork.** `rdc repo fork` copiază depozitul de producție.
2. **Testare.** Aplicați și validați schimbarea pe fork.
3. **Promovare.** `rdc repo promote` pune forkul în locul depozitului de producție.
4. **Audit.** Jurnalul de audit consemnează fiecare operațiune, cu marcaj de timp și identitatea celui care a făcut-o.

Jurnalul de audit arată ce s-a făcut, nu dacă schimbarea a fost aprobată. Aprobarea rămâne în procesul propriu al organizației.

## Monitorizare

- Exportul jurnalului de audit sprijină revizuirile periodice de securitate.
- `rdc machine status <machine> --system` arată starea sistemului.
- `rdc repo admin validate` verifică integritatea depozitului după o oprire neașteptată sau după un backup.

## Setările de securitate ale organizației
Proprietarii și administratorii stabilesc aceste controale pentru întreaga organizație pe pagina Securitate organizație din portal. Exportul de conformitate de pe acea pagină listează fiecare setare cu valoarea ei curentă, valoarea ei la fiecare nivel de securitate și controalele din anexa A de mai jos, astfel încât un auditor poate compara prin sondaj exportul cu acest tabel. Consultați [Securitatea organizației](/ro/docs/organization-security).

| Setare | Cheia din export | Controale din anexa A |
|---|---|---|
| Impunere 2FA | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Perioadă de grație 2FA (zile) | `identity.twoFactorGraceDays` | A.8.5 |
| Expirare sesiune la inactivitate (minute) | `session.idleMinutes` | A.8.5 |
| Durata sesiunii (ore) | `session.absoluteHours` | A.8.5 |
| Maxim token API (zile) | `token.apiMaxDays` | A.5.17, A.8.5 |
| Tokenurile API trebuie să expire | `token.apiExpiryRequired` | A.5.18 |
| Maxim autorizație de agent (zile) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| AI-urile conectate nu au voie să ceară ștergerea originalelor | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Maxim fereastră nesupravegheată (ore) | `console.unattendedMaxHours` | A.8.2 |
| E-mailuri de securitate obligatorii | `notice.mandatorySecurityMails` | A.8.15 |
| Domenii de invitare | `membership.inviteDomains` | A.5.16 |
| Blocarea spațiului la inactivitate, maxim (minute) | `config.maxIdleLockMinutes` | A.8.5 |
| Fereastră de aprobare, maxim (minute) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Permitere riscantă | `config.dangerousAllow` | A.8.2 |
| Reinvitare după schimbarea cheii | `config.reinviteAfterKeyChange` | A.5.18 |
| Minim de reautentificare | `config.stepupMinimum` | A.5.17, A.8.5 |
| Moduri AI dezactivate | `console.aiModesDisabled` | A.8.2 |
| Orizont permis SSH (zile) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Preluarea depozitului de către altă organizație | `repository.takeover` | A.5.15, A.5.18 |
| Cea mai deschisă pornire a unei copii de aplicație | `exposure.copiesStart` | A.5.15 |
| Închidere automată a fiecărei aplicații la o vulnerabilitate critică | `exposure.autoClose` | A.8.16 |
| Cea mai deschisă stare a unei aplicații (încă neoferită) | `exposure.appState` | A.5.15 |
| Cheie de acces obligatorie la deblocare | `config.requirePasskey` | A.8.5 |
| Cheie de aprobare separată | `config.requireSeparateApprovalKey` | A.8.2 |
| Izolarea echipelor | `config.teamIsolation` | A.5.15 |
| Contact de securitate | `notice.securityContact` | A.5.24 |

## Pagini conexe

- [Prezentare generală a conformității](/ro/docs/legal-overview)
- [Arhitectură](/ro/docs/architecture)
- [Depozite](/ro/docs/repositories)
