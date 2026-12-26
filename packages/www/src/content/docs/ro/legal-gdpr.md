---
title: "Conformitatea cu GDPR"
description: "Cum corespunde arhitectura găzduită propriu a Rediacc cerințelor GDPR privind protecția datelor și confidențialitatea."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: ro
sourceHash: "4e6639f4d91efa43"
---

Regulamentul general privind protecția datelor (GDPR) reglementează modul în care sunt colectate, prelucrate și stocate datele cu caracter personal ale persoanelor din UE. Text integral: [Regulamentul (UE) 2016/679](https://gdpr-info.eu/).

Rediacc este găzduit propriu, deci datele depozitelor rămân pe sistemele clientului, iar clientul decide ce conțin. Această pagină leagă articolele relevante de comportamentul produsului. Răspunderea juridică rămâne la operator.

## Corespondența articolelor

| Articol | Cerință | Capacitate Rediacc |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), principii | Minimizare, integritate, confidențialitate | Forkurile se fac pe același sistem, fără transfer prin rețea. Fiecare depozit este criptat în repaus cu propria cheie. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), ștergere | Ștergerea datelor cu caracter personal la cerere | `rdc repo delete` elimină de pe sistem un depozit și datele lui. Pentru backupuri, vedeți mai jos „Ștergerea datelor”. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), începând cu momentul conceperii | Protecția datelor în mod implicit | Criptarea este mereu activă. Depozitele sunt izolate unele de altele. Spațiul de configurații este criptat pe partea de client. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), persoana împuternicită | Prelucrarea de către terți | Forkurile și clonele rămân pe sistemele clientului. Backupurile ajung la destinațiile alese de client; spațiul de backup găzduit de Rediacc rulează la Cloudflare, o companie din SUA, și le primește criptate. Pentru ceea ce citesc serviciul de comenzi găzduit și chatul AI, Rediacc este persoana împuternicită. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), evidențe | Evidența activităților de prelucrare | Jurnalul de audit acoperă autentificarea, tokenurile API, operațiunile din spațiul de configurații, licențierea și operațiunile pe sisteme, cu export JSON din pagina de activitate a portalului. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), securitate | Măsuri tehnice adecvate | Criptare în repaus, izolare pe depozit, acces la sisteme numai prin SSH, tokenuri API cu domeniu limitat și autentificare cu doi factori opțională. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), notificarea încălcărilor | Notificare în 72 de ore | Cronometrele de incident numără 72 de ore de la luarea la cunoștință, iar rapoartele pe etape își leagă câmpurile de Art. 33(3). |

## Ștergerea datelor

`rdc repo delete` elimină volumul depozitului de pe sistem. Două lucruri rămân și după aceea, dacă nu vă ocupați de ele:

- **Backupurile din cloud** expiră după propriul program. Adăugați `--purge-backups` pentru ca acestea să fie șterse mai devreme: ștergerea începe când se încheie [termenul de așteptare pentru ștergeri](/ro/docs/backup-restore-retention#delayed-destruction) al contului, implicit după 7 zile. Cu un termen de 0, ștergerea începe imediat.
- **Intrările de configurație arhivate.** Intrarea de configurație a unui fork șters poate fi restaurată până când este eliminată definitiv cu `rdc repo admin archive purge <name>`, care îi șterge și cheia de disc.

Copiile de pe alte sisteme, backupurile de la alte destinații și exporturile trebuie eliminate de client.

## Notificarea încălcărilor

În planurile plătite, Răspunsul la incidente pornește cronometrele de 24 de ore și 72 de ore când este declarat un incident. Luna pentru raportul final se calculează de la notificare. Înregistrările fluxurilor de rețea pentru depozitele alese sunt planificate și încă indisponibile în conturile găzduite de Rediacc. Ele arată volumul și destinația, nu conținutul. Dacă o încălcare trebuie notificată și ce se depune rămân la aprecierea operatorului. Vedeți [Rapoarte de incident](/ro/docs/incident-reports).

## Copii care nu sunt de producție

Un fork al producției conține date de producție. Hook-ul `up()` din Rediaccfile poate rula scripturi de curățare a datelor după un fork, de exemplu pentru a elimina datele cu caracter personal din bazele de date și tokenurile din sesiuni, astfel încât copiile de dezvoltare păstrează structura fără identități. Rediacc nu rulează automat astfel de scripturi; ele sunt ale clientului.

## Operator și persoană împuternicită

Pentru datele depozitelor, clientul este atât operator, cât și persoană împuternicită. Pentru ceea ce citesc din depozite [serviciul de comenzi găzduit](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) și chatul AI, Rediacc este persoana împuternicită. Dacă organizația a acceptat textul privind Rediacc AI, Anthropic Ireland, Limited răspunde în chat ca subcontractant de prelucrare al Rediacc, iar Cloudflare, Inc. îl transmite mai departe. Rediacc operează serviciul de conturi, care prelucrează date de cont precum adresele de e-mail ale membrilor, evidențele de licențiere și evenimentele de audit și păstrează configurații și backupuri găzduite criptate cu chei pe care le deține clientul. Serviciul rulează la Cloudflare, o companie din SUA, cu excepția cazului în care clientul îl rulează pe propriul server. Alegerea regiunii este definitivă: vedeți [Regiunile de date](/ro/docs/data-regions).

## Pagini conexe

- [Prezentare generală a conformității](/ro/docs/legal-overview)
- [Suveranitatea datelor](/ro/docs/legal-data-sovereignty)
- [Stocarea configurațiilor](/ro/docs/config-storage)
