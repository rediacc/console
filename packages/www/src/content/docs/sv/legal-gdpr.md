---
title: "Efterlevnad av GDPR"
description: "Så motsvarar Rediaccs självhostade arkitektur kraven i GDPR på dataskydd och integritet."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: sv
sourceHash: "4e6639f4d91efa43"
---

Den allmänna dataskyddsförordningen (GDPR) styr hur personuppgifter om personer i EU samlas in, behandlas och lagras. Fullständig text: [Förordning (EU) 2016/679](https://gdpr-info.eu/).

Rediacc är självhostat, så data i repositoryn stannar på kundens maskiner och kunden bestämmer vad de innehåller. Den här sidan kopplar de relevanta artiklarna till produktens beteende. Det rättsliga ansvaret ligger kvar hos den personuppgiftsansvarige.

## Översikt över artiklarna

| Artikel | Krav | Vad Rediacc gör |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), principer | Uppgiftsminimering, integritet, konfidentialitet | Forkar skapas på samma maskin utan överföring över nätverket. Varje repository krypteras i vila med en egen nyckel. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), radering | Radera personuppgifter på begäran | `rdc repo delete` tar bort ett repository och dess data från maskinen. Se Radering nedan om säkerhetskopior. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), inbyggt dataskydd | Dataskydd som standard | Krypteringen är alltid på. Repositoryn är isolerade från varandra. Konfigurationslagret krypteras hos klienten. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), personuppgiftsbiträde | Behandling hos tredje part | Forkar och kloner stannar på kundens maskiner. Säkerhetskopior går till mål som kunden väljer. Lagret hos Rediacc körs hos Cloudflare, ett företag i USA, och tar emot dem krypterade. Rediacc är personuppgiftsbiträde för det som den hostade kommandotjänsten och AI-chatten läser. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), register | Register över behandlingen | Granskningsloggen omfattar autentisering, API-tokens, åtgärder i konfigurationslagret, licensiering och maskinåtgärder, med JSON-export från aktivitetssidan i portalen. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), säkerhet | Lämpliga tekniska åtgärder | Kryptering i vila, isolering per repository, maskinåtkomst endast via SSH, API-tokens med avgränsade behörigheter och valfri tvåfaktorsautentisering. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), anmälan av incident | Anmälan inom 72 timmar | Incidentklockorna räknar 72 timmar från det att incidenten blev känd, och stegvisa rapporter kopplar sina fält till Art. 33(3). |

## Radering

`rdc repo delete` tar bort repositoryts volym på maskinen. Två saker lever kvar om du inte hanterar dem:

- **Säkerhetskopior i molnet** går ut enligt sitt eget schema. Lägg till `--purge-backups` för att få dem borttagna tidigare: borttagningen börjar när kontots tid för [fördröjd radering](/sv/docs/backup-restore-retention#delayed-destruction) löper ut, som standard efter 7 dagar. Med en fördröjning på 0 börjar den direkt.
- **Arkiverade konfigurationsposter.** Konfigurationsposten för en borttagen fork går att återställa tills den rensas med `rdc repo admin archive purge <name>`, som också tar bort dess disknyckel.

Kopior på andra maskiner, säkerhetskopior på andra mål och exporter är kundens ansvar att ta bort.

## Anmälan av personuppgiftsincident

I betalda planer startar Incident Response klockorna på 24 timmar och 72 timmar när en incident deklareras. Månaden för slutrapporten räknas från anmälan. Data om nätverksflöden för valda repositoryn är planerade och ännu inte tillgängliga på konton som Rediacc driver. De visar volym och mål, inte innehåll. Om en incident måste anmälas, och vad som lämnas in, är fortfarande den personuppgiftsansvariges bedömning. Se [Incidentrapporter](/sv/docs/incident-reports).

## Kopior utanför produktion

En fork av produktionen innehåller produktionsdata. `up()`-hooken i Rediaccfile kan köra skript för sanering efter en fork, till exempel för att ta bort personuppgifter ur databaser och tokens ur sessioner, så att utvecklingskopior behåller strukturen utan identiteter. Rediacc kör inte sådana skript automatiskt, utan de är kundens egna.

## Personuppgiftsansvarig och biträde

För data i repositoryn är kunden både personuppgiftsansvarig och personuppgiftsbiträde. För det som [den hostade kommandotjänsten](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) och AI-chatten läser från repositoryn är Rediacc personuppgiftsbiträde. Om organisationen har godkänt texten om Rediacc AI besvarar Anthropic Ireland, Limited chatten som underbiträde till Rediacc, och Cloudflare, Inc. skickar den vidare. Rediacc driver kontotjänsten, som behandlar kontodata som medlemmars e-postadresser, licensuppgifter och granskningshändelser, och som lagrar konfigurationer och säkerhetskopior hos Rediacc som är krypterade med nycklar som kunden har. Tjänsten körs hos Cloudflare, ett företag i USA, om inte kunden kör den på en egen server. Valet av region är permanent: se [Dataregioner](/sv/docs/data-regions).

## Relaterat

- [Vad regelefterlevnad faktiskt kräver](/sv/docs/legal-overview)
- [Datasuveränitet](/sv/docs/legal-data-sovereignty)
- [Konfigurationslagring](/sv/docs/config-storage)
