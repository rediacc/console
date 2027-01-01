---
title: Integrare SIEM
description: Trimiteți evenimentele de audit Rediacc către Splunk, OpenSearch, Sentinel sau orice SIEM compatibil cu OpenTelemetry și citiți aceleași evenimente în portal.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: ro
sourceHash: "5dfa78d5ae8a4ca6"
---

# Integrare SIEM

Fiecare eveniment la nivel de cont (conectare, stocarea configurațiilor, licențe) și fiecare operațiune CLI la nivel de sistem (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) se păstrează în jurnalul de audit al serverului de conturi și se emite și ca înregistrare de jurnal OpenTelemetry. Un OpenTelemetry Collector îndreptat spre serverul de conturi trimite aceste înregistrări către Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch sau orice alt SIEM.

Implementarea de referință a colectorului se află în depozitul public, sub [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Atributele înregistrărilor

Tipurile de evenimente formează o listă închisă, iar adăugarea unuia cere o modificare de cod verificată de CI, așa că autorii de reguli se pot baza pe acest vocabular.

| Atribut | Semnificație |
|---|---|
| `event.domain` | Întotdeauna `rediacc.audit`; filtrați după el ca să ignorați alte jurnale |
| `event.name` | Tipul evenimentului, de exemplu `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` și altele |
| `enduser.id` | Utilizatorul care a inițiat evenimentul |
| `organization.id`, `team.id` | Organizația și echipa |
| `audit.data.*` | Detaliile operațiunii, aplatizate |

## Configurarea fluxului

1. Implementați colectorul:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Ascultă pe `:4318` (OTLP peste HTTP) și implicit scrie înregistrările în propria ieșire, ceea ce ajută să verificați mai întâi fluxul.

2. Îndreptați serverul de conturi spre el printr-o variabilă de mediu, apoi reporniți serverul. Un server on-premise o stabilește în mediul procesului său.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. În `config.yaml`, scoateți din comentariu un exportator și folosiți-l în locul lui `debug` în fluxul `logs`, apoi reporniți colectorul. Fișierul conține exemple pentru OpenSearch, Splunk HEC, AWS CloudWatch Logs și Microsoft Sentinel (prin exportatorul Azure Monitor). Funcționează și orice [exportator contrib](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) care acceptă jurnale.

Cheile sensibile, cum sunt parolele, tokenurile și secretele, sunt mascate în colector înainte de export.

## Reguli de detectare

Evenimentele se pretează la reguli [Sigma](https://sigmahq.io), pe care `sigma-cli` le convertește în interogări native pentru fiecare SIEM. Această regulă detectează un fork de depozit eșuat:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## Fiabilitate

Evenimentele se trimit fără a aștepta un răspuns. O întrerupere a colectorului nu blochează și nu face să eșueze nicio cerere Rediacc, iar fiecare eveniment rămâne păstrat în jurnalul de audit. Gruparea în loturi și reîncercările din colector acoperă întreruperile scurte.

## Conformitate

Fluxul de audit alimentează controalele de jurnalizare a accesului și de monitorizare, cum sunt GDPR art. 30, SOC 2 CC6.1 și CC7.2, PCI DSS Req 10 și NIS2 art. 21. Cronologiile incidentelor, termenele și rapoartele pe etape sunt funcții separate ([Răspunsul la incidente](/ro/docs/incident-response)).

## Auditul consolei

**/account/console/audit** este vizualizarea din portal a acțiunilor făcute prin consola web, pentru proprietari și administratori. Răspunde la întrebarea cine ce a rulat și este cea mai rapidă verificare înainte de a conecta un SIEM.

1. Citiți înregistrările: execuții de comenzi, salvări de configurație și de politică, verificări suplimentare și afișări de secrete, de la cele mai noi, cu ora, tipul, autorul, ținta și detaliile. Autorii de tip agent și asistență sunt marcați.
2. Filtrați după tipul evenimentului sau după ID-ul de utilizator al autorului și alegeți **Încărcare mai multe** pentru înregistrări mai vechi.
3. Verificați lanțul de hashuri. Fiecare zi arată intact, rupt sau încă necompactat, iar înregistrările care nu pot fi citite sunt numărate.

O organizație cu un plan fără audit vede o previzualizare a numărului zilnic de înregistrări și un link către pagina de abonament.

## Pagini conexe

- [Monitorizare](/ro/docs/monitoring)
- [Analiza criminalistică](/ro/docs/forensics)
- [Modelul de securitate](/ro/docs/security-model)
