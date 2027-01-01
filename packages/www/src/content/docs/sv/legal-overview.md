---
title: "Vad regelefterlevnad faktiskt kräver"
description: "Hur Rediaccs självhostade arkitektur svarar mot viktiga regelverk för efterlevnad, och var ansvaret stannar hos kunden."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: sv
sourceHash: "3ac5b816ec5cb564"
---

Rediacc körs på kundens egna maskiner. Repositoryts data stannar på de maskinerna vid forkning och driftsättning, och kunden är både personuppgiftsansvarig och personuppgiftsbiträde för dem. Rediacc är personuppgiftsbiträde för det som [den hostade kommandotjänsten](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) och AI-chatten läser, när kunden använder dem. Säkerhetskopior hos Rediacc lagras krypterade, och kunden har nycklarna. Sidorna i det här avsnittet kopplar Rediaccs tekniska funktioner till enskilda regelverk, med länkar till den officiella texten.

Sidorna beskriver hur arkitekturen stöder ett krav. Ingen av dem är juridisk rådgivning eller en certifiering. Policyer, rutiner, utbildning och revisioner av tredje part är fortfarande kundens arbete.

## Regelverk

| Regelverk | Omfattning | Sida |
|-----------|-------|------|
| GDPR | Dataskydd i EU | [GDPR](/sv/docs/legal-gdpr) |
| SOC 2 | Kriterier för förtroendetjänster | [SOC 2](/sv/docs/legal-soc2) |
| HIPAA | Hälsouppgifter i USA | [HIPAA](/sv/docs/legal-hipaa) |
| CCPA | Integritetsrättigheter i Kalifornien | [CCPA](/sv/docs/legal-ccpa) |
| ISO 27001 | Kontroller för informationssäkerhet | [ISO 27001](/sv/docs/legal-iso27001) |
| PCI DSS | Data om betalkort | [PCI DSS](/sv/docs/legal-pci-dss) |
| NIS2 och DORA | EU:s cybersäkerhet och finansiell motståndskraft | [NIS2 och DORA](/sv/docs/legal-nis2-dora) |
| Lagar om var data får finnas | PIPL, LGPD, KVKK, PIPA med flera | [Datasuveränitet](/sv/docs/legal-data-sovereignty) |

## Gemensam grund

Varje sida om ett regelverk bygger på samma funktioner.

- **Kryptering i vila.** Varje repository är krypterat i vila med en egen nyckel. Repositoryns inloggningsuppgifter förvaras i kundens konfiguration.
- **Isolering.** Varje repository körs i en egen Docker-daemon med ett eget nätverk, så containrar i olika repositoryn kommunicerar inte.
- **Lokala forkar.** `rdc repo fork` gör en kopia på samma maskin på några sekunder, utan någon överföring över nätverket.
- **Krypterad säkerhetskopiering.** `rdc repo push` och `rdc repo pull` flyttar krypterade volymer över SSH. Se [Mål för säkerhetskopior](/sv/docs/backup-destinations).
- **Granskningslogg.** Autentisering, API-tokens, åtgärder i konfigurationslagret, licensiering och maskinåtgärder från CLI:t registreras. Organisationens administratörer läser dem på portalens sida Aktivitet. En export lämnas ut på begäran via supporten.
- **Valfritt konfigurationslager.** Konfigurationer krypteras hos klienten före uppladdning, och servern har bara chiffertext. Se [Konfigurationslagring](/sv/docs/config-storage).
- **Bevis vid incidenter.** Betalda planer ger dessutom klockor för incidenter. Poster över nätverksflöden per repository är planerade och ännu inte tillgängliga på konton som Rediacc driver. Se [Incidenthantering](/sv/docs/incident-response).

## Vad som inte omfattas

Kontotjänsten (portal, licensiering, granskningslogg, konfigurationslager) drivs av Rediacc hos Cloudflare, ett amerikanskt företag, och behandlar kontouppgifter som medlemmarnas e-postadresser och granskningshändelser. Den valda regionen avgör var de uppgifterna finns: se [Dataregioner](/sv/docs/data-regions).

## Godkännande av villkoren

Sidan Användarvillkor på **/account/terms** registrerar att en medlem har godkänt de aktuella användarvillkoren. Den visas när en ny version börjar gälla. Ett konto som redan har godkänt ser den godkända versionen med knappen **Fortsätt**.

- **Godkänn och fortsätt** sparar godkännandet av den aktuella versionen och går tillbaka till den begärda sidan.
- **Granska** öppnar de publicerade användarvillkoren och integritetspolicyn, från meddelandet om uppdateringen och från kortet Juridiskt i kontoinställningarna. Kortet listar också alla publicerade versioner och datumet för medlemmens godkännande.

## Relaterat

- [Arkitektur](/sv/docs/architecture)
- [Repositoryn](/sv/docs/repositories)
- [Kontosäkerhet](/sv/docs/account-security)
