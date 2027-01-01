---
title: "Migrera ett repository"
description: "Flytta ett repository till en annan maskin med ett kort driftstopp och städa bort rester efter misslyckade åtgärder."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: sv
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Migrera ett repository

`rdc repo migrate` flyttar ett repository från en maskin till en annan. Den första kopian görs medan appen körs. Sedan stoppas appen, ändringarna sedan dess följer efter och appen startar på den nya maskinen. Driftstoppet omfattar nedstängningen av appen, den sista kopian och starten på den nya maskinen, vanligtvis några sekunder till några minuter.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Så går en migrering till

1. **Förkopiering.** Data överförs medan repositoryt fortsätter att köras på källan.
2. **Omkoppling.** Repositoryt stoppas på källan, en sista omgång synkroniserar de återstående ändringarna och repositoryt startas på målet.
3. **Växling.** Trafiken pekas om till den nya maskinen och DNS uppdateras, om du inte anger `--skip-dns`.

En app flyttas tillsammans med sina forkar. Först kopieras alla, medan de körs. Sedan stoppas, flyttas och startas var och en för sig, appen först. Om disken är krypterad och konfigurationen saknar lösenordet till den, efterfrågas lösenordet innan något kopieras.

Båda maskinerna behöver en version av Rediacc som känner till den här flytten. Har någon av dem en äldre version kopieras ingenting, och kommandot namnger maskinen som ska uppdateras: `rdc machine setup <machine>`.

## Den gamla disken

Den gamla maskinen behåller varje apps disk i minst 7 dagar efter att appen har startat på den nya maskinen. Disken ligger kvar längre när den gamla maskinen är avstängd under tiden, eftersom bara de timmar då den är igång räknas. Ingenting startar från den. `rdc repo deleted list` visar den med tidpunkten då den tidigast tas bort. Med `--keep-source` finns den kvar tills en person tar bort den, vid en terminal: `rdc repo delete my-app@server-1 --now`.

Vill du flytta tillbaka appen med allt som har skrivits sedan dess, använder du samma kommando i motsatt riktning. Det går att göra direkt. Så länge den gamla disken finns kvar överförs bara skillnaderna:

```bash
rdc repo migrate my-app --to server-1
```

Den gamla disken läses bara för detta. Tidpunkten då den tas bort ändras inte, så den gamla maskinen har då två diskar för appen: den som används och den äldre. `rdc repo deleted list` namnger båda. En person vid en terminal tar bort den äldre med `rdc repo delete my-app@server-1 --old-disk`. Fram till dess går appen varken att ta bort eller att flytta iväg igen.

Vill du använda den gamla disken som den är, utan det som har skrivits sedan dess, tar du först bort appen på den nya maskinen, så att två exemplar av den aldrig tar emot nya data, och hämtar sedan tillbaka den gamla disken:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

En app som har forkar anges med sin tagg i borttagningskommandot, här `my-app:latest@server-2`.

## När en flytt avbryts

Kommandot säger var appen och varje fork finns: på den gamla maskinen, på den nya, eller stoppad däremellan med alla data kompletta. Bredvid var och en står kommandot som du fortsätter med. I de flesta fall är det samma `rdc repo migrate` igen, som frågar båda maskinerna och fortsätter där flytten stannade. `rdc repo status my-app` namnger även en flytt som fortfarande är öppen, med båda vägarna vidare: kommandot som slutför den och det som ger upp den.

Vill du ge upp en flytt medan appen fortfarande finns på den gamla maskinen, anger du samma mål med `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Appen stannar där den är, och kopian som väntar på målet tas bort. Kommandot säger också vilka av appen och dess forkar som körs. När en flytt avbryts förblir det som var stoppat före flytten stoppat. Strax efter ett avbrott kan maskinen fortfarande hålla på att starta appen igen: då ber kommandot dig att köra det på nytt om några minuter. Har flytten kommit längre nekas du att ge upp den, och meddelandet anger kommandot som slutför flytten. `--abandon` fungerar också för en app som under tiden har tagits bort på sin gamla maskin. Bara en människa kan ge upp en sådan flytt, och bara så länge den gamla maskinen bevisar att den fortfarande har hela disken.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Alternativ

| Alternativ | Beskrivning |
|---|---|
| `--to <place>` | Maskin eller kluster som är mål |
| `--provision <provider>` | Provisionera först målet hos en molnleverantör, till exempel `hetzner` eller `linode` |
| `--checkpoint` | Accepteras inte i den här versionen. Appen startar från sin disk |
| `--bwlimit <limit>` | Tak för överföringshastigheten, till exempel `12.5M`, `12Mi` eller `100Mbps` |
| `--skip-dns` | Lämna DNS-posterna oförändrade |
| `--keep-source` | Behåll den gamla disken tills en person tar bort den. Utan det här alternativet försvinner den efter minst 7 dagar |
| `--abandon` | Ge upp en avbruten flytt, medan appen fortfarande finns på den gamla maskinen |
| `--delta-base <guid>`, `--strategy <strategy>` | Avancerad styrning av deltat vid omkopplingen. Se [deltaöverföring](/sv/docs/repo-branching-delta) |

## Push eller migrering

| | `repo push` | `repo migrate` |
|---|---|---|
| Åtgärd | Kopiering | Flytt |
| Källan efteråt | Oförändrad | Stoppad, dess disk sparas i minst 7 dagar, eller med `--keep-source` tills en person tar bort den |
| Driftstopp | Inget | Kort omkoppling |
| DNS-uppdatering | Nej | Ja, om du inte anger `--skip-dns` |
| Vanlig användning | Säkerhetskopia, klon för testmiljö | Byte av maskin |

## Städa bort rester

När repositoryn har tagits bort eller åtgärder har misslyckats kan övergivna monteringskataloger och låsfiler finnas kvar. Förhandsgranska och ta sedan bort dem:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Bara resurser utan motsvarande repositoryavbildning tas bort, och monteringskataloger som inte är tomma tas aldrig bort. Se [Rensning](/sv/docs/pruning) för alla alternativ.

## Relaterat

- [Repositoryn](/sv/docs/repositories)
- [Handledning om livemigrering](/sv/docs/tutorial-live-migration)
- [Migreringsguide](/sv/docs/migration)
