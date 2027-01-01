---
title: "Naleving van de AVG"
description: "Hoe de self-hosted architectuur van Rediacc aansluit op de eisen van de AVG voor gegevensbescherming en privacy."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: nl
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

De Algemene verordening gegevensbescherming (AVG) regelt hoe persoonsgegevens van personen in de EU worden verzameld, verwerkt en opgeslagen. Volledige tekst: [Verordening (EU) 2016/679](https://gdpr-info.eu/).

Rediacc is self-hosted, dus de gegevens van repository's blijven op de machines van de klant en de klant bepaalt wat ze bevatten. Deze pagina koppelt de relevante artikelen aan het gedrag van het product. De juridische verantwoordelijkheid blijft bij de verwerkingsverantwoordelijke.

## Overzicht per artikel

| Artikel | Eis | Mogelijkheid van Rediacc |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), beginselen | Minimale gegevensverwerking, integriteit, vertrouwelijkheid | Forks worden op dezelfde machine gemaakt, zonder netwerkoverdracht. Elke repository is in rust versleuteld met een eigen sleutel. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), gegevenswissing | Persoonsgegevens op verzoek wissen | `rdc repo delete` stopt een app, en de machine ervan verwijdert de schijf na minstens 7 dagen, of meteen wanneer een persoon `--now` toevoegt. Zie Wissen hieronder. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), door ontwerp | Privacy door standaardinstellingen | Versleuteling staat altijd aan. Repository's zijn van elkaar geïsoleerd. De configuratieopslag wordt op de client versleuteld. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), verwerker | Verwerking door derden | Forks en klonen blijven op de machines van de klant. Back-ups gaan naar bestemmingen die de klant kiest; de gehoste opslag van Rediacc draait bij Cloudflare, een Amerikaans bedrijf, en ontvangt ze versleuteld. Voor wat de gehoste opdrachtdienst en de AI-chat lezen, is Rediacc de verwerker. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), register | Register van verwerkingsactiviteiten | Het auditlogboek omvat authenticatie, API-tokens, bewerkingen in de configuratieopslag, licenties en bewerkingen op machines, met JSON-export vanaf de activiteitenpagina van het portaal. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), beveiliging | Passende technische maatregelen | Versleuteling in rust, isolatie per repository, toegang tot machines uitsluitend via SSH, API-tokens met beperkt bereik en optionele tweefactorauthenticatie. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), melding van inbreuken | Melding binnen 72 uur | Incidentklokken tellen 72 uur vanaf kennisneming, en gefaseerde rapporten koppelen hun velden aan art. 33(3). |

## Wissen

Een verzoek gaat meestal over één persoon. Verwijder de records van die persoon in de app zelf. Eerder gemaakte kopieën bevatten ze nog: forks, back-ups en de hieronder genoemde schijven.

`rdc repo delete` stopt een app, en de machine ervan bewaart het versleutelde volume minstens 7 dagen, zodat een vergissing ongedaan kan worden gemaakt. Om een app zonder deze wachttijd te wissen, voert een persoon aan een terminal `rdc repo delete <repo>@<machine> --now` uit. Dezelfde opdracht beëindigt de wachttijd van een app die al is verwijderd. Het volume van een fork wordt meteen verwijderd.

Het volgende blijft na het volume bestaan, tenzij u er iets aan doet:

- **Cloudback-ups** verlopen enige tijd na het verwijderen vanzelf, als een persoon dat verwijderen heeft goedgekeurd. Na een verwijdering zonder die goedkeuring, bijvoorbeeld door een script of een AI, blijven ze bestaan totdat een persoon ze met `rdc backup purge` verwijdert. Een persoon voegt `--now --purge-backups` toe om ze eerder te laten verwijderen: het verwijderen begint wanneer de termijn voor [uitgestelde vernietiging](/nl/docs/backup-restore-retention#delayed-destruction) van het account afloopt, standaard na 7 dagen. Bij een uitstel van 0 begint het meteen.
- **Configuratie-items.** Het configuratie-item van een verwijderde app of fork blijft bestaan, met de schijfsleutel die de bijbehorende back-ups opent, totdat het wordt gewist, bijvoorbeeld met `rdc repo admin archive purge <name>`. Na `--now` toont de opdracht hoe u ook de sleutel wist.
- **Oude schijven na een verplaatsing.** `rdc repo migrate` laat de oude schijf minstens 7 dagen op de oude machine staan, en met `--keep-source` totdat een persoon die verwijdert. `rdc repo deleted list` toont elke schijf die wordt bewaard, met het vroegste tijdstip van verwijdering.
- **Opzij gezette kopieën.** Een kopie die een push of een pull [opzij heeft gezet](/nl/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer), blijft bestaan totdat een persoon die verwijdert.

Kopieën op andere machines, back-ups op andere bestemmingen en exports moet de klant zelf verwijderen.

## Melding van inbreuken

Bij betaalde abonnementen start Incident Response de klokken van 24 uur en 72 uur wanneer een incident wordt gemeld. De maand voor het eindverslag telt vanaf de melding aan de bevoegde instantie. Netwerkstroomgegevens voor gekozen repository's zijn gepland en nog niet beschikbaar voor de accounts die Rediacc host. Ze tonen omvang en bestemming, niet de inhoud. Of een inbreuk gemeld moet worden en wat wordt ingediend, blijft het oordeel van de verwerkingsverantwoordelijke. Zie [Incidentrapporten](/nl/docs/incident-reports).

## Kopieën buiten productie

Een fork van productie bevat productiegegevens. De `up()`-hook van de Rediaccfile kan na een fork opschoonscripts uitvoeren, bijvoorbeeld om persoonsgegevens uit databases en tokens uit sessies te verwijderen, zodat ontwikkelkopieën de structuur bevatten zonder identiteiten. Rediacc voert zulke scripts niet automatisch uit; het zijn de eigen scripts van de klant.

## Verwerkingsverantwoordelijke en verwerker

Voor de gegevens van repository's is de klant verwerkingsverantwoordelijke en verwerker. Voor wat [de gehoste opdrachtdienst](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) en de AI-chat uit repository's lezen, is Rediacc de verwerker. Heeft de organisatie de tekst over Rediacc AI aanvaard, dan beantwoordt Anthropic Ireland, Limited de chat als subverwerker van Rediacc, en geeft Cloudflare, Inc. die door. Rediacc beheert de accountdienst, die accountgegevens verwerkt zoals e-mailadressen van leden, licentiegegevens en auditgebeurtenissen, en configuraties en gehoste back-ups bewaart die zijn versleuteld met sleutels die de klant beheert. De dienst draait bij Cloudflare, een Amerikaans bedrijf, tenzij de klant die op zijn eigen server draait. De keuze van de regio is definitief: zie [Dataregio's](/nl/docs/data-regions).

## Gerelateerd

- [Wat naleving werkelijk vraagt](/nl/docs/legal-overview)
- [Datasoevereiniteit](/nl/docs/legal-data-sovereignty)
- [Configuratieopslag](/nl/docs/config-storage)
