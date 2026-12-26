---
title: "Analiza criminalistică: dovezi din interiorul unui depozit compromis"
description: "Înregistrați fluxurile de rețea și deschiderile de fișiere sensibile pentru fiecare depozit, la un nivel de captură ales, păstrate ca dovezi semnate și înlănțuite care rezistă unei compromiteri."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: ro
sourceHash: "a4fb641949a85020"
---

# Analiza criminalistică

Analiza criminalistică răspunde la două întrebări după ce un software dintr-un depozit a fost compromis: când au fost luate datele și ce date au fost luate. Rediacc nu poate închide o breșă dintr-un software terț, așa că înregistrează dovezi care rezistă compromiterii. Un colector de pe sistem scrie înregistrările în afara depozitului, iar ele sunt trimise într-o stocare pe care administratorii clientului nu o pot modifica. În conturile găzduite de Rediacc, această stocare este planificată și încă indisponibilă, deci acolo nu se păstrează înregistrări.

Înregistrările dovedesc volumul, destinația și momentul, nu conținutul. [Fluxul de incident](/ro/docs/incident-response) le citește, iar [rapoartele de incident](/ro/docs/incident-reports) le transformă în documente semnate pentru o autoritate de reglementare.

## Ce se înregistrează

Captura se face pentru fiecare depozit.

| Înregistrare | Conținut |
|---|---|
| Flux de rețea | Ora, procesul, adresa și portul de destinație, protocolul, octeții trimiși și primiți, numele DNS, ASN și țara, când sunt cunoscute |
| Deschidere de fișier | Ora, procesul și calea, pentru o cale din lista de căi sensibile |
| Semnal de activitate (heartbeat) | Un marcaj semnat în fiecare lot, astfel că un colector oprit apare ca o lipsă, nu ca liniște |

Lista implicită de căi sensibile cuprinde fișierele `.env`, cheile, certificatele, bazele de date de parole și exporturile de baze de date. Un depozit poate extinde sau înlocui lista. Conținutul pachetelor și al fișierelor nu se înregistrează niciodată.

## Setarea nivelului de captură

Fiecare depozit are un singur nivel. Un nivel superior înregistrează tot ce înregistrează unul inferior.

| Nivel | Ce se înregistrează |
|---|---|
| `basic` | Un rezumat la fiecare 5 minute pentru fiecare destinație, port și protocol |
| `standard` | O înregistrare de flux în fiecare minut, cu procesul și numele DNS |
| `full` | Standard, plus deschiderile de fișiere de pe căile sensibile |

```bash
rdc forensics level mail standard
```

Nivelul este limitat la ce include planul, iar un plan fără cotă de analiză criminalistică nu înregistrează nimic. Analiza criminalistică este doar pentru planurile plătite, iar după trecerea la un plan superior istoricul este gol la început. Cota de analiză criminalistică a unui plan este un sfert din cota lui de stocare de backup ([Prețuri](/ro/pricing)).

Un depozit al cărui trafic de ieșire crește brusc mult peste nivelul lui obișnuit trece automat la `full` pentru 24 de ore ([Analiza criminalistică: detectare](/ro/docs/forensics-detection)).

## Cotă și păstrare

Când cota este plină, cele mai vechi înregistrări se elimină primele. Ultimele 7 zile sunt blocate și nu se elimină niciodată. Dacă înregistrările blocate depășesc singure cota, loturile noi sunt refuzate, iar nivelul coboară la `basic` atunci când volumul prognozat nu ar încăpea. Proprietarii și administratorii sunt anunțați la 80 la sută din cotă, la coborârea la `basic` și la un refuz.

Înregistrările dintr-un incident declarat sunt reținute până la 30 de zile după închiderea incidentului ([Răspunsul la incidente](/ro/docs/incident-response)).

## Integritate

Înregistrările se trimit în loturi la fiecare 30 de secunde. Fiecare lot este semnat de sistem și legat de cel anterior, așa că un lot eliminat sau modificat rupe lanțul. Sistemul poate adăuga înregistrări, dar nu le poate suprascrie sau șterge. Cât timp conexiunea este întreruptă, loturile așteaptă local. Fișierele zilnice de audit se înlănțuie la fel.

`rdc forensics verify` și butonul **Verificare dovezi** de pe pagina de investigație recalculează lanțurile și listează toate lipsurile sau modificările.

## Ce poate citi Rediacc

Serverul de conturi citește destinațiile, porturile, numele proceselor, numele DNS, numărul de octeți și căile fișierelor sensibile, pentru că cronologia și detectarea au nevoie de ele. Adresele clienților care se conectează sunt stocate trunchiat și șterse complet după 30 de zile, iar lanțul se verifică în continuare. Destinațiile de ieșire rămân întregi, pentru că ele sunt dovada.

Clienții citesc înregistrările printr-o investigație, care necesită un plan plătit, rolul de proprietar sau administrator și o reautentificare recentă. Fiecare vizualizare este înregistrată în audit. Asistența Rediacc vede datele de analiză criminalistică doar în baza unei autorizații limitate în timp, emise de client. Condițiile de prelucrare se află în [acordul de prelucrare a datelor](/ro/data-processing-agreement).

## Pagini conexe

- [Analiza criminalistică: detectare](/ro/docs/forensics-detection)
- [Răspunsul la incidente](/ro/docs/incident-response)
- [Rapoarte de incident](/ro/docs/incident-reports)
