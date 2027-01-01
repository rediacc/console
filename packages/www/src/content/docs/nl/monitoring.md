---
title: "Monitoring"
description: "Controleer de gezondheid van machines en repository's, containers, diensten en opslag, en voer diagnoses uit vanuit de CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: nl
sourceHash: "3f198cf606092ff9"
---

# Monitoring

De CLI meldt de gezondheid van een machine, haar repository's, containers en diensten, en de lokale omgeving. Elke controle is alleen-lezen en geeft een axitcode terug, dus dezelfde opdrachten werken handmatig en in CI.

## Gezondheid van de machine

```bash
rdc machine health server-1
```

Het rapport omvat resources van het systeem, containers, systemd-diensten, de gezondheid van schijven, koppelingen en gebruik van repository's, back-ups, licenties, verouderde processen van de Rediacc-agent, de gezondheid van repository's en proxycertificaten. Elke bevinding heeft een code, een ernst (`info`, `warning`, `error` of `critical`), een onderwerp en een toelichting. Bevindingen met een veilige oplossing hebben ook een `fix`.

| Axitcode | Betekenis |
|---|---|
| `0` | Geen bevinding |
| `1` | Waarschuwing |
| `2` | Fout |
| `3` | Kritiek: een schijf die het begeeft, of een container of dienst in een herstartlus |

Voeg `--output json` toe voor het volledige rapport, met `findings` en per repository één vermelding `repo_health`.

Certificaten die binnen 21 dagen verlopen, geven `cert.expiry.near` (een waarschuwing, onder 7 dagen een fout). De proxy vernieuwt 30 dagen van tevoren, dus een melding betekent dat het vernieuwen al dagen mislukt. `acme.challenge.cname-shared` markeert DNS-records waardoor vernieuwingen botsen. Beide worden opgelost met [repareren](/nl/docs/monitoring-repair).

## Gezondheid van repository's

Een Rediaccfile kan een functie `health()` definiëren: axitcode `0` is in orde, `1` een waarschuwing en `2` een fout ([Diensten](/nl/docs/services)).

```bash
rdc repo health my-app@server-1
```

Een repository zonder controle `health()` toont **no check** en eindigt met `0`; ze wordt nooit als gezond gemeld. Een controle die te lang duurt, wordt afgebroken of de machine niet kan bereiken, is een fout. `rdc machine health` voert de controle van elke aangekoppelde repository uit en verwerkt het slechtste niveau in de eigen axitcode.

## Containers, diensten en repository's

`rdc machine status` heeft per weergave één optie. Elke weergave accepteert `--output json`.

| Opdracht | Toont |
|---|---|
| `rdc machine status server-1` | Overzicht van host, geheugen, schijf, datastore en per repository |
| `rdc machine status server-1 --containers` | Status, gezondheid, CPU, geheugen en bijbehorende repository van containers |
| `rdc machine status server-1 --services` | systemd-units, status en aantal herstarts |
| `rdc machine status server-1 --repositories` | Grootte, koppelstatus, Docker-daemon, containers en schijfgebruik |

`--health-check` voegt actieve controles van containers toe. `--stability-check` markeert mislukte units en units met meer dan 3 herstarts. `--search <text>` filtert repository's op naam of koppelpad.

## Gezondheid van de opslag

`rdc machine status server-1 --storage-health` meldt per repository het quotum, de toewijzing, unieke en gedeelde gegevens en terug te winnen ruimte, plus een samenvatting van de pool. Zie [Gezondheid van de opslag en scrub](/nl/docs/monitoring-storage).

## Repareren

`rdc machine repair` past de veilige oplossingen voor gezondheidsbevindingen toe en controleert opnieuw. De klassen, onderhoudsvensters, het repareren van repository's en het ACME-anker staan in [Repareren](/nl/docs/monitoring-repair).

## Diagnose

```bash
rdc doctor
```

`rdc doctor` controleert de CLI, Node.js, de Rediacc-agent, Docker, de actieve configuratie, de SSH-sleutel en de ondersteuning voor lokale virtuele machines. Elke controle meldt OK, Warning of Error, en de axitcode is overeenkomstig `0`, `1` of `2`. Voer deze opdracht als eerste uit wanneer iets mislukt.

## Gereedheid van diensten tijdens een deployment

Tijdens `repo up` worden diensten die Docker als gezond meldt, meteen vertrouwd. Andere HTTP-diensten worden maximaal 15 seconden via TCP getest. Een [gezondheidscontrole van Docker](https://docs.docker.com/reference/dockerfile/#healthcheck) op langzaam startende diensten geeft deployments een duidelijk signaal dat ze gereed zijn.

## Gerelateerd

- [Monitoring: repareren](/nl/docs/monitoring-repair)
- [Monitoring: gezondheid van de opslag en scrub](/nl/docs/monitoring-storage)
- [Problemen oplossen](/nl/docs/troubleshooting)
- [Diensten](/nl/docs/services)
- [SIEM-integratie](/nl/docs/siem-integration)
