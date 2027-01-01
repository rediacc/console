---
title: SIEM integracija
description: Nukreipkite Rediacc audito įvykius į Splunk, OpenSearch, Sentinel ar bet kurią su OpenTelemetry suderinamą SIEM ir skaitykite tuos pačius įvykius portale.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: lt
sourceHash: "5dfa78d5ae8a4ca6"
---

# SIEM integracija

Kiekvienas paskyros lygio įvykis (prisijungimas, konfigūracijų duomenų saugykla, licencijos) ir kiekviena įrenginio lygio CLI operacija (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) įrašoma į paskyrų serverio audito žurnalą ir taip pat perduodama kaip OpenTelemetry žurnalo įrašas. Į paskyrų serverį nukreiptas OpenTelemetry Collector persiunčia šiuos įrašus į Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch ar bet kurią kitą SIEM.

Pavyzdinis kaupiklio (collector) diegimas yra viešojoje saugykloje, kataloge [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Įrašo atributai

Įvykių tipai sudaro uždarą sąrašą, o naujam tipui pridėti reikia CI tikrinamo kodo pakeitimo, todėl taisyklių autoriai gali pasikliauti šiuo žodynu.

| Atributas | Reikšmė |
|---|---|
| `event.domain` | Visada `rediacc.audit`; filtruokite pagal jį, kad atsietumėte kitus žurnalus |
| `event.name` | Įvykio tipas, pavyzdžiui, `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` ir pan. |
| `enduser.id` | Įvykį sukėlęs naudotojas |
| `organization.id`, `team.id` | Organizacijos ir komandos apimtis |
| `audit.data.*` | Išskleista operacijos informacija |

## Duomenų srauto sąranka

1. Įdiekite kaupiklį:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Jis klausosi `:4318` (OTLP per HTTP) ir pagal numatytuosius nustatymus spausdina įrašus į savo išvestį, todėl patogu pirmiausia patikrinti srautą.

2. Aplinkos kintamuoju nukreipkite į jį paskyrų serverį ir paleiskite serverį iš naujo. Savo serveriuose veikiantis serveris kintamąjį nustato proceso aplinkoje.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. Faile `config.yaml` atkomentuokite vieną eksportuoklį, naudokite jį vietoj `debug` sraute `logs` ir paleiskite kaupiklį iš naujo. Faile yra pavyzdžiai OpenSearch, Splunk HEC, AWS CloudWatch Logs ir Microsoft Sentinel (per Azure Monitor eksportuoklį). Tinka ir bet kuris žurnalus priimantis [contrib eksportuoklis](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter).

Jautrūs raktai, pavyzdžiui, slaptažodžiai, žetonai ir paslaptys, kaupiklyje paslepiami prieš eksportuojant.

## Aptikimo taisyklės

Įvykiai tinka [Sigma](https://sigmahq.io) taisyklėms, kurias `sigma-cli` paverčia kiekvienos SIEM užklausomis. Ši taisyklė atitinka nepavykusį saugyklos atšakos kūrimą:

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

## Patikimumas

Įvykiai siunčiami nelaukiant atsakymo. Kaupiklio sutrikimas niekada neblokuoja ir nesužlugdo Rediacc užklausos, o kiekvienas įvykis vis tiek lieka audito žurnale. Trumpus sutrikimus įveikia kaupiklio paketavimas ir pakartotiniai bandymai.

## Atitiktis

Audito duomenų srautas yra pagrindas prieigos registravimo ir stebėjimo priemonėms, pavyzdžiui, BDAR 30 straipsnio, SOC 2 CC6.1 ir CC7.2, PCI DSS 10 reikalavimo ir NIS2 21 straipsnio. Incidentų laiko juostos, terminai ir etapinės ataskaitos yra atskiros funkcijos ([Reagavimas į incidentus](/lt/docs/incident-response)).

## Konsolės auditas

**/account/console/audit** yra savininkams ir administratoriams skirtas portalo rodinys su veiksmais, atliktais per žiniatinklio konsolę. Jis atsako, kas ką įvykdė, ir yra greičiausias būdas pasitikrinti prieš prijungiant SIEM.

1. Skaitykite įrašus: komandų vykdymai, konfigūracijos ir politikos įrašymai, papildomi patvirtinimai ir atskleidimai, naujausi viršuje, su laiku, tipu, vykdytoju, objektu ir išsamia informacija. Agentų ir pagalbos komandos veiksmai pažymėti.
2. Filtruokite pagal įvykio tipą ar vykdytojo naudotojo ID ir pasirinkite **Įkelti daugiau**, kad pamatytumėte senesnius įrašus.
3. Patikrinkite maišų grandinę. Kiekvienai dienai rodoma: nepažeista, pažeista arba dar nesutankinta, o neperskaitomi įrašai suskaičiuojami.

Organizacija, kurios plane audito nėra, mato dienos įrašų skaičių peržiūrą ir nuorodą į prenumeratos puslapį.

## Susiję puslapiai

- [Stebėjimas](/lt/docs/monitoring)
- [Ekspertizė](/lt/docs/forensics)
- [Saugumo modelis](/lt/docs/security-model)
