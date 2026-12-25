---
title: "Ladda ned säkerhetskopior"
description: "Kopiera ett repositorys krypterade avbildning till en lokal katalog eller en extern disk, spara en fil per ögonblicksbild eller bygg upp den igen från lagret för säkerhetskopior utan någon maskin."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: sv
sourceHash: "081d4435f059ca03"
---

# Ladda ned säkerhetskopior

`rdc backup download` sparar en kopia av ett repositorys krypterade avbildning i en lokal katalog eller på en extern disk. Kopian är samma chiffertext som ligger på maskinen, och disknyckeln som öppnar den finns kvar i konfigurationen. Registrera dig därför i [konfigurationslagringen](/sv/docs/config-storage), så förvaras den säkert. Utan disknyckeln kan avbildningen inte öppnas.

## Ladda ned från en maskin

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Montera disken. `--to` måste vara en befintlig, skrivbar katalog och skapas aldrig.
2. Kör kommandot. Varje körning tar tillfälligt en ögonblicksbild av repositoryt, skickar skillnaderna med rsync och jämför en sha256 med maskinens ögonblicksbild.
3. Avbildningen finns i `<machine>/<name>.<tag>.<time>.img`, med en `.state.json`-fil bredvid.

Varje körning skriver en egen fil, så tidigare kopior finns kvar. Lägg till `--update` för att spara överföring och utrymme: körningen gör då om den senaste tidigare kopian till den nya ögonblicksbilden med rsync-delta, och målet behöver plats för en kopia, inte två. Den äldre kopian finns inte längre efteråt, och utdata anger båda ögonblicksbilderna. `--update <file>` väljer en annan kopia. Det lediga utrymmet kontrolleras först.

Användbara flaggor: `--all -m <machine>` kopierar alla grand-repositoryn på maskinen (`--include-forks` tar med forkar), `--bwlimit <rate>` begränsar bandbredden (`100Mbps`, `12.5M`), `--checkpoint` fryser repositoryt först, `--retries <n>` anger antalet nya försök efter ett nätverksfel (standard 3), `--skip-verify` hoppar över jämförelsen av sha256 och `--skip-space-check` varnar i stället för att vägra när det lediga utrymmet kan vara för litet.

### Avbrutna körningar

Tillståndsfilen registrerar `status`, som förblir `incomplete` (går inte att använda) tills en körning har verifierats. Kör samma kommando igen efter ett avbrott. Bara skillnaderna skickas, och kommandot avslutas med 0 när statusen är `complete`.

### Krav och diskar

Överföringen kräver rsync 3.1.3 eller nyare lokalt, utan reservlösning via SFTP. På macOS kör du `brew install rsync`, eftersom den medföljande openrsync inte klarar det. På Windows installerar du MSYS2 med rsync eller använder skrivbordsappen. FAT32 kan inte lagra en fil över 4 GiB, och körningen nekas. exFAT utan stöd för glesa filer lagrar hela den skenbara storleken.

## Ladda ned från lagret för säkerhetskopior

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` bygger upp avbildningen igen från lagret för datablock utan att någon maskin är inblandad. Den tar exakt ett repositorynamn och ingen av flaggorna för nedladdning från en maskin ovan, eftersom hämtningen från lagret verifierar varje block och återupptas av sig själv.

- **Token.** `REDIACC_TOKEN` behöver behörigheterna `backup:read` och `backup:restore`. En CLI-inloggning har aldrig `backup:restore`, så skapa en token för ett team på portalens sida Tokens, som ägare eller administratör för organisationen.
- **Ögonblicksbild.** Den senaste för det namngivna repositoryt hämtas. En fork har egna ögonblicksbilder, så ange den som `name:tag`. `--at <time|snapshot>` väljer en annan, och `--from <storeId>` läser ett namngivet [lager](/sv/docs/backup-destinations).
- **Skript.** När säkerhetskopior av repositoryt kommer från två maskiner och `rdc` inte kan avgöra vilken som avses nekas ett skript. Ange maskinen en gång, som `mail@<machine>`, så fungerar samma kommando varje natt. För en maskin som inte finns i konfigurationen visar meddelandet en kod att använda i stället för maskinens namn.
- **Återupptagning.** En avbruten hämtning behåller den ofullständiga kopian, och samma kommando fortsätter.

Avbildningen skrivs till `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` är ögonblicksbildens UTC-tid och korta id, så varje ögonblicksbild får en egen fil och en nedladdning ändrar aldrig en annan. Utanför Linux förblir den krypterad och kan inte öppnas lokalt, så skicka den till en Linux-maskin med `rdc backup upload`.

För att spara överföring och utrymme gör `--update <file>` om en äldre avbildning i samma katalog till den hämtade ögonblicksbilden. Den äldre avbildningen finns inte längre efteråt, och utdata anger båda ögonblicksbilderna.

## Ladda upp en kopia igen

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` skickar en nedladdad avbildning till en maskin och registrerar den som ett nytt repository. Överföringen återupptas efter ett avbrott, och maskinen kontrollerar sha256 och bekräftar att avbildningen är ett giltigt krypterat repository innan den placeras. Tillståndsfilen bredvid avbildningen ger disknyckeln, eller så anger `--from-repo <name>` det repository som gör det när filen har försvunnit. Övriga flaggor: `--as <name>` namnger repositoryt, `--datastore <name>` väljer datalagret, `--up` startar det, `--bwlimit` och `--retries` fungerar som vid nedladdning, och `--skip-verify` hoppar över jämförelsen av sha256.

En uppladdad avbildning är kundens egna data som kommer tillbaka. Dess första licens väntar aldrig på antalet maskiner, inte ens när repositoryt startar flera dagar senare eller från en annan dator med samma konfiguration. Om kontot inte känner till repositoryt som avbildningen kopierades från räknas licensen som nytt arbete, och `rdc` säger det före överföringen. En äldre `rdc` som ändrar konfigurationen före den första licensen tappar ursprunget, och licensen räknas då som nytt arbete: uppdatera först alla `rdc` som använder konfigurationen.

## Kvarlämnade ögonblicksbilder från överföringar

En överföring som avbryts tvärt kan lämna kvar sin ögonblicksbild. `rdc machine prune <machine>` tar bort den (`--dry-run` listar först).

## Relaterat

- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Kopior mellan maskiner](/sv/docs/backup-restore-machine-copy)
- [Rensning](/sv/docs/pruning)
