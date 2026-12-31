---
title: "Rensning"
description: "Ta bort övergivna artefakter i datalagret, okända repositoryavbildningar och rester i den lokala konfigurationen för att frigöra diskutrymme och hålla tillståndet enhetligt."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: sv
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Rensning

Rensningen tar bort tillstånd som inte längre motsvarar en levande resurs. Två kommandon täcker två områden, och de kan köras oberoende av varandra. Båda genomför ändringarna som standard, så kör `--dry-run` först. En torrkörning skriver ingenting, varken på maskinen eller i konfigurationen.

| Kommando | Rensar |
|---|---|
| `rdc machine prune <machine>` | Artefakter i datalagret på maskinen, och om du vill även övergivna eller okända repositoryavbildningar |
| `rdc config prune` | Rester i den lokala konfigurationen: certifikatcache, utgångna arkiv, hängande referenser |

Ögonblicksbilder i lagret för datablock rensas inte här. Servern gallrar dem enligt en [gallringspolicy](/sv/docs/backup-restore-retention). Vill du återvinna utrymme inne i repositoryn som körs använder du [`rdc repo trim`](/sv/docs/repositories-storage#reclaim-space-with-trim).

## Rensning av maskinen

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Grundkörningen städar det som borttagna repositoryn lämnar efter sig: tomma monteringskataloger, inaktuella låsfiler, ögonblicksbilder från avbrutna säkerhetskopieringar, övergivna VS Code-sandlådor, övergivna brandväggskedjor och övergivna poster i SSH-filen `authorized_keys` för repositoryn som inte längre är aktiva. När vissa kategorier rensas blir andra synliga, så en andra körning tar hand om resten. Ett rent datalager avslutar torrkörningen med `No orphaned resources found. Datastore is clean.`

### Ta bort repositoryavbildningar

Två valfria flaggor tar även bort repositoryavbildningar. Båda kontrollerar först: ett repository som är monterat eller körs på maskinen rapporteras och hoppas över, och `--force-delete-mounted` åsidosätter det.

- `--orphaned-repos` är grov. Den tar bort alla avbildningar som ingen konfigurationsfil i `~/.config/rediacc/` namnger, inklusive forkar som skapats av andra verktyg.
- `--prune-unknown` är precis och det rätta valet för rutinstädning. Den tar bara bort avbildningar som inte finns i någon av de konfigurationsfilerna och som inte har någon forkmarkering i maskinens tillståndsspegel.

En avbildning som en konfiguration nämner raderas aldrig, och det gör inte heller den avbildning som en konfigurerad fork härstammar från. Vill du ta bort avbildningen av ett sådant original tar du först bort dess forkar: körningen namnger dem. Avbildningen av ett raderat repository tas bara bort på den maskin där det raderades. På en annan maskin ligger den kvar, vad `--force` eller `--grace-days` än säger, och körningen anger kommandot som raderar den där: `rdc repo admin orphan delete <guid>@<machine>`. Detsamma gäller när den arkiverade posten inte anger var repositoryt raderades. `--force` avslutar bara respittiden för arkiverade avbildningar. Flaggan hoppar inte över någon fråga. För en konfiguration som lagras på kontoservern läses både serverns kopia och den lokala filen, så en lokal ändring som ännu inte har laddats upp räknas också. En konfiguration som inte kan läsas gör att körningen nekas, även med `--force`, och kommandot avslutas med en felkod skild från noll.

Precis före varje borttagning läses maskinen och alla konfigurationer igen. En avbildning som under tiden har monterats, återställts eller registrerats hoppas över, och körningen säger varför. Om en konfiguration inte längre kan läsas mitt i körningen stoppar den, rapporterar vad den har tagit bort och vad den har lämnat kvar, även i JSON, och avslutas med kod 1.

I webbkonsolen, och via `rdc serve`, läser en körning bara en konfiguration. Den listar de avbildningar som den konfigurationen själv har arkiverat och tar inte bort någon. Kör kommandot med `rdc` på en dator för att ta bort dem.

### Ta bort okända avbildningar med `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repositoryn som skapades innan tillståndsspegeln fanns och som inte har monterats om sedan dess visas som `unknown` i `rdc repo list -m`, oavsett vad de är. Granska torrkörningen innan du tar bort något.

När en fork startas med `rdc repo up` registreras att den är en fork, och `--prune-unknown` tar aldrig bort en registrerad fork. Bara ett repository som en konfiguration namnger kan startas på det här sättet. Ett ursprungligt repository skyddas endast av en konfiguration som den här datorn kan läsa. När en avbildning i listan tillhör en konfiguration på en annan dator, kör då inte kommandot här utan `--dry-run`: körningen kan ta bort den avbildningen.

Körningen listar GUID, storlek och ålder för varje avbildning samt de konfigurationer den läste. Konfigurationer på andra datorer finns inte bland dem, så en avbildning som någon av dem använder kan stå på listan.

### Ta bort det som push har sparat

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

En push till en annan maskin sparar en kopia av avbildningen på båda maskinerna, så att nästa push bara skickar skillnaden. `--push-bases` listar de här kopiorna och tar inte bort något annat. Bara en kopia som säkert är en sådan tas bort: maskinen eller en konfiguration har en uppgift om den pushen. En kopia som någon har öppnat som app ligger kvar, liksom allt som körningen inte är säker på. Den listar först utrymmet och frågar. Nästa push av de här apparna skickar hela avbildningen en gång. En AI och en körning i webbkonsolen får bara listan. Ett raderat repository tar med sig sina kopior på båda maskinerna och säger vilka en maskin har behållit. Dem tar `--push-bases` bort senare.

## Rensning av konfigurationen

`rdc config prune` arbetar bara med den lokala konfigurationsfilen, utan SSH. Den städar tre grupper:

1. **Poster i certifikatcachen** vars repository, maskin eller GUID inte längre finns i konfigurationen.
2. **Utgångna arkiverade repositoryn**, borttagna för mer än 90 dagar sedan, när en annan post i konfigurationen har samma disknyckel. En post som innehåller den enda kopian av en disknyckel blir kvar, hur gammal den än är, och kommandot namnger den. Yngre poster rapporteras med antalet dagar som återstår.
3. **Hängande referenser**: en maskin som är knuten till en strategi som inte längre finns, och strategifilter som nämner ett repository som inte längre finns. Ett repository i `--include`-listan i en säkerhetskopieringsstrategi tas bara bort ur listan när det har raderats, eller efter en fråga, eftersom en app som har bytt namn annars skulle förlora sin säkerhetskopiering. När det nya namnet är säkert följer listan med. Det sista namnet i en lista finns alltid kvar, eftersom en tom lista betyder alla original.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Flagga | Effekt |
|------|--------|
| `--purge-archived` | Tar bort alla arkiverade repositoryn med deras disknycklar, oavsett ålder. Säkerhetskopior av de repositoryna kan sedan inte längre öppnas. Kommandot listar vart och ett, markerar de enda kopiorna av en nyckel och ber en person att skriva antalet poster. Agenter nekas |
| `--orphan-repos` | Flyttar repositoryposter som inte är placerade på någon maskin till arkivet. Var och en behåller sin disknyckel och repositoryts hemligheter. En AI gör detta endast med en persons godkännande. Kör `rdc config reconcile` först |
| `--gone-machine-repos` | Arkiverar poster som är placerade på en maskin som inte längre finns i konfigurationen. Väljer bara den här gruppen |

Aktiva resurser, inloggningsuppgifter, kontoblocket och kända värdar rörs aldrig.

## Säkerhet

- **Flera konfigurationer.** Båda flaggorna läser alla konfigurationsfiler på datorn, så ett repository i `production.json` överlever en rensning mot `staging.json`. En inaktuell konfiguration förlorar det skyddet.
- **Arkiverade poster.** Ett repository som tagits bort med `--archive-config` kan återställas med `rdc repo admin archive restore <guid>`. Efter 90 dagar tar båda rensningskommandona bort posten, om den inte innehåller den enda kopian av sin disknyckel. En sådan post försvinner först när en person tar bort den permanent med `rdc repo admin archive purge <guid>`.
- **Respittid för avbildningar.** Båda flaggorna låter avbildningen av ett arkiverat repository ligga kvar i 7 dagar på den maskin där det raderades, om inte `--force` anges. `--grace-days` går före `defaults.pruneGraceDays`, som går före 7. Ställ in standardvärdet med `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Det förkortar inte de 90 dagarna. När datorns och maskinens klockor inte visar samma tid räknas den tidigare tiden.
- **Hela maskiner och datalager.** `rdc machine deprovision` och `rdc datastore delete` nekas så länge en avbildning i dem inte nämns i den aktuella konfigurationen, så länge en borttagen app fortfarande sparas där, eller när avbildningarna inte kan listas. `--force` ändrar inte på det. En maskin som är borta eller inte längre svarar tar du bort ur konfigurationen med `rdc machine remove`, som inte förstör något.

## Relaterat

- [Lagringstid och lagring för säkerhetskopior](/sv/docs/backup-restore-retention)
- [Repositoryn](/sv/docs/repositories)
- [Ladda ned säkerhetskopior](/sv/docs/backup-download)
