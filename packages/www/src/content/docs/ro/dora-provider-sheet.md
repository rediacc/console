---
title: "Fișa de informații DORA despre furnizor"
description: "Datele despre furnizor pe care o entitate financiară le copiază în registrul său de informații DORA: identitate juridică, servicii, locația datelor, subcontractanți, termene de preaviz și legea aplicabilă."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: ro
sourceHash: "2e99d5a345f79c07"
---

Această fișă enumeră ceea ce o entitate financiară, în sensul [Regulamentului (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj), copiază de obicei în registrul său de informații despre un furnizor terț de servicii TIC (Regulamentul de punere în aplicare (UE) 2024/2956, modelele B_02.02, B_05.01 și B_05.02). Ea arată ce oferă Rediacc în prezent. Elementele planificate și nelivrate sunt marcate ca planificate. Clasificarea serviciului, evaluarea caracterului critic și registrul în sine rămân în sarcina entității financiare. Pentru corespondența cu reglementările, consultați [NIS2 și DORA](/ro/docs/legal-nis2-dora).

## Identitatea furnizorului

| Câmp | Valoare |
|---|---|
| Denumire legală | {{legalName}} |
| Țara de înregistrare | Estonia |
| Registru | {{registerName}} |
| Cod de registru | {{registryCode}} |
| EUID | De confirmat pe baza extrasului din registrul comerțului din Estonia; se furnizează la cerere |
| Cod de înregistrare în scopuri de TVA | {{vatNumber}} |
| Sediul social | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonia |
| LEI | Nu deținem |

## Servicii și locația datelor

### Servicii și tipuri din registru

| Serviciu | Ce este | Tip de serviciu în registru |
|---|---|---|
| Serviciu de conturi găzduit | Portalul contului și API-ul de la `<region>.rediacc.cloud`: conectare, organizații, abonamente, emiterea licențelor, stocarea criptată a configurațiilor, stocarea de backup găzduită, evidența incidentelor, serviciul de comenzi găzduit și Asistentul AI. | S19, serviciu găzduit |
| Software on-premise | CLI-ul `rdc` și agentul Rediacc de pe server, rulate de entitatea financiară pe propriile sisteme. Datele depozitelor rămân pe acele sisteme. | S13 (licență de software) împreună cu S03 (managementul proiectelor TIC și asistență), dacă se cumpără asistență |

Rândurile care se aplică depind de ceea ce folosește entitatea financiară. Tipurile din registru sunt o corespondență sugerată. Entitatea face alegerea finală potrivit propriilor reguli de registru.

### Opțiunea on-premise

Depozitele, daemonii lor Docker și datele lor rulează pe sisteme operate de entitatea financiară, iar `rdc` ajunge la ele prin SSH. Datele depozitelor în funcțiune sunt prelucrate de Rediacc numai atunci când entitatea folosește [serviciul de comenzi găzduit](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) sau Asistentul AI. Backupurile găzduite, dacă sunt folosite, sunt stocate de Rediacc criptate cu chei deținute de client. Folosirea serviciului de conturi găzduit rămâne opțională pentru funcțiile de licențiere, configurație și backup. Consultați [Arhitectură](/ro/docs/architecture) și [Suveranitatea datelor](/ro/docs/legal-data-sovereignty).

### Locația datelor

Un cont se află într-o singură regiune și rămâne acolo. Regiunea se alege la crearea contului și nu poate fi schimbată ulterior.

| Regiune | Domeniu | Locație | Garanția de amplasare |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | Uniunea Europeană | Configurațiile, backupurile găzduite și fișierele de audit sunt stocate sub jurisdicția UE, impusă de Cloudflare. Amplasarea bazei de date este o indicație de locație. |
| Statele Unite | `us.rediacc.cloud` | Estul Americii de Nord | Indicații de locație, pe baza celor mai bune eforturi |
| Asia-Pacific | `asia.rediacc.cloud` | Asia-Pacific | Indicații de locație, pe baza celor mai bune eforturi |

Locațiile sunt regiuni Cloudflare, nu centre de date anume. E-mailurile tranzacționale pentru regiunea Asia-Pacific pleacă din endpointul din UE. Detaliile sunt în [Regiunile de date](/ro/docs/data-regions).

## Subcontractanți și termene de preaviz

### Subcontractanți

Lista corespunde secțiunii 7 din [Acordul de prelucrare a datelor](/ro/data-processing-agreement). Toate intrările sunt subcontractanți direcți ai Rediacc (rangul 1 în lanț). Acordul de prelucrare a datelor nu numește niciun rang inferior.

| Subcontractant | Țară | Rang | Funcție |
|---|---|---|---|
| Cloudflare, Inc. | Statele Unite; rețea globală | 1 | Găzduirea portalului contului și a API-ului (Workers), baza de date a conturilor (D1), stocarea de backup găzduită de Rediacc și stocarea de obiecte (R2), livrarea de conținut, DNS, protecția formularelor împotriva boților (Turnstile), containerele serviciului de comenzi găzduit și ale Asistentului AI, precum și stocarea rapoartelor de activitate (Analytics Engine). Numai dacă clientul a acceptat textul privind Rediacc AI: transmiterea chatului către Anthropic (AI Gateway) și jurnalul acestor cereri, fără întrebări și răspunsuri |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Regiunea AWS care deservește regiunea contului | 1 | Livrarea e-mailurilor tranzacționale, cum ar fi linkurile de conectare, notificările și facturile |
| Hostinger | Uniunea Europeană (servere virtuale) | 1 | Endpoint pentru telemetrie și observabilitate, care primește date de telemetrie și jurnale de serviciu |
| Anthropic Ireland, Limited | Irlanda; prelucrare în Statele Unite, Europa, Asia și Australia, stocare în Statele Unite; pentru verificări de siguranță, asistență și incidente de securitate și în alte țări în care își desfășoară activitatea Anthropic sau grupul său | 1 | Numai dacă clientul a acceptat textul privind Rediacc AI: răspunsul în chat cu un model de AI |

Un furnizor de modele pe care un client îl conectează la Asistentul AI sau la propriul agent AI nu este un subcontractant, deoarece clientul îl alege și are contractul cu el. Furnizorii Rediacc AI sunt subcontractanți, deoarece Rediacc îi alege și are contractul cu ei.

### Termene de preaviz

| Eveniment | Termen |
|---|---|
| Adăugarea sau înlocuirea unui subcontractant | Cu cel puțin 30 de zile înainte de schimbare, prin actualizarea Acordului de prelucrare a datelor și notificarea adresei de e-mail a contului. O obiecție rezonabilă în acest termen poate duce la încetarea serviciilor afectate, cu rambursarea sumelor plătite în avans. Pentru Rediacc AI, un proprietar sau un administrator autorizează cele două companii numite în textul despre Rediacc AI prin acceptarea acestuia, iar ele pot lucra din acel moment. |
| Modificare semnificativă a Termenilor și condițiilor | Cu cel puțin 30 de zile înainte de intrarea în vigoare |
| Schimbare de preț | Cu cel puțin 30 de zile (plată lunară) sau 60 de zile (plată anuală) înainte de perioada de facturare în care se aplică |
| Remedierea unei încălcări semnificative înainte de reziliere | 30 de zile de la o notificare în formă de text |
| Exportul datelor contului după încetare | În 30 de zile, apoi ștergerea din sistemele active |
| Incident de securitate la Rediacc | Avertizare timpurie în 24 de ore și notificare în 72 de ore, ambele calculate de la momentul în care Rediacc a luat cunoștință, și un raport final în termen de o lună de la notificare. Consultați [Răspunsul la incidente de securitate](/ro/docs/security-incident-response). |

O primă notificare, pe baza celor mai bune eforturi, în 4 ore de la momentul în care Rediacc a luat cunoștință, pentru organizațiile cu profil DORA, este planificată, dar încă nelivrată. Ea rămâne la nivelul celor mai bune eforturi, fără garanție, până când există un înlocuitor desemnat și o a doua cale de alertare. Până la livrare, avertizarea timpurie în 24 de ore se aplică tuturor organizațiilor.

## Legea aplicabilă

Termenii și condițiile sunt guvernate de legile Republicii Estonia. Sub rezerva dispozițiilor din Termeni privind litigiile, Tribunalul Județean Harju (Harju Maakohus) din Tallinn are competență exclusivă. Secțiunea privind arbitrajul se aplică numai clienților al căror sediu principal de activitate se află în Statele Unite.

## Notificări de incident și contact

### Contact pentru incidente

| Scop | Contact |
|---|---|
| Incidente de securitate și raportarea vulnerabilităților | [security@rediacc.com](mailto:security@rediacc.com) |
| Întrebări despre contract, protecția datelor și subcontractanți | [contact@rediacc.com](mailto:contact@rediacc.com) |

Notificările de incident de la Rediacc ajung la proprietarii, administratorii și contactul de securitate al organizației afectate, în portal și prin e-mail. O adresă de contact DORA separată pentru fiecare organizație este planificată, dar încă nelivrată.

### Planificat și nelivrat

- O primă notificare, pe baza celor mai bune eforturi, în 4 ore de la luarea la cunoștință, pentru organizațiile cu profil DORA.
- O adresă de contact DORA pentru fiecare organizație, ca destinatar al notificărilor de incident.
- Proiecte de rapoarte de incident DORA în modelele Comisiei, pentru raportarea proprie a entității financiare.
- Blocul de identificare Rediacc (denumire legală, cod de registru, EUID, LEI când există) inclus în fiecare notificare de incident.

### Ce rămâne în sarcina entității financiare

- Registrul de informații și evaluarea caracterului critic.
- Clasificarea incidentelor și alegerea a ceea ce se depune la autoritatea competentă.
- Clauzele contractuale care nu apar în această fișă, programul de testare și informațiile pentru organul de conducere.
