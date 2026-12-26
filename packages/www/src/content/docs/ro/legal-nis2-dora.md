---
title: "NIS2 și DORA"
description: "Cum răspunde Rediacc cerințelor directivei UE privind securitatea cibernetică NIS2 și cerințelor DORA privind reziliența operațională digitală."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: ro
sourceHash: "a0e6498565264559"
---

NIS2 și DORA stabilesc cerințe de securitate cibernetică și de reziliență operațională pentru sectoarele critice și pentru sectorul financiar din UE. Rediacc oferă controale tehnice și dovezi pentru incidente. Încadrarea ca entitate esențială, evaluările de risc și raportările rămân în sarcina organizației.

## NIS2

[Directiva (UE) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) vizează entitățile „esențiale” și „importante”.

| Cerință | Capabilitatea Rediacc |
|-------------|--------------------|
| Gestionarea riscurilor (art. 21) | Criptare în repaus pentru fiecare depozit, izolare pentru fiecare depozit, acces la sisteme doar prin SSH, jurnal de audit. |
| Gestionarea incidentelor (art. 21 alin. (2) lit. (b)) | La planurile plătite, înregistrări ale fluxurilor de rețea pentru fiecare depozit, la un nivel ales pentru fiecare, și o cronologie pentru investigație. Înregistrările fluxurilor arată volumul și destinația, nu conținutul. |
| Continuitatea activității (art. 21 alin. (2) lit. (c)) | `rdc repo push` și `rdc repo pull` către destinații de backup criptate și forkuri pentru revenire. |
| Lanțul de aprovizionare (art. 21 alin. (2) lit. (d)) | Datele depozitelor rămân pe sistemele clientului, cu excepția backupurilor găzduite și a ceea ce citesc [serviciul de comenzi găzduit](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) și chatul AI. Backupurile găzduite sunt stocate criptat la Cloudflare, o companie din SUA. Serviciul de conturi Rediacc rămâne un furnizor, cu excepția cazului în care clientul îl rulează singur. Cu Rediacc AI, Anthropic este un furnizor în plus în lanț. |
| Securitatea rețelei (art. 21 alin. (2) lit. (e)) | Un daemon Docker și o rețea pentru fiecare depozit. |
| Criptare (art. 21 alin. (2) lit. (h)) | Fiecare depozit este criptat în repaus cu propria cheie. Spațiul de configurații este criptat pe partea de client. |
| Controlul accesului (art. 21 alin. (2) lit. (i)) | Chei SSH, tokenuri API cu permisiuni limitate și legate de IP, autentificare cu doi factori opțională. |
| Raportarea incidentelor (art. 23) | Declararea unui incident pornește termenele de 24 de ore și de 72 de ore. Luna pentru raportul final se calculează de la notificare. |

### Raportarea incidentelor

Butonul **Declarare incident** înregistrează momentul în care ați luat la cunoștință și pornește de la el trei termene: 24 de ore pentru avertizarea timpurie, 72 de ore pentru notificare și o lună calendaristică după notificare pentru raportul final. Fiecare etapă este pregătită ca raport semnat în PDF, JSON și STIX 2.1, cu o corespondență a câmpurilor cu directiva.

Dacă un incident este semnificativ și ce se trimite către CSIRT sau autoritatea competentă rămân la aprecierea și în raportarea clientului. Consultați [Răspunsul la incidente](/ro/docs/incident-response) și [Rapoarte de incident](/ro/docs/incident-reports).

## DORA

[Regulamentul (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) vizează băncile, asigurătorii, firmele de investiții și furnizorii de servicii de criptoactive.

| Cerință | Capabilitatea Rediacc |
|-------------|--------------------|
| Gestionarea riscurilor TIC (art. 6) | Criptare, izolare, jurnal de audit și backup ca strat de control tehnic. |
| Protecție (art. 9) | Criptare în repaus pentru fiecare depozit, izolare pentru fiecare depozit, acces doar prin SSH. |
| Detectare (art. 10) | Detectoarele de anomalii emit o notificare de securitate pentru trafic neobișnuit față de o linie de bază învățată pentru fiecare depozit. Ele nu dovedesc o încălcare a securității și acoperă doar depozitele cu captură de fluxuri pe un plan plătit. Jurnalul de audit permite verificarea pe utilizator și pe echipă. |
| Răspuns și recuperare (art. 11) | Forkuri pentru revenire și testarea recuperării, plus backup în mai multe destinații. |
| Riscul TIC generat de terți (art. 28-30) | Datele depozitelor rămân în infrastructura instituției, cu excepția backupurilor găzduite și a ceea ce citesc serviciul de comenzi găzduit și chatul AI. Backupurile găzduite sunt stocate criptat la Cloudflare, o companie din SUA. Este posibil ca utilizarea serviciului de conturi Rediacc să trebuiască totuși înregistrată ca serviciu TIC. |
| Testarea rezilienței (art. 24-27) | Testați pe un fork, nu în producție. |

### Testarea pe un fork

1. Creați un fork al depozitului de producție cu `rdc repo fork`.
2. Rulați testele pe fork.
3. Ștergeți forkul cu `rdc repo delete name:tag`.

Forkul este o copie pe același sistem care conține date de producție, așa că i se aplică controalele de acces și orice anonimizare, la fel ca în producție.

## Pagini conexe

- [Prezentare generală a conformității](/ro/docs/legal-overview)
- [Destinații de backup](/ro/docs/backup-destinations)
- [Răspunsul la incidente de securitate](/ro/docs/security-incident-response)
