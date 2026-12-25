---
title: "Säkerhetskopiering och återställning"
description: "Ta ögonblicksbilder av krypterade repositoryn till lagret för datablock, där bara ändrade celler laddas upp och varje ögonblicksbild återställs direkt, eller ha en kopia på en annan maskin."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: sv
sourceHash: "0d2da61a5cca09fd"
---

# Säkerhetskopiering och återställning

Rediacc säkerhetskopierar krypterade repositoryn och återställer dem på samma maskin eller på en annan. Det som lämnar maskinen är chiffertext, och repositoryts disknyckel i konfigurationen krävs för att återställa.

Det finns två vägar som är oberoende av varandra. Ett repository som säkerhetskopieras på det ena sättet är inte säkerhetskopierat på det andra.

| Väg | Kommando | Användning |
|------|---------|-----|
| Ögonblicksbilder till lagret för datablock | `rdc backup snapshot` | Historik att gå tillbaka i. Huvudvägen |
| En kopia på en annan maskin | `rdc repo push`, `rdc repo pull` | Det aktuella tillståndet på hårdvara som du själv råder över. Inget molnkonto |

## Ta en ögonblicksbild

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Den första körningen laddar upp alla skrivna celler. Senare körningar laddar bara upp celler som lagret inte redan har, och varje ögonblicksbild återställs direkt, utan någon kedja av inkrement. Ögonblicksbilder kräver en kontoserver som maskinen kan nå och ett licensierat repository. Utan dem nekas kommandot, även med `--dry-run`. Se [Ögonblicksbilder](/sv/docs/backup-restore-snapshots).

## Återställ

`rdc backup restore` gör en säkerhetskopia till ett repository i drift. Det är samma kommando för lagret för datablock och för en kopia som en push har lämnat på en maskin.

**Återställningens första regel:** Arbeta aldrig på en kunds enda kopia. Gör en kopia först och återställ till en ny plats.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Lista ögonblicksbildernas hela id:n med `rdc backup manifests my-app -o json`; tabellen visar en kort form. Listan innehåller även ögonblicksbilderna av repositoryts forkar och från maskiner som repositoryt har legat på tidigare, var och en med sitt repository och sin maskin.
2. Välj tidpunkten med `--at`, som tar ett id för en ögonblicksbild eller en tid enligt RFC 3339. En tid ger den nyaste ögonblicksbilden av det här repositoryt från den här maskinen vid eller före den tiden, och en tid som saknar tidigare ögonblicksbild nekas. Innan återställningen läser något anger den vilket repository, vilken maskin och vilken tid ögonblicksbilden kommer från. Om ögonblicksbilden tillhör ett annat repository, till exempel en fork, frågar den först, och utan en terminal avbryts den.
3. Namnge resultatet med `--as`. En återställning under ett nytt namn skriver inte över något, och ett namn som redan finns nekas.
4. Lägg till `--up` för att driftsätta repositoryt efter överföringen.

Innan något läggs på plats provöppnar återställningen den sammansatta avbildningen med disknyckeln från konfigurationen. Vid ett fel läggs inget på plats, och det nedladdade finns kvar för ett nytt försök. `--allow-unopenable` lägger på plats en avbildning från tiden före ett byte av disknyckel.

Hemligheter som lagras i Rediacc följer inte med vid en återställning: utelämna `--up`, ange dem igen med `rdc repo secret set <repo> --key <KEY> --value - --current ""` och starta sedan repositoryt med `rdc repo up <repo>`. Se [Hemligheter för repositoryn](/sv/docs/repositories-secrets).

| Flagga | Effekt |
|------|--------|
| `--from <storeId>` | Läser ett namngivet lager, utan att falla tillbaka på ett annat. Se [Mål för säkerhetskopior](/sv/docs/backup-destinations) |
| `--any-stream` | Med `--at` listas även säkerhetskopior från forkar och andra maskiner, och du får välja vilken som ska användas. Utan en terminal stannar kommandot efter listan, och med ett id för en ögonblicksbild bekräftar flaggan att ett annat repository avses |
| `--path <file-or-dir>` | Återställer bara den sökvägen, med `--at` |
| `--to <dir>` | Med `--path`, var den ska läggas |
| `--no-seed` | Hämtar alla datablock från lagret, vilket visar att lagret går att läsa |
| `--salvage` | Fortsätter förbi förlorade datablock, med `--as`. Se [Verifiera och reparera](/sv/docs/backup-restore-verify) |

[Konfigurationslagringen](/sv/docs/config-storage) ger tillbaka disknyckeln på en ny maskin.

En säkerhetskopia öppnas bara med disknyckeln för sitt repository, och kontot har den aldrig i läsbar form. Disknyckeln finns i konfigurationen på den arbetsstation som skapade repositoryt.

- **Med konfigurationslagring.** Kör `rdc auth login`, sedan `rdc vault enable`, lägg till den nya maskinen och återställ. En upplåsningsnyckel eller återställningskoden öppnar lagringen.
- **Utan den.** Kopiera den gamla arbetsstationens konfigurationsfil, eller en säkerhetskopia av den filen, till konfigurationskatalogen och ange den med `--config <name>`. När ingen kopia finns kvar kan ingen öppna säkerhetskopiorna. `rdc vault enable` förhindrar detta, förutsatt att det kördes före förlusten.

## Lagringstid

Servern gallrar ögonblicksbilder enligt en policy för lagringstid per repositorylinje. Ange en med `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Regler, förhandsgranskningar och fördröjd borttagning beskrivs i [Lagringstid och lagring](/sv/docs/backup-restore-retention).

## Lagring för säkerhetskopior hos Rediacc

Portalsidan Lagring på `/account/backup-storage` visar hur mycket säkerhetskopiorna hos Rediacc använder av det som ingår i planen, och vilka repositoryn som använder det. En maskin med gratislicens har ingen säkerhetskopiering hos Rediacc. Över gränsen behålls befintliga säkerhetskopior, och nya uppladdningar blockeras tills användningen minskar eller planen utökas.

## I det här avsnittet

- [Ögonblicksbilder](/sv/docs/backup-restore-snapshots): hur de fungerar, kostnad och begränsningar.
- [Kalla ögonblicksbilder](/sv/docs/backup-restore-cold): applikationskonsistenta körningar.
- [Kopior mellan maskiner](/sv/docs/backup-restore-machine-copy): push, pull och migrering.
- [Lagringstid och lagring](/sv/docs/backup-restore-retention): policy, fördröjd borttagning, användning.
- [Verifiera och reparera](/sv/docs/backup-restore-verify): kontrollnivåer, kontroll av disknyckeln, räddning.
- [Säkerhetskopior på kritisk nivå](/sv/docs/backup-restore-critical): mål, hooks, cellstorlek.
- [Schemalagda säkerhetskopior](/sv/docs/backup-restore-schedules): strategier och timrar.

## Relaterat

- [Mål för säkerhetskopior](/sv/docs/backup-destinations)
- [Ladda ned säkerhetskopior](/sv/docs/backup-download)
- [Rensning](/sv/docs/pruning)
