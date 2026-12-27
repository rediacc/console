---
title: "Conformitatea cu SOC 2"
description: "Cum susțin jurnalul de audit, fluxul de modificări și controalele de acces Rediacc dovezile pentru criteriile SOC 2 Trust Services Criteria."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: ro
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 este un cadru de atestare al AICPA. Un auditor testează dacă controalele unei organizații funcționează în raport cu cinci criterii Trust Services Criteria: securitate, disponibilitate, integritatea prelucrării, confidențialitate și protecția vieții private. Referință: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc nu deține un raport SOC 2 pentru instrumentele găzduite propriu și nu poate face o organizație conformă. El oferă controale tehnice și dovezi pe care un auditor le poate verifica prin eșantionare.

## Corespondența cu criteriile

| Criterii | Capacitate Rediacc |
|----------|--------------------|
| Securitate (CC6) | Criptare în repaus pentru fiecare depozit, acces la sisteme cu chei SSH, un daemon Docker și o rețea pentru fiecare depozit. Datele de autentificare sunt păstrate în configurația clientului. |
| Disponibilitate (A1) | Backupuri criptate cu `rdc repo push` și `rdc repo pull` și forkuri pentru revenire. Consultați [Destinații de backup](/ro/docs/backup-destinations). |
| Integritatea prelucrării (PI1) | Hook-urile `up` și `down` din Rediaccfile fac implementările repetabile. `rdc repo admin validate` verifică integritatea depozitului. |
| Confidențialitate (C1) | Criptare și izolare pentru fiecare depozit. Spațiul de configurații este criptat pe partea de client, iar serverul păstrează numai text cifrat. |
| Protecția vieții private (P1-P8) | Datele depozitelor rămân pe sistemele clientului, cu excepția backupurilor găzduite, care sunt criptate, și a ceea ce citesc [serviciul de comenzi găzduit](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) și chatul AI. Datele de criptare sunt păstrate în configurația clientului. |

## Pista de audit

Jurnalul de audit înregistrează:

- **Autentificare.** Conectare, deconectare, schimbări de parolă, modificări ale autentificării cu doi factori și revocarea sesiunilor.
- **Autorizare.** Crearea și revocarea tokenurilor API, schimbări de rol și apartenența la echipe.
- **Configurație.** Push și pull în spațiul de configurații, administrarea membrilor și eșecurile de acces.
- **Licențiere.** Emiterea licențelor și modificările abonamentului.
- **Operațiuni pe sisteme.** Crearea, pornirea, oprirea și ștergerea depozitelor, fork, push și pull de backup, sincronizare de fișiere și sesiuni de terminal.

Administratorii organizației filtrează după tip și dată în pagina Activitate din portal și exportă JSON pentru propriile instrumente. Consultați [Securitatea contului](/ro/docs/account-security).

## Gestionarea modificărilor

Un fork oferă o cale de modificare care poate fi revizuită, pornind de la starea de producție.

1. Faceți un fork al depozitului de producție cu `rdc repo fork`.
2. Aplicați și testați modificarea pe fork.
3. Promovați forkul cu `rdc repo promote`.

Operațiunile pe sisteme sunt înregistrate în jurnalul de audit, cu marca de timp și identitatea care a acționat. Pașii de aprobare și revizuire sunt procesul propriu al organizației, deoarece jurnalul arată ce s-a făcut, nu dacă a fost aprobat.

## Controlul accesului

- **Sisteme.** Autentificare cu chei SSH.
- **Tokenuri API.** Permisiuni limitate și legare opțională de IP. Tokenurile sunt revocate când un membru părăsește echipa.
- **Depozite.** Accesul la un depozit nu dă acces la altul de pe același sistem.
- **Spațiul de configurații.** Tokenuri care se rotesc și revocarea imediată a membrilor. Consultați [Stocarea configurațiilor](/ro/docs/config-storage).

## Setările de securitate ale organizației

Proprietarii și administratorii stabilesc aceste controale pentru întreaga organizație pe pagina Securitate organizație din portal. Exportul de conformitate de pe acea pagină listează fiecare setare cu valoarea curentă, valoarea ei la fiecare nivel de securitate și criteriile de mai jos, astfel încât un auditor să poată compara prin eșantionare exportul cu acest tabel. Consultați [Securitatea organizației](/ro/docs/organization-security).

| Setare | Cheie de export | Criterii SOC 2 |
|---|---|---|
| Impunere 2FA | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Perioadă de grație 2FA (zile) | `identity.twoFactorGraceDays` | CC6.1 |
| Expirare sesiune la inactivitate (minute) | `session.idleMinutes` | CC6.1 |
| Durata sesiunii (ore) | `session.absoluteHours` | CC6.1 |
| Maxim token API (zile) | `token.apiMaxDays` | CC6.1, CC6.2 |
| Tokenurile API trebuie să expire | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Maxim autorizație de agent (zile) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| AI-urile conectate nu au voie să ceară ștergerea originalelor | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Maxim fereastră nesupravegheată (ore) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| E-mailuri de securitate obligatorii | `notice.mandatorySecurityMails` | CC7.2 |
| Domenii de invitare | `membership.inviteDomains` | CC6.2 |
| Blocarea spațiului la inactivitate, maxim (minute) | `config.maxIdleLockMinutes` | CC6.1 |
| Fereastră de aprobare, maxim (minute) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Permitere riscantă | `config.dangerousAllow` | CC6.3, CC8.1 |
| Reinvitare după schimbarea cheii | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minim de reautentificare | `config.stepupMinimum` | CC6.1 |
| Moduri AI dezactivate | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Orizont permis SSH (zile) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Preluarea depozitului de către altă organizație | `repository.takeover` | CC6.2, CC6.3 |
| Cea mai deschisă pornire a unei copii de aplicație | `exposure.copiesStart` | CC6.1, CC6.6 |
| Închidere automată a fiecărei aplicații la o vulnerabilitate critică | `exposure.autoClose` | CC6.6, CC7.3 |
| Cea mai deschisă stare a unei aplicații (încă neoferită) | `exposure.appState` | CC6.6 |
| Cheie de acces obligatorie la deblocare | `config.requirePasskey` | CC6.1 |
| Cheie de aprobare separată | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Izolarea echipelor | `config.teamIsolation` | CC6.1, CC6.3 |
| Contact de securitate | `notice.securityContact` | CC7.3 |

## Pagini conexe

- [Prezentare generală a conformității](/ro/docs/legal-overview)
- [Modelul de securitate](/ro/docs/security-model)
- [Depozite](/ro/docs/repositories)
