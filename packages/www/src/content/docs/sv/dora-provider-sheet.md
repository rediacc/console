---
title: "Informationsblad om leverantören enligt DORA"
description: "Leverantörsuppgifter som en finansiell entitet för in i sitt informationsregister enligt DORA: juridisk identitet, tjänster, datalagringsplatser, underleverantörer, uppsägnings- och varseltider och tillämplig lag."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: sv
sourceHash: "367e2d8e5ac3e08f"
---

Det här bladet listar det som en finansiell entitet enligt [förordning (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) vanligen för in i sitt informationsregister om en tredjepartsleverantör av IKT-tjänster (genomförandeförordning (EU) 2024/2956, mallarna B_02.02, B_05.01 och B_05.02). Det anger vad Rediacc tillhandahåller i dag. Punkter som är planerade men inte levererade är markerade som planerade. Klassificeringen av tjänsten, bedömningen av hur kritisk den är och själva registret är den finansiella entitetens ansvar. Kopplingen till regelverken finns i [NIS2 och DORA](/sv/docs/legal-nis2-dora).

## Leverantörens identitet

| Fält | Värde |
|---|---|
| Juridiskt namn | {{legalName}} |
| Registreringsland | Estland |
| Register | {{registerName}} |
| Registreringskod | {{registryCode}} |
| EUID | Ska bekräftas mot utdraget ur det estniska företagsregistret; lämnas på begäran |
| Momsregistreringsnummer | {{vatNumber}} |
| Registrerad adress | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estland |
| LEI | Saknas |

## Tjänster och datalagringsplatser

### Tjänster och registertyper

| Tjänst | Vad den är | Tjänstetyp i registret |
|---|---|---|
| Hostad kontotjänst | Kontoportalen och API:et på `<region>.rediacc.cloud`: inloggning, organisationer, abonnemang, utfärdande av licenser, krypterad konfigurationslagring, lagring för säkerhetskopior hos Rediacc, incidentposter, den hostade kommandotjänsten och AI-assistenten. | S19, hostad tjänst |
| Programvara i egen drift | CLI:t `rdc` och Rediacc-agenten på servern, som den finansiella entiteten kör på sina egna maskiner. Repositorydata stannar på de maskinerna. | S13 (programvarulicens) med S03 (projektledning och support för IKT) när support köps |

Vilka rader som gäller beror på vad den finansiella entiteten använder. Registertyperna är ett förslag till koppling. Entiteten gör det slutliga valet enligt sina egna registerregler.

### Alternativet egen drift

Repositoryn, deras Docker-daemoner och deras data körs på maskiner som den finansiella entiteten driver, och `rdc` når dem över SSH. Rediacc behandlar repositorydata i drift endast när entiteten använder [den hostade kommandotjänsten](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) eller AI-assistenten. Säkerhetskopior hos Rediacc, när de används, lagras av Rediacc krypterade med nycklar som kunden har. Det är frivilligt att använda den hostade kontotjänsten för licens-, konfigurations- och säkerhetskopieringsfunktionerna. Se [Arkitektur](/sv/docs/architecture) och [Datasuveränitet](/sv/docs/legal-data-sovereignty).

### Datalagringsplatser

Ett konto finns i en region och stannar där. Regionen väljs vid registreringen och kan inte ändras efteråt.

| Region | Domän | Plats | Placeringsgaranti |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | Europeiska unionen | Lagring av konfiguration, säkerhetskopior hos Rediacc och granskningsfiler under EU:s jurisdiktion, upprätthållet av Cloudflare. Databasens placering är en platsangivelse som vägledning. |
| USA | `us.rediacc.cloud` | Östra Nordamerika | Platsangivelser som vägledning, efter bästa förmåga |
| Asien och Stillahavsområdet | `asia.rediacc.cloud` | Asien och Stillahavsområdet | Platsangivelser som vägledning, efter bästa förmåga |

Platserna är Cloudflares regioner, inte namngivna datacenter. Transaktionsmejl för regionen Asien och Stillahavsområdet skickas från EU-slutpunkten. Mer information finns i [Dataregioner](/sv/docs/data-regions).

## Underleverantörer och varseltider

### Underleverantörer

Listan stämmer med avsnitt 7 i [personuppgiftsbiträdesavtalet](/sv/data-processing-agreement). Alla poster är direkta underleverantörer till Rediacc (nivå 1 i kedjan). Personuppgiftsbiträdesavtalet anger ingen djupare nivå.

| Underleverantör | Land | Nivå | Funktion |
|---|---|---|---|
| Cloudflare, Inc. | USA; globalt nätverk | 1 | Drift av kontoportalen och API:et (Workers), kontodatabasen (D1), lagring för säkerhetskopior hos Rediacc och objektlagring (R2), innehållsleverans, DNS, botskydd för formulär (Turnstile), containrarna för den hostade kommandotjänsten och AI-assistenten, och lagringen av aktivitetsrapporter (Analytics Engine). Bara om kunden har godkänt texten om Rediacc AI: vidarebefordran av chatten till Anthropic (AI Gateway), och loggen över dessa anrop, utan frågor och svar |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Den AWS-region som betjänar kontots region | 1 | Leverans av transaktionsmejl som inloggningslänkar, meddelanden och fakturor |
| Hostinger | Europeiska unionen (virtuella servrar) | 1 | Slutpunkt för telemetri och observerbarhet som tar emot telemetridata och tjänsteloggar |
| Anthropic Ireland, Limited | Irland; behandling i USA, Europa, Asien och Australien, lagring i USA; för säkerhetskontroller, support och säkerhetsincidenter även i andra länder där Anthropic eller dess koncern har verksamhet | 1 | Bara om kunden har godkänt texten om Rediacc AI: besvarande av chatten med en AI-modell |

En modelleverantör som en kund ansluter till AI-assistenten eller till sin egen AI-agent är inte en underleverantör, eftersom kunden väljer den och har avtalet med den. Leverantörerna av Rediacc AI är underleverantörer, eftersom Rediacc väljer dem och har avtalet med dem.

### Varseltider

| Händelse | Tid |
|---|---|
| Ny eller ersatt underleverantör | Minst 30 dagar före ändringen, genom att personuppgiftsbiträdesavtalet uppdateras och kontots e-postadress meddelas. En rimlig invändning inom den tiden kan leda till att de berörda tjänsterna sägs upp med återbetalning av förskottsbetalda avgifter. För Rediacc AI ger en ägare eller administratör tillstånd för de två företag som anges i dess text genom att godkänna den, och de kan arbeta från den stunden. |
| Väsentlig ändring av Användarvillkoren | Minst 30 dagar innan den börjar gälla |
| Prisändring | Minst 30 dagar (månadsvis) eller 60 dagar (årsvis) före den faktureringsperiod då den gäller |
| Rättelse av ett väsentligt avtalsbrott före uppsägning | 30 dagar efter ett meddelande i textform |
| Export av kontodata efter uppsägning | Inom 30 dagar, därefter radering från aktiva system |
| Säkerhetsincident hos Rediacc | Tidig varning inom 24 timmar och anmälan inom 72 timmar från att Rediacc fick kännedom. Slutrapport inom en månad efter anmälan, eller för en aktivt utnyttjad sårbarhet inom 14 dagar efter att en korrigerande eller riskreducerande åtgärd finns tillgänglig. Se [Hantering av säkerhetsincidenter](/sv/docs/security-incident-response). |

Rediacc försöker efter bästa förmåga skicka ett första meddelande till organisationer med ett undertecknat DORA-tilläggsavtal inom 4 timmar från det att Rediacc har fått kännedom om incidenten. Det förblir ett försök efter bästa förmåga, inte en garanti, tills det finns en namngiven ersättare och en andra väg för larm. Den tidiga varningen inom 24 timmar gäller för alla organisationer.

## Tillämplig lag

För Användarvillkoren gäller lagen i Republiken Estland. Med förbehåll för villkorens bestämmelser om tvister har Harju länsdomstol (Harju Maakohus) i Tallinn exklusiv behörighet. Avsnittet om skiljeförfarande gäller bara kunder vars huvudsakliga verksamhetsställe finns i USA.

## Incidentmeddelanden och kontakt

### Kontakt vid incidenter

| Ärende | Kontakt |
|---|---|
| Säkerhetsincidenter och sårbarhetsrapporter | [security@rediacc.com](mailto:security@rediacc.com) |
| Frågor om avtal, dataskydd och underleverantörer | [contact@rediacc.com](mailto:contact@rediacc.com) |

Incidentmeddelanden från Rediacc når ägare och administratörer i en berörd organisation i portalen och via e-post, och dess säkerhetskontakt via e-post. Med ett undertecknat DORA-tilläggsavtal får även organisationens DORA-kontaktadress, om en sådan har angetts, e-postmeddelandet. Varje meddelande anger Rediacc med juridiskt namn och registreringsnummer, för den finansiella entitetens egen rapport.

### Det som den finansiella entiteten ansvarar för

- Informationsregistret och bedömningen av hur kritiska tjänsterna är.
- Klassificeringen av incidenter och valet av vad som ska lämnas in till den behöriga myndigheten.
- Avtalsvillkor utöver det här bladet, testprogrammet och uppgifter om ledningsorganet.
