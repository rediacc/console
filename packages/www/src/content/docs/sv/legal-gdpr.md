---
title: "Efterlevnad av GDPR"
description: "Så motsvarar Rediaccs självhostade arkitektur kraven i GDPR på dataskydd och integritet."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: sv
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Den allmänna dataskyddsförordningen (GDPR) styr hur personuppgifter om personer i EU samlas in, behandlas och lagras. Fullständig text: [Förordning (EU) 2016/679](https://gdpr-info.eu/).

Rediacc är självhostat, så data i repositoryn stannar på kundens maskiner och kunden bestämmer vad de innehåller. Den här sidan kopplar de relevanta artiklarna till produktens beteende. Det rättsliga ansvaret ligger kvar hos den personuppgiftsansvarige.

## Översikt över artiklarna

| Artikel | Krav | Vad Rediacc gör |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), principer | Uppgiftsminimering, integritet, konfidentialitet | Forkar skapas på samma maskin utan överföring över nätverket. Varje repository krypteras i vila med en egen nyckel. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), radering | Radera personuppgifter på begäran | `rdc repo delete` stoppar en app, och dess maskin tar bort disken efter minst 7 dagar, eller direkt när en person lägger till `--now`. Se Radering nedan. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), inbyggt dataskydd | Dataskydd som standard | Krypteringen är alltid på. Repositoryn är isolerade från varandra. Konfigurationslagret krypteras hos klienten. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), personuppgiftsbiträde | Behandling hos tredje part | Forkar och kloner stannar på kundens maskiner. Säkerhetskopior går till mål som kunden väljer. Lagret hos Rediacc körs hos Cloudflare, ett företag i USA, och tar emot dem krypterade. Rediacc är personuppgiftsbiträde för det som den hostade kommandotjänsten och AI-chatten läser. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), register | Register över behandlingen | Granskningsloggen omfattar autentisering, API-tokens, åtgärder i konfigurationslagret, licensiering och maskinåtgärder, med JSON-export från aktivitetssidan i portalen. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), säkerhet | Lämpliga tekniska åtgärder | Kryptering i vila, isolering per repository, maskinåtkomst endast via SSH, API-tokens med avgränsade behörigheter och valfri tvåfaktorsautentisering. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), anmälan av incident | Anmälan inom 72 timmar | Incidentklockorna räknar 72 timmar från det att incidenten blev känd, och stegvisa rapporter kopplar sina fält till Art. 33(3). |

## Radering

En begäran gäller oftast en enda person. Radera den personens poster i själva appen. Kopior som gjorts tidigare innehåller dem fortfarande: forkar, säkerhetskopior och diskarna som anges nedan.

`rdc repo delete` stoppar en app, och dess maskin sparar den krypterade volymen i minst 7 dagar, så att ett misstag kan ångras. För att radera en app utan denna väntetid kör en person `rdc repo delete <repo>@<machine> --now` vid en terminal. Samma kommando avslutar väntetiden för en app som redan är borttagen. Volymen för en fork tas bort direkt.

Följande lever kvar efter volymen om du inte hanterar det:

- **Säkerhetskopior i molnet** går ut en tid efter borttagningen, om en person har godkänt den. Efter en borttagning utan det godkännandet, till exempel av ett skript eller en AI, ligger de kvar tills en person tar bort dem med `rdc backup purge`. En person lägger till `--now --purge-backups` för att få dem borttagna tidigare: borttagningen börjar när kontots tid för [fördröjd radering](/sv/docs/backup-restore-retention#delayed-destruction) löper ut, som standard efter 7 dagar. Med en fördröjning på 0 börjar den direkt.
- **Konfigurationsposter.** Konfigurationsposten för en borttagen app eller fork finns kvar, med disknyckeln som öppnar dess säkerhetskopior, tills den rensas, till exempel med `rdc repo admin archive purge <name>`. Efter `--now` visar kommandot hur du även raderar nyckeln.
- **Gamla diskar efter en flytt.** `rdc repo migrate` lämnar kvar den gamla disken på den gamla maskinen i minst 7 dagar, och med `--keep-source` tills en person tar bort den. `rdc repo deleted list` visar varje disk som sparas, med den tidigaste tidpunkten för när den tas bort.
- **Kopior som lagts undan.** En kopia som en push eller en pull [lade undan](/sv/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer) ligger kvar tills en person tar bort den.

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
