---
title: "Säkerhetskopior på kritisk nivå"
description: "Ange ett skyddsmål för ett repository som får förlora några minuter men inte ett dygn, pausa applikationen med en hook och justera cellstorleken."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: sv
sourceHash: "ee55e3ed023ec27a"
---

# Säkerhetskopior på kritisk nivå

För ett repository som får förlora några minuter men inte ett dygn anger du ett skyddsmål. Ögonblicksbilder tas då med kort intervall, bara ändrade celler laddas upp och kontot bevakar målet.

## Ange ett mål

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Mät hur mycket repositoryt ändras med `rdc backup churn`. Resultatet ger en prognos och en rekommenderad cellstorlek.
2. Ange målet för ett repository med `--repo-rpo <repo>=<duration>`, eller för alla repositoryn som strategin omfattar med `--rpo <duration>` (minst `5m`, `none` tar bort det).
3. Läs den uppskattade månadskostnaden som kommandot skriver ut. Ett repository utan mätning nekas tills `churn` har körts, om du inte anger `--no-estimate`. `--dry-run` visar ändringen utan att skriva den.

Målet är ett förlustfönster: tiden mellan den sista ändring som en återställning kan få tillbaka och ett fel, inklusive uppladdningstiden. En körning som blir klar senare än målet räknas som en miss även om ögonblicksbilden lyckas. `rdc machine health` visar det uppnådda värdet bredvid målet.

Ett oförändrat repository registrerar en körning som `unchanged` i stället för en ny ögonblicksbild. Varje körning har en tidsgräns, så en körning som har hängt sig avbryts och räknas som en miss. Repositoryn på samma maskin delar på en enda körplats.

## Varningar om missade mål

En ström med ett mål skickar en egen varning när nästa körning är försenad eller när de tre senaste körningarna har missat, högst en gång per ström per 6 timmar. Varningen anger målet, det uppnådda värdet och orsaken. Kontrollen görs varje timme, så en varning kan komma upp till en timme efter missen. En ström utan mål ingår i den dagliga sammanfattningen.

## Hook före säkerhetskopiering

Ett repository kan pausa sin applikation runt frysningen med två valfria funktioner i Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Vid en varm körning körs först `backup_prepare`, sedan fryses filsystemet, och `backup_finish` körs alltid efteråt, även om förberedelsen misslyckades. Uppladdningen börjar först när `backup_finish` har avslutats, så applikationen hålls aldrig pausad under uppladdningen. Varje funktion har som standard en tidsgräns på 30 sekunder (högst 300) och avbryts därefter. En ögonblicksbild som använde hooken registreras som `app-quiesced` och en utan som `crash-consistent`. En kall körning använder aldrig hooken.

Hooken är kod i repositoryt och körs utan inloggningsuppgifterna för säkerhetskopiering. En hook som misslyckas eller överskrider tidsgränsen registreras och rapporteras, och om `backup_finish` överskrider tidsgränsen skickas en varning direkt eftersom applikationen fortfarande kan vara pausad.

## Cellstorlek

Standardcellen är 4 MiB. Ett repository med små utspridda skrivningar, till exempel en e-postlagring, laddar upp betydligt färre byte med 1 MiB, medan stora sammanhängande skrivningar inte tjänar något på en mindre cell. `rdc backup churn` rekommenderar en storlek, och `--repo-cell-size mail=1M` tillämpar den vid `strategy set`.

Om du ändrar cellstorleken lagras repositoryt på nytt från början: alla celler laddas upp igen och debiteras som aktiva tills gallringen tar bort den gamla kedjan. Forkar på det gamla rutnätet slutar att deduplicera. En schemalagd körning ändrar aldrig rutnätet av sig själv. En storlek som skulle dela avbildningen i fler än 262 144 celler nekas.

## Relaterat

- [Lagringstid och lagring](/sv/docs/backup-restore-retention)
- [Schemalagda säkerhetskopior](/sv/docs/backup-restore-schedules)
- [Verifiera och reparera](/sv/docs/backup-restore-verify)
