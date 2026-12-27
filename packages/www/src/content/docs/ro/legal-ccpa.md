---
title: "Conformitatea cu CCPA"
description: "Cum răspunde modelul găzduit propriu al Rediacc cerințelor California Consumer Privacy Act privind protecția datelor consumatorilor."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: ro
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California Consumer Privacy Act (CCPA) este o lege de stat care le dă consumatorilor din California drepturi asupra informațiilor lor personale, între care dreptul de a ști ce date sunt colectate, dreptul de a obține ștergerea lor și dreptul de a se opune vânzării lor.

Referință: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Corespondența cu drepturile consumatorilor

CCPA se concentrează pe drepturile consumatorilor privind informațiile personale. Rediacc este un instrument găzduit propriu, implementat pe infrastructura dumneavoastră, nu un serviciu terț care colectează sau vinde date ale consumatorilor. Tabelul de mai jos arată cum sprijină Rediacc conformitatea organizației dumneavoastră cu drepturile din CCPA.

| Drept CCPA | Cerință | Ce oferă Rediacc |
|-----------|-------------|-------------------|
| Dreptul de a ști (1798.100) | Comunicarea categoriilor de date colectate și a scopurilor | Jurnalele de audit urmăresc toate operațiunile cu date. Găzduit propriu: organizația dumneavoastră vede integral ce date există în fiecare depozit. |
| Dreptul la ștergere (1798.105) | Ștergerea, la cerere, a informațiilor personale ale consumatorului | `rdc repo delete` oprește o aplicație și îi elimină volumul criptat după cel puțin 7 zile. Pentru a-l șterge fără această așteptare, o persoană adaugă `--now` la un terminal. Un fork șters este eliminat imediat. [Ștergerea datelor](/ro/docs/legal-gdpr#erasure) numește copiile care rămân până când se ocupă cineva de ele. |
| Dreptul de opoziție (1798.120) | Informațiile personale să nu fie vândute sau partajate | Datele din depozite rămân pe serverele clientului. Rediacc le primește numai ca backupuri criptate, dacă clientul folosește stocarea de backup găzduită de Rediacc, și ca ceea ce citesc serviciul de comenzi găzduit și chatul AI, dacă clientul le folosește. Rediacc nu vinde informații personale. Spațiul de configurații este criptat pe partea de client, deci serverul nu îl poate citi. |
| Securitatea datelor (1798.150) | Aplicarea unor măsuri de securitate rezonabile | Criptare AES-256 în repaus pentru fiecare depozit, izolare de rețea, acces numai prin SSH, daemoni Docker izolați, jurnal de audit. Spațiul de configurații este criptat pe partea de client. |

## Statutul de furnizor de servicii

Rediacc nu are acces la datele consumatorilor din depozitele clientului, cu excepția a ceea ce citesc [serviciul de comenzi găzduit](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) și chatul AI atunci când clientul le folosește. Echipa IT a clientului operează Rediacc pe infrastructura proprie a clientului. Compania Rediacc primește însă date de cont, date de licență și telemetrie, așa cum arată [Politica de confidențialitate](/ro/privacy-policy), precum și configurații și backupuri criptate, dacă clientul folosește stocarea ei găzduită. Consecințele:

- Fără serviciul de comenzi găzduit și fără chatul AI, Rediacc nu prelucrează datele din depozite de pe sistemele clientului
- Pentru serviciile găzduite, cum ar fi stocarea configurațiilor și a backupurilor, serviciul de comenzi găzduit și chatul AI, se aplică [Acordul de prelucrare a datelor](/ro/data-processing-agreement)
- Obligațiile din CCPA privesc relația dintre organizația dumneavoastră și consumatorii ei

## Inventarul datelor

Fiecare depozit Rediacc este o unitate de date distinctă și criptată, cu un GUID unic. Puteți inventaria exact ce date există și unde:

- `rdc machine status <machine> --repositories` listează toate depozitele de pe un sistem, cu dimensiunea și starea montării
- Fiecare depozit este izolat la nivel de sistem de fișiere, rețea și container
- Relațiile de fork sunt urmărite, deci puteți identifica toate copiile unui set de date

CCPA cere o evidență a locurilor în care se află datele (data mapping). Modelul de depozite al Rediacc o oferă: un GUID pentru fiecare set de date, care poate fi enumerat pe fiecare sistem, cu proveniența forkurilor urmărită.
