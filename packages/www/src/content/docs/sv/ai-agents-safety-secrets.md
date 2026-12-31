---
title: Hemligheter, maskering och forkar för AI-agenter
description: Så hindrar förvillkoret --current, maskeringsmarkörer och hemligheter per repository en AI-agent från att läsa eller byta ut inloggningsuppgifter, och det här ärver en fork ändå.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: sv
sourceHash: "3b6944cdcea76b02"
---

Känsliga ändringar följer regeln från `passwd(1)`: för att ändra en hemlighet måste du visa att du känner till det nuvarande värdet. Människor och agenter går genom samma spärr, utan någon genväg via tangentbordet. Hemligheter maskeras också vid läsning, så att en agent kan följa ett värde utan att se det.

## Förvillkoret `--current`

1. Anroparen lämnar över det nuvarande värdet i klartext med `--current -`, via stdin.
2. CLI:t hashar det och jämför hashen med digesten för det lagrade värdet.
3. Om de stämmer överens skrivs ändringen. Om de inte stämmer överens nekas den och loggas.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` läser ett värde från stdin, vilket håller det borta från skalhistoriken och processlistan. Ett anrop läser ett enda värde. Därför tas det gamla värdet bort först, och `--current null` anger sedan att det inte finns något värde. För en hemlighet per repository är de två kommandona `rdc repo secret unset <repo> --key <KEY> --current -` och `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

En agent som aldrig har haft det gamla värdet kan inte klara spärren. Spärren stoppar tyst rotation, stoppar försök att lirka fram klartext (svaret med digesten innehåller ingen) och fångar att någon sätter ett testvärde från ett produktionsskal.

För att rotera utan det gamla värdet kör en människa vid en interaktiv terminal `rdc config field rotate --pointer <pointer> --new -`, eller lägger till `--rotate-secret` i `rdc repo secret set`. Agenter och skript utan terminal behöver fortfarande `--current`.

För att lista de fält som en anropare måste behandla som känsliga kör du `rdc config field list --sensitive --output json`. Kommandot returnerar varje pekarmall och dess typ (`secret`, `credential`, `pii` eller `identifier`).

### Tips om nästa steg

Ett misslyckat förvillkor returnerar ett `errors[].next`-objekt i JSON-höljet. En agent vidarebefordrar `next.options[].run` ordagrant till människan i stället för att hitta på ett kommando. Alternativet för rotation är till för människan att köra, och agenten nekas att köra det. Fältens uppbyggnad beskrivs i [JSON-utdata](/sv/docs/ai-agents-json-output#structured-next-action-hints).

## Maskering

Läsningar som `config show`, `config field get` och `config edit --dump --redacted` returnerar markörer i stället för hemliga fält:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Ändelsen med 8 tecken är en kort digest. Den skiljer två värden åt, och värdet går inte att räkna fram ur den. `--reveal` fungerar bara för en människa vid en interaktiv terminal. Agenter nekas, och varje beviljande och nekande loggas.

[AI i webbportalen](/sv/docs/ai-console) maskerar också hemligheter i verktygsutdata innan modellen läser den. Maskeringen känner till de exakta värdena för de hemligheter som konversationen har öppnat (konfigurationsfält av typen `secret` eller `credential` och registrerade hemligheter för repositoryn), utvidgade till deras vanliga skrivsätt. Den maskerar även värden som matchar kända mönster för hemligheter, till exempel nyckel-värde-par, flaggor på kommandoraden och inloggningsuppgifter i URL:er. Modellen läser en platshållare i stället för varje värde.

En andra kontroll söker igenom hela den utgående prompten efter kända värden. Ett värde som har tagit sig förbi den första maskeringen ersätts där, och händelsen räknas som `secret_redacted_late`.

Personen som läser chatten ser fortfarande riktiga utdata. Varje maskerat värde visas som en bricka med texten ”Dolt för AI: ” följt av hemlighetens etikett. Klickar du på brickan visas värdet på samma plats. Värdet kommer från den kopia av utdata som sidan redan har, och ingen förfrågan görs för att hämta det.

Chatten anger själv gränsen: kända hemligheter döljs för AI, men det är inget löfte om att alla hemligheter döljs. En hemlighet som maskeringen varken har ett värde eller ett mönster för når modellen som klartext, så håll inloggningsuppgifter borta från filer och kommandoutdata där det går ([hemligheter per repository](/sv/docs/repositories-secrets)). Hemligheter med färre än sex tecken maskeras inte alltid.

## Det här isolerar Rediacc inte

En fork börjar som en exakt kopia av originalet. Kod, data och `.env`-filer är identiska i forken. En långlivad inloggningsuppgift till en tjänst från tredje part (en betalningsnyckel eller en åtkomstnyckel till molnet) i repositoryt kan därför läsas av en agent som arbetar i forken, och tredjepartstjänsten kan inte skilja forken från produktion.

| Gräns | Ansvarig |
|---|---|
| Data i repositoryt, åtkomstomfång, spärrar för agenter, granskningslogg, injektion av hemligheter vid driftsättning | Rediacc |
| Applikationskod som använder hemligheter, samt inloggningsuppgifter som har byggts in i en avbildning | Utvecklaren av repositoryt |

Det inbyggda skyddet är [hemligheter per repository](/sv/docs/repositories-secrets). De ligger skilt från repositoryts disk och kopieras inte till en fork, så en fork startar med en tom lista över hemligheter. Samma `--current`-spärr skyddar dem. En compose-fil i ett repository kan inte referera till hemligheterna i ett annat repository.

Två arbetssätt täpper till de återstående luckorna:

1. Håll inloggningsuppgifter för produktion borta från repositoryts egna filer. En `.env` som har lagts in i avbildningen, eller en uppgift som skrivs till en volym under `up()`, kopieras till varje fork. Flytta dem som redan finns till hemligheter per repository.
2. Begränsa forkens utgående nätverk där applikationen tillåter det. En ny fork får policyn `registry`: själva forken når ingenting utanför, och bara dess Docker-daemon hämtar avbildningar. Själva forken kan fortfarande slå upp namn via namnservrarna på sin maskin, och `none` sätter stopp även för det. `rdc repo policy set <fork> --egress` skärper den till `none` eller vidgar den till en lista med värdar ([Utgående trafik från forkar](/sv/docs/repositories-limits#fork-egress)).

## Relaterat

- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
- [Granskningslogg](/sv/docs/ai-agents-safety-audit)
- [Krypterat konfigurationslager](/sv/docs/config-storage)
