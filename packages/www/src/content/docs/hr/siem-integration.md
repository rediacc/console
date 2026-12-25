---
title: Integracija sa SIEM-om
description: Prosljeđujte Rediacc revizijske događaje u Splunk, OpenSearch, Sentinel ili bilo koji SIEM kompatibilan s OpenTelemetryjem i čitajte iste događaje na portalu.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: hr
sourceHash: "5dfa78d5ae8a4ca6"
---

# Integracija sa SIEM-om

Svaki događaj na razini korisničkog računa (prijava, pohrana konfiguracija, licence) i svaka CLI radnja na razini stroja (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) pohranjuje se u revizijskom dnevniku poslužitelja korisničkih računa i šalje se i kao OpenTelemetry zapis dnevnika. OpenTelemetry Collector usmjeren na poslužitelj korisničkih računa prosljeđuje te zapise u Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch ili bilo koji drugi SIEM.

Referentna instalacija collectora nalazi se u javnom repozitoriju pod [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Atributi zapisa

Vrste događaja čine zatvoren popis, a dodavanje nove traži promjenu koda koju provjerava CI, pa se autori pravila mogu osloniti na taj rječnik.

| Atribut | Značenje |
|---|---|
| `event.domain` | Uvijek `rediacc.audit`; filtrirajte po njemu da zanemarite druge dnevnike |
| `event.name` | Vrsta događaja, na primjer `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` i tako dalje |
| `enduser.id` | Korisnik koji je pokrenuo radnju |
| `organization.id`, `team.id` | Doseg organizacije i tima |
| `audit.data.*` | Pojedinosti radnje, svedene na jednu razinu |

## Postavljanje cjevovoda

1. Postavite collector:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Sluša na `:4318` (OTLP preko HTTP-a) i prema zadanim postavkama ispisuje zapise na vlastiti izlaz, što je korisno da najprije provjerite cjevovod.

2. Usmjerite poslužitelj korisničkih računa na njega varijablom okruženja, a zatim ponovno pokrenite poslužitelj. Vlastiti poslužitelj postavlja je u okruženju svog procesa.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. U datoteci `config.yaml` uklonite komentar s jednog izvoznika i upotrijebite ga umjesto `debug` u cjevovodu `logs`, a zatim ponovno pokrenite collector. Datoteka sadrži primjere za OpenSearch, Splunk HEC, AWS CloudWatch Logs i Microsoft Sentinel (putem izvoznika Azure Monitor). Radi i bilo koji [contrib izvoznik](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) koji prihvaća dnevnike.

Osjetljivi ključevi kao što su lozinke, tokeni i tajne skrivaju se u collectoru prije izvoza.

## Pravila za otkrivanje

Događaji su prikladni za [Sigma](https://sigmahq.io) pravila, koja `sigma-cli` pretvara u izvorne upite za svaki SIEM. Ovo pravilo odgovara neuspjelom forku repozitorija:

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

## Pouzdanost

Slanje se obavlja bez čekanja na potvrdu. Ispad collectora nikada ne zaustavlja zahtjev prema sustavu Rediacc niti uzrokuje njegov neuspjeh, a svaki se događaj i dalje čuva u revizijskom dnevniku. Grupiranje i ponovni pokušaji u collectoru premošćuju kratke ispade.

## Usklađenost

Revizijski cjevovod služi kao ulaz za kontrole bilježenja pristupa i nadzora, kao što su čl. 30. GDPR-a, SOC 2 CC6.1 i CC7.2, PCI DSS zahtjev 10 i čl. 21. direktive NIS2. Vremenske crte incidenata, rokovi i izvješća po fazama zasebne su značajke ([Odgovor na incident](/hr/docs/incident-response)).

## Revizija konzole

**/account/console/audit** prikaz je na portalu s radnjama izvedenima putem web-konzole, namijenjen vlasnicima i administratorima. Odgovara na pitanje tko je što pokrenuo i najbrža je provjera prije povezivanja sa SIEM-om.

1. Pročitajte zapise: pokretanja naredbi, spremanja konfiguracija i pravila, dodatne provjere i otkrivanja, od najnovijih, s vremenom, vrstom, počiniteljem, ciljem i pojedinostima. Počinitelji koji su agenti ili podrška posebno su označeni.
2. Filtrirajte po vrsti događaja ili ID-u korisnika koji je počinitelj i za starije zapise odaberite **Učitaj više**.
3. Provjerite lanac hasheva. Za svaki dan prikazuje se je li netaknut, prekinut ili još nije sažet, a nečitljivi se zapisi broje.

Organizacija s paketom bez revizije vidi pregled dnevnog broja zapisa i poveznicu na stranicu pretplate.

## Povezano

- [Nadzor](/hr/docs/monitoring)
- [Forenzika](/hr/docs/forensics)
- [Sigurnosni model](/hr/docs/security-model)
