---
title: "Hvad compliance reelt kræver"
description: "Hvordan Rediaccs selvhostede arkitektur passer til de store regelsæt for compliance, og hvor ansvaret bliver hos kunden."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: da
sourceHash: "3ac5b816ec5cb564"
---

Rediacc kører på kundens egne maskiner. Repository-data bliver på disse maskiner under forks og udrulning, og kunden er både dataansvarlig og databehandler for dem. Rediacc er databehandler for det, som [den hostede kommandotjeneste](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) og AI-chatten læser, når kunden bruger dem. Hostede sikkerhedskopier gemmes krypteret, og kunden har nøglerne. Siderne i dette afsnit kobler Rediaccs tekniske funktioner til konkrete regelsæt med links til den officielle tekst.

Siderne beskriver, hvordan arkitekturen understøtter et krav. Ingen af dem er juridisk rådgivning eller en certificering. Politikker, procedurer, uddannelse og revisioner fra tredjepart er fortsat kundens arbejde.

## Regelsæt

| Regelsæt | Område | Side |
|-----------|-------|------|
| GDPR | Databeskyttelse i EU | [GDPR](/da/docs/legal-gdpr) |
| SOC 2 | Kriterier for tillidstjenester | [SOC 2](/da/docs/legal-soc2) |
| HIPAA | Helbredsoplysninger i USA | [HIPAA](/da/docs/legal-hipaa) |
| CCPA | Rettigheder til privatliv i Californien | [CCPA](/da/docs/legal-ccpa) |
| ISO 27001 | Kontroller for informationssikkerhed | [ISO 27001](/da/docs/legal-iso27001) |
| PCI DSS | Data om betalingskort | [PCI DSS](/da/docs/legal-pci-dss) |
| NIS2 og DORA | Cybersikkerhed og finansiel modstandsdygtighed i EU | [NIS2 og DORA](/da/docs/legal-nis2-dora) |
| Love om dataplacering | PIPL, LGPD, KVKK, PIPA og andre | [Datasuverænitet](/da/docs/legal-data-sovereignty) |

## Fælles grundlag

Siden for hvert regelsæt bygger på de samme funktioner.

- **Kryptering i hvile.** Hvert repository krypteres i hvile med sin egen nøgle. Adgangsoplysningerne til repositories opbevares i kundens konfiguration.
- **Isolation.** Hvert repository kører i sin egen Docker-daemon med sit eget netværk, så containere i forskellige repositories kommunikerer ikke.
- **Lokale forks.** `rdc repo fork` laver en kopi på den samme maskine på få sekunder uden overførsel over netværket.
- **Krypteret sikkerhedskopiering.** `rdc repo push` og `rdc repo pull` flytter krypterede volumener over SSH. Se [Destinationer for sikkerhedskopier](/da/docs/backup-destinations).
- **Revisionslog.** Godkendelse ved login, API-tokens, handlinger i konfigurationslageret, licensering og maskinhandlinger fra CLI'en registreres. Administratorer i organisationen læser dem på portalens aktivitetsside; en eksport leveres efter anmodning til supporten.
- **Valgfrit konfigurationslager.** Konfigurationer krypteres på klienten før upload, og serveren har kun krypteret tekst. Se [Konfigurationslager](/da/docs/config-storage).
- **Beviser ved hændelser.** Betalte planer tilføjer frister for hændelser. Poster om netværksflows pr. repository er planlagt og ikke tilgængelige endnu på de konti, som Rediacc hoster. Se [Hændelseshåndtering](/da/docs/incident-response).

## Hvad der ikke er dækket

Kontotjenesten (portal, licensering, revisionslog, konfigurationslager) drives af Rediacc hos Cloudflare, en amerikansk virksomhed, og behandler kontodata som medlemmers e-mailadresser og revisionshændelser. Den valgte region afgør, hvor disse data ligger: se [Dataregioner](/da/docs/data-regions).

## Accept af vilkår

Siden Servicevilkår på **/account/terms** registrerer, at et medlem har accepteret de gældende Servicevilkår. Den vises, når en ny version træder i kraft. En konto, der allerede har accepteret, ser den accepterede version med knappen **Fortsæt**.

- **Accepter og fortsæt** gemmer accepten af den gældende version og går tilbage til den side, du bad om.
- **Gennemgå** åbner de offentliggjorte Servicevilkår og Privatlivspolitikken, fra meddelelsen om opdateringen og fra kortet Juridisk i kontoindstillingerne. Kortet viser også alle offentliggjorte versioner og datoen for medlemmets accept.

## Relateret

- [Arkitektur](/da/docs/architecture)
- [Repositories](/da/docs/repositories)
- [Kontosikkerhed](/da/docs/account-security)
