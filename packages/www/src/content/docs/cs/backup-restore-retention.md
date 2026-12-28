---
title: "Uchovávání záloh a úložiště"
description: "Určete, kolik historie snímků se má uchovávat, odkládejte destruktivní požadavky a sledujte obsazené a čekající úložiště."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: cs
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Uchovávání záloh a úložiště

Uchovávání vynucuje server nad úložištěm bloků, takže na straně klienta není potřeba nic pročišťovat. Pravidla uchovávání patří k celé linii repozitáře: repozitář a jeho forky sdílejí jednu historii a pravidla nastavená pro název platí pro celou rodinu. Každý proud záloh (jeden repozitář na jednom stroji) je navíc chráněn samostatně, takže uchovávání nikdy neodstraní nejnovější snímky proudu ani jeho aktuální kotvu a fork, který pročišťuje svou historii, nemůže ubrat z chráněného minima jiného proudu.

Pokud žádná pravidla neurčíte, platí výchozí nastavení serveru nebo tarifu.

## Určení pravidel

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Platná pravidla a jejich původ zjistíte pomocí `rdc backup retention my-app`. Bez názvu příkaz vypíše jen pravidla, která byla nastavena, přičemž aplikaci a její forky uvede na jednom řádku.
2. Spuštěním `preview` uvidíte, co by odstranil příští úklid a kolik místa tím uvolní. Nic se neodstraní.
3. Spusťte `set` alespoň s jedním pravidlem. `set` nahrazuje všechna pravidla, proto je pokaždé zadejte všechna. `set` bez pravidel je odmítnut.
4. Spuštěním `clear` se vrátíte k výchozímu nastavení. Pak platí výchozí nastavení, které odstraňuje i starší zálohy. Je-li nastavena lhůta pro odložené odstranění, může se změna projevit později.

| Pravidlo | Uchovává |
|------|-------|
| `--keep-last <n>` | Nejnovější snímky |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Nejnovější snímek z každého z daného počtu období |
| `--keep-within <duration>` | Všechny snímky v daném rozpětí od nejnovějšího snímku proudu, například `24h` |
| `--stream <id>` | Použije pravidla na jeden proud |

Pravidla pro své repozitáře může mít i strategie: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6` je nastaví a `--retention none` je odstraní. Předají se aplikacím, které strategie sama zahrnuje. Strategie, která zahrnuje jen fork, žádná pravidla nenastavuje, protože fork sdílí historii své aplikace. Ze stejného důvodu pravidla nastavená na aplikaci odstraňují i staré zálohy jejích forků.

Když stejnou aplikaci zahrnují dvě strategie s různými pravidly, neodešlou se pravidla ani jedné z nich a `rdc backup schedule` obě strategie jmenuje. Nastavte jim stejné `--retention`, aplikaci z jedné z nich vynechte, nebo nastavte pravidla přímo pro aplikaci pomocí `retention set`. Pravidla, která už platí, zůstávají do té doby v platnosti a `rdc backup retention clear my-app` vrátí výchozí nastavení.

Chráněny jsou také nejnovější snímky, které prošly kontrolou, viz [Ověření a oprava záloh](/cs/docs/backup-restore-verify).

Jeden snímek odstraníte pomocí `rdc backup snapshots delete my-app <snapshot-id>`. Data, která používal jen on, se odstraní 7 dní po uplynutí [čekací doby před odstraněním](#delayed-destruction). Snímek forku je pod názvem jeho aplikace odmítnut, proto uveďte fork, například `my-app:test`. Když repozitář snímku už v konfiguraci není, musí snímek odstranit člověk v terminálu a zadat id tohoto snímku.

## Po odstranění repozitáře

| Odstraněno | Jeho zálohy v cloudu |
|---------|-------------------|
| Aplikace, kterou odstraní člověk a schválí to přístupovým klíčem | Zůstávají tak, jak jsou, dokud neuplyne 7 dní od chvíle, kdy stroj disk uvolní, nebo dokud neskončí [čekací doba před odstraněním](#delayed-destruction), pokud je to později. Potom se 3 nejnovější snímky každého proudu uchovávají 90 dní a potom vyprší |
| Aplikace, kterou odstraní skript nebo AI, případně bez tohoto schválení | Zůstávají a započítávají se do kvóty tarifu, dokud je neodstraní člověk |
| Aplikace, pomocí `rdc repo delete my-app --now --purge-backups` | Po uplynutí čekací doby se odstraní všechny, i zálohy jejích forků. Udělat to může jen člověk. Ve skriptu se aplikace odstraní, její zálohy zůstanou a příkaz skončí chybou, která uvádí příkaz pro jejich odstranění |
| Fork | Zůstávají a započítávají se do kvóty tarifu, dokud je neodstraní člověk nebo pravidla uchovávání aplikace |

Stroj uchovává disk aplikace nejméně 7 dní, s `--now` ho neuchovává vůbec.

Snímky odstraněného forku jsou uloženy spolu se snímky jeho aplikace. Člověk je odstraňuje po jednom, jak je popsáno výše. `rdc backup purge my-app` je po uplynutí čekací doby před odstraněním odstraní všechny najednou spolu se všemi zálohami aplikace.

### Aplikace už je odstraněná

Po odstranění s `--now` příkaz `rdc backup purge my-app` stále funguje. Po jakémkoli jiném odstranění už název aplikace v konfiguraci není, proto se její zálohy odstraňují podle jejího id:

```bash
rdc backup purge --lineage <id>
```

1. Vezměte příkaz s id z výstupu odstranění, nebo spusťte `rdc backup purge my-app`, který ho uvede. Id vypisuje také `rdc backup usage`.
2. Až se příkaz zeptá, zadejte id ještě jednou.
3. Chcete-li to vzít zpět před uplynutím čekací doby, spusťte stejný příkaz s `--cancel`.

Když jsou forky aplikace stále v konfiguraci, odstraní se i jejich zálohy a udělat to může jen člověk v terminálu. I bez záloh lze aplikaci obnovit pomocí `rdc repo undelete`, dokud její stroj uchovává disk.

## Odložené odstranění

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Je-li nastavena lhůta `D` dnů (0 až 30, ve výchozím nastavení 7), odstranění snímku, vymazání repozitáře (`rdc backup purge`) i změna pravidel, po které se uchovává méně, čekají `D` dnů a do té doby je lze vrátit pomocí `undelete` nebo `purge --cancel`. Z odstraněného snímku lze během čekání dál obnovovat a vlastník a správci jsou okamžitě informováni. Změna, po které se uchovává více, platí ihned. Vymazání pomocí purge odstraní data po skončení lhůty. Po odstranění snímku nebo po změně, po které se uchovává méně, se data odstraní `D + 7` dnů po požadavku.

Omezení: lhůtu vynucuje server účtů, nikoli objektové úložiště, takže nejde o úložiště WORM. Nechrání před vlastníkem nebo správcem, který si počká, ani před ztrátou samotného úložiště, pokud existuje jen jeden cíl.

## Obsazené a čekající úložiště

`rdc backup usage` uvádí dva údaje. Obsazené je to, co lze obnovit z uchovávaných snímků, a jen to se započítává do kvóty tarifu. Čekající je úložiště, na které už neodkazuje žádný uchovávaný snímek. Před odstraněním se drží ještě 7denní ochrannou lhůtu a neúčtuje se.

Čekající úložiště je omezeno na dvojnásobek kvóty tarifu. Nad tímto limitem je proudu, který dokončil zálohu před méně než 60 minutami, odmítnuto nové nahrávání, dokud se úložiště neuvolní, a běh nesplní svůj [cíl zálohování](/cs/docs/backup-restore-critical). Proud, který běží jednou za hodinu nebo méně často, odmítnut není nikdy. `rdc backup reconcile --check` porovná evidenci uložených bajtů s úložištěm a při rozdílu skončí s kódem 1.

## Související

- [Zálohování a obnova](/cs/docs/backup-restore)
- [Pročištění](/cs/docs/pruning)
- [Cíle záloh](/cs/docs/backup-destinations)
