---
title: "Rapoarte de incident: pe etape, semnate și verificabile"
description: "Generați avertizarea timpurie, notificarea și raportul final pentru un incident în format JSON, STIX 2.1 sau PDF, semnate și verificabile, cu câmpuri corelate cu NIS2 și GDPR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: ro
sourceHash: "e5e95424f08100dd"
---

# Rapoarte de incident

Un incident declarat ([Răspunsul la incidente](/ro/docs/incident-response)) produce trei rapoarte pe etape, de depus la o autoritate de reglementare. Rapoartele sunt planificate și încă indisponibile în conturile găzduite de Rediacc. Rediacc generează documentele din dovezi. Decizia dacă un incident este semnificativ sau trebuie raportat rămâne a clientului, iar fiecare raport precizează acest lucru. Rediacc nu depune nimic în numele clientului.

## Etape

Fiecare etapă preia secțiunile etapei anterioare.

| Etapă | Termen | Adaugă |
|---|---|---|
| Avertizare timpurie | 24 de ore de la luarea la cunoștință | Antet, cronologie, indicatori de compromitere, suspiciunea de act rău intenționat și impactul transfrontalier |
| Notificare | 72 de ore de la luarea la cunoștință | Evaluarea inițială, impactul asupra datelor și tehnicile ATT&CK |
| Raport final | O lună calendaristică de la notificare | Cauza principală și măsurile de atenuare |

Raportul final urmează unei notificări, deci generați mai întâi notificarea. Fiecare fapt arată cum este cunoscut: observat în dovezi, introdus de client sau dedus. Un fapt dedus are un grad de încredere și un motiv. Evaluarea, categoriile de date, statele membre, cauza suspectată, măsurile luate, punctul de contact și tehnicile se introduc pe pagina incidentului înainte de generare.

## Generarea unui raport

Acolo unde rapoartele sunt disponibile, ele se generează astfel:

1. Deschideți pagina incidentului și completați datele clientului pentru etapa respectivă.
2. Descărcați etapa în formatul dorit sau rulați:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` se aplică numai împreună cu `--stage` și are valoarea implicită `json`. Fișierul este denumit după ID-ul raportului.

| Format | Utilizare |
|---|---|
| JSON | Forma de referință, verificabilă |
| STIX 2.1 | Un pachet de indicatori pentru instrumente de informații despre amenințări |
| PDF | Un document lizibil, cu clauza de declinare a răspunderii, un cod QR și hash-ul raportului în fiecare subsol |

Rapoartele PDF sunt disponibile în toate limbile site-ului.

## Verificarea unui raport

Fiecare raport este semnat, deci orice modificare după semnare este detectată. Există trei verificări:

- **Pagina de verificare.** Codul QR din PDF deschide `/account/verify/report/<id>`. Verificarea rulează în browser și nu se încarcă nimic. Un fișier JSON este verificat integral. Un PDF poate fi doar comparat cu hash-ul raportului, așa că verificați fișierul JSON din care provine.
- **CLI.** Pentru un raport JSON:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Comanda se încheie cu codul `1` când conținutul sau semnătura nu se potrivesc.
- **Ștampila dovezilor.** În fiecare raport, rezultatul acțiunii **Verificare dovezi** pentru intervalul respectiv.

## Corespondența câmpurilor

Câmpurile raportului corespund cerințelor din NIS2 Art. 23(4) și GDPR Art. 33(3), astfel încât conținutul se preia fără a fi tastat din nou. Modelul DORA pentru incidente majore (Regulamentul de punere în aplicare (UE) 2025/302, anexa I) este un set de rapoarte separat, cu propriile câmpuri numerotate, și nu este corelat cu etapele NIS2. De exemplu, momentul luării la cunoștință corespunde cu NIS2 Art. 23(4)(a) și cu GDPR Art. 33(1), iar cronologia, cu Art. 23(4)(d) și Art. 33(3)(a). Un câmp fără echivalent într-un regim precizează motivul.

## Ce nu susține un raport

- Înregistrările de flux dovedesc volumul și destinația, nu conținutul.
- Decizia dacă incidentul este semnificativ sau trebuie raportat aparține clientului.

## Pagini conexe

- [Răspunsul la incidente](/ro/docs/incident-response)
- [Analiza criminalistică](/ro/docs/forensics)
- [Răspunsul la incidente de securitate](/ro/docs/security-incident-response)
