---
title: "Conformitatea cu HIPAA"
description: "Cum corespunde arhitectura de criptare și izolare a Rediacc cerințelor de protecție HIPAA pentru informațiile despre sănătate."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: ro
sourceHash: "25d5c42c279aecac"
---

Health Insurance Portability and Accountability Act (HIPAA) stabilește standardele din SUA pentru protecția informațiilor medicale protejate (PHI) deținute de entitățile vizate și de partenerii lor de afaceri. Text integral: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc oferă măsuri tehnice de protecție. Conformitatea cu HIPAA cere în plus politici, analiză de risc, instruire și acorduri pe care niciun software nu le oferă.

## Măsuri tehnice de protecție

| Cerință | Referință | Capacitate Rediacc |
|-------------|-----------|--------------------|
| Controlul accesului | 45 CFR 164.312(a) | Autentificare cu cheie SSH, tokenuri API cu domeniu limitat și legare de IP, izolare între depozite. |
| Controale de audit | 45 CFR 164.312(b) | Jurnalul de audit acoperă autentificarea, tokenurile API, spațiul de configurații, licențierea și operațiunile pe sisteme, cu consultare pe utilizator și pe echipă și export JSON. |
| Integritate | 45 CFR 164.312(c) | Forkurile păstrează o copie a datelor originale înainte de o modificare. `rdc repo admin validate` verifică depozitul criptat, sistemul lui de fișiere și configurația. |
| Criptare | 45 CFR 164.312(a)(2)(iv) | Fiecare depozit este criptat în repaus cu propria cheie. Spațiul de configurații este criptat pe partea de client. |
| Securitatea transmisiei | 45 CFR 164.312(e) | Operațiunile la distanță rulează prin SSH, iar backupurile transferă volume criptate. |

## Măsuri administrative și fizice de protecție

| Cerință | Capacitate Rediacc |
|-------------|--------------------|
| Accesul personalului | Tokenuri API cu domeniu limitat și acces pe echipe, cu revocarea tokenurilor la scoaterea din echipă. |
| Incidente de securitate | Jurnalul de audit consemnează cine ce a făcut pentru operațiunile pe care le acoperă. Înregistrările de flux pentru planurile plătite, care arată volumul și destinația, nu conținutul, sunt planificate și încă indisponibile în conturile găzduite de Rediacc. Nu se generează niciun raport specific HIPAA. |
| Planificare pentru situații neprevăzute | Backup criptat cu mai multe destinații, prin `rdc repo push` și `rdc repo pull`, și forkuri pentru recuperare. |
| Securitatea spațiilor și a dispozitivelor | Clientul controlează sistemele. Un depozit nemontat este un volum criptat care nu poate fi citit fără datele de autentificare. |

## Acorduri cu partenerii de afaceri (BAA)

Software-ul Rediacc rulează pe infrastructura clientului, iar datele depozitelor nu trec prin sistemele Rediacc, cu excepția backupurilor găzduite, care sunt criptate cu chei deținute de client, și a ceea ce citesc [serviciul de comenzi găzduit](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) și chatul AI atunci când clientul le folosește. Rediacc nu oferă el însuși un BAA. Rediacc AI nu trebuie folosit cu date privind sănătatea. De regulă, un BAA este necesar cu furnizorul de infrastructură, de exemplu un furnizor de cloud sau de colocare.

Spațiul de configurații opțional sincronizează prin serverul de conturi Rediacc configurații criptate pe partea de client, pe care acesta nu le poate decripta. Dacă serviciul de conturi Rediacc are nevoie de un BAA depinde de ce stochează organizația în el. Nu puneți PHI în intrările de configurație, în numele depozitelor sau în etichete și confirmați situația cu un consilier juridic.

## Copii pentru dezvoltare

Un fork al unui depozit cu PHI conține PHI. Hook-urile `up()` din Rediaccfile pot rula scripturile proprii ale organizației după un fork, pentru a elimina PHI și tokenurile. Rediacc nu dezidentifică singur datele, așa că verificați rezultatul înainte ca dezvoltatorii să folosească copia.

## Pagini conexe

- [Prezentare generală a conformității](/ro/docs/legal-overview)
- [Stocarea configurațiilor](/ro/docs/config-storage)
- [Modelul de securitate](/ro/docs/security-model)
