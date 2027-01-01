---
title: SIEM-integraatio
description: Ohjaa Rediaccin auditointitapahtumat Splunkiin, OpenSearchiin, Sentineliin tai mihin tahansa OpenTelemetry-yhteensopivaan SIEM-järjestelmään ja lue samat tapahtumat portaalissa.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: fi
sourceHash: "5dfa78d5ae8a4ca6"
---

# SIEM-integraatio

Jokainen tilitason tapahtuma (kirjautuminen, konfiguraatiovarasto, lisenssit) ja jokainen konetason CLI-toiminto (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) tallennetaan tilipalvelimen auditointilokiin ja lähetetään myös OpenTelemetry-lokitietueena. Tilipalvelimeen kohdistettu OpenTelemetry Collector välittää tietueet Splunkiin, OpenSearchiin, Microsoft Sentineliin, AWS CloudWatchiin tai mihin tahansa muuhun SIEM-järjestelmään.

Collectorin viitekäyttöönotto on julkisessa Git-koodivarastossa hakemistossa [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Tietueen attribuutit

Tapahtumatyypit muodostavat suljetun luettelon, ja uuden lisääminen vaatii CI:n valvoman koodimuutoksen, joten sääntöjen tekijät voivat luottaa sanastoon.

| Attribuutti | Merkitys |
|---|---|
| `event.domain` | Aina `rediacc.audit`; suodata sen perusteella, niin muut lokit jäävät pois |
| `event.name` | Tapahtumatyyppi, esimerkiksi `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` ja niin edelleen |
| `enduser.id` | Toiminnon käynnistänyt käyttäjä |
| `organization.id`, `team.id` | Organisaatio- ja tiimirajaus |
| `audit.data.*` | Toiminnon tiedot litistettyinä |

## Putken käyttöönotto

1. Ota collector käyttöön:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Se kuuntelee osoitetta `:4318` (OTLP over HTTP) ja tulostaa oletuksena tietueet omaan tulosteeseensa, joten putken toiminta on helppo tarkistaa ensin.

2. Ohjaa tilipalvelin käyttämään sitä ympäristömuuttujalla ja käynnistä palvelin uudelleen. On-premise-palvelimella muuttuja asetetaan palvelimen prosessiympäristöön.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. Poista tiedostossa `config.yaml` yhden exporterin kommenttimerkit, käytä sitä `logs`-putkessa `debug`-exporterin sijaan ja käynnistä collector uudelleen. Tiedostossa on esimerkit OpenSearchille, Splunk HEC:lle, AWS CloudWatch Logsille ja Microsoft Sentinelille (Azure Monitor -exporterin kautta). Myös mikä tahansa lokeja vastaanottava [contrib-exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) toimii.

Arkaluonteiset avaimet, kuten salasanat, tunnukset ja salaisuudet, peitetään collectorissa ennen vientiä.

## Havaitsemissäännöt

Tapahtumat sopivat [Sigma](https://sigmahq.io)-sääntöihin, jotka `sigma-cli` muuntaa kunkin SIEM-järjestelmän omiksi kyselyiksi. Tämä sääntö tunnistaa säilön haarauttamisen, joka epäonnistui:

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

## Luotettavuus

Lähetys tehdään odottamatta vastausta. Collectorin katko ei koskaan estä tai kaada Rediaccin pyyntöä, ja jokainen tapahtuma säilyy silti auditointilokissa. Collectorin eräkäsittely ja uudelleenyritykset kattavat lyhyet katkot.

## Vaatimustenmukaisuus

Auditointiputki on syöte käytön lokituksen ja valvonnan hallintakeinoille, kuten GDPR:n artikla 30, SOC 2 CC6.1 ja CC7.2, PCI DSS vaatimus 10 ja NIS2:n artikla 21. Poikkeamien aikajanat, määräajat ja vaiheittaiset raportit ovat erillisiä ominaisuuksia ([Poikkeamiin reagointi](/fi/docs/incident-response)).

## Konsolin auditointi

**/account/console/audit** on portaalin näkymä verkkokonsolin kautta tehdyistä toimista omistajille ja ylläpitäjille. Se kertoo, kuka ajoi mitä, ja on nopein tarkistus ennen SIEM-järjestelmän kytkemistä.

1. Lue tietueet: komentojen ajot, konfiguraation ja käytäntöjen tallennukset, lisävahvistukset ja paljastukset, uusin ensin, sekä aika, tyyppi, tekijä, kohde ja tiedot. Agentti- ja tukitekijät on merkitty.
2. Suodata tapahtumatyypin tai tekijän käyttäjätunnisteen mukaan ja valitse **Lataa lisää** nähdäksesi vanhemmat tietueet.
3. Tarkista tiivisteketju. Kunkin päivän kohdalla näkyy, onko ketju ehjä, rikki vai ei vielä tiivistetty, ja lukukelvottomat tietueet lasketaan.

Organisaatio, jonka paketti ei sisällä auditointia, näkee esikatselun päivittäisistä tietuemääristä ja linkin tilaussivulle.

## Aiheeseen liittyvää

- [Valvonta](/fi/docs/monitoring)
- [Forensiikka](/fi/docs/forensics)
- [Turvallisuusmalli](/fi/docs/security-model)
