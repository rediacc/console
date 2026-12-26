---
title: "Forensik: bevis inifrån ett komprometterat repository"
description: "Registrera nätverksflöden och öppningar av känsliga filer per repository på en vald insamlingsnivå, sparade som signerade och kedjade bevis som överlever ett intrång."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: sv
sourceHash: "a4fb641949a85020"
---

# Forensik

Forensiken svarar på två frågor när programvara i ett repository har komprometterats: när togs data, och vilka data. Rediacc kan inte täppa till ett hål i programvara från tredje part, så den registrerar bevis som överlever intrånget. En insamlare på maskinen skriver posterna utanför repositoryt, och de skickas till lagring som kundens administratörer inte kan ändra. På konton som Rediacc driver är denna lagring planerad och ännu inte tillgänglig, så inga poster sparas där.

Posterna styrker volym, destination och tidpunkt, inte innehåll. [Incidenthantering](/sv/docs/incident-response) läser dem, och [incidentrapporterna](/sv/docs/incident-reports) gör dem till signerade dokument för en tillsynsmyndighet.

## Vad som registreras

Insamlingen sker per repository.

| Post | Innehåll |
|---|---|
| Nätverksflöde | Tid, process, destinationens adress och port, protokoll, byte ut och in, DNS-namn, ASN och land när det är känt |
| Filöppning | Tid, process och sökväg, för en sökväg på listan över känsliga filer |
| Livstecken | En signerad markör i varje sändning, så att en stoppad insamlare syns som en lucka och inte som tystnad |

Standardlistan över känsliga filer omfattar `.env`-filer, nycklar, certifikat, lösenordsdatabaser och databasdumpar. Ett repository kan utöka eller ersätta listan. Datainnehåll och filinnehåll registreras aldrig.

## Ange insamlingsnivån

Varje repository har en nivå. En högre nivå registrerar allt som en lägre gör.

| Nivå | Registrerat |
|---|---|
| `basic` | En sammanfattning var 5:e minut per destination, port och protokoll |
| `standard` | En flödespost varje minut, med process och DNS-namn |
| `full` | Standard, plus filöppningar på känsliga sökvägar |

```bash
rdc forensics level mail standard
```

Nivån är begränsad till det som planen omfattar, och en plan utan forensikkvot registrerar ingenting. Forensiken finns bara i betalda planer, och en uppgradering börjar utan historik. En plans forensikkvot är en fjärdedel av dess kvot för lagring av säkerhetskopior ([Priser](/sv/pricing)).

Ett repository vars utgående trafik stiger långt över sin egen normalnivå går automatiskt över till `full` i 24 timmar ([Forensik: upptäckt](/sv/docs/forensics-detection)).

## Kvot och lagringstid

När kvoten är full tas de äldsta posterna bort först. De nyaste 7 dagarna är låsta och tas aldrig bort. Om enbart de låsta posterna överskrider kvoten nekas nya sändningar, och nivån sänks till `basic` när det beräknade inflödet inte skulle få plats. Ägare och administratörer aviseras vid 80 procent av kvoten, vid sänkningen till `basic` och vid ett nekande.

Poster inom en deklarerad incident sparas tills 30 dagar har gått efter att incidenten avslutades ([Incidenthantering](/sv/docs/incident-response)).

## Integritet

Posterna skickas i sändningar var 30:e sekund. Varje sändning signeras av maskinen och kedjas till den föregående, så en borttagen eller ändrad sändning bryter kedjan. Maskinen kan lägga till poster men inte skriva över eller ta bort dem. Vid ett avbrott i anslutningen väntar sändningarna lokalt. Dagliga granskningsfiler kedjas på samma sätt.

`rdc forensics verify` och knappen **Verifiera bevis** på utredningssidan räknar om kedjorna och listar alla luckor och ändringar.

## Vad Rediacc kan läsa

Kontoservern läser destinationer, portar, processnamn, DNS-namn, antal byte och sökvägar till känsliga filer, eftersom tidslinjen och upptäckten behöver dem. Inkommande klientadresser sparas förkortade och tas bort helt efter 30 dagar, och kedjan verifieras ändå. Utgående destinationer sparas hela, eftersom de är bevisen.

Kunder läser posterna genom en utredning, som kräver en betald plan, rollen ägare eller administratör och att du nyligen har loggat in på nytt. Varje visning granskningsloggas. Rediaccs support ser forensikdata bara med en tidsbegränsad behörighet som kunden utfärdar. Villkoren för behandlingen finns i [personuppgiftsbiträdesavtalet](/sv/data-processing-agreement).

## Relaterat

- [Forensik: upptäckt](/sv/docs/forensics-detection)
- [Incidenthantering](/sv/docs/incident-response)
- [Incidentrapporter](/sv/docs/incident-reports)
