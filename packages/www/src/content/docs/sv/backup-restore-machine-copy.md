---
title: "Kopior mellan maskiner"
description: "Skicka ett repository till en annan maskin, hämta tillbaka det, se vad en överföring lämnade och migrera ett repository mellan maskiner."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: sv
sourceHash: "5dd0a8dd9f858783"
---

# Kopior mellan maskiner

`rdc repo push` och `rdc repo pull` kopierar ett krypterat repository mellan två maskiner som redan finns i konfigurationen, över SSH. Själva kopieringen går varken via kontoservern eller molnlagring. Båda kommandona kräver en giltig repositorylicens, och det räcker med en Free-licens ([Vad varje åtgärd kräver](/sv/docs/subscription-licensing-operations)). Behöver du historik för olika tidpunkter använder du [ögonblicksbilder](/sv/docs/backup-restore-snapshots) i stället.

Varje kommando arbetar med ett repository, angivet med en referens (`name`, `name:tag` eller `name@machine`). Kommandona kan inte köras för alla repositoryn på en gång.

## Push

```bash
rdc repo push my-app --to server-1
```

Avbildningen kopieras med samma GUID, så det här är en säkerhetskopia eller migrering, inte en fork. Vill du ha en fristående kopia kör du `rdc repo fork` först och skickar forken. Den första överföringen innehåller hela avbildningen. Senare överföringar skickar bara ändrade block mot en sparad basavbildning, utan några flaggor. Kopian blir en säkerhetskopiefil, inte ett repository som körs. Så här gör du den till ett sådant:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Alternativ | Effekt |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Mål. Ett lagringsnamn nekas |
| `--provision <provider>` | Skapa målet via en molnleverantör om det saknas |
| `--checkpoint` | Accepteras inte i den här versionen. Appen startar från sin disk |
| `--force` | Skriv över en befintlig säkerhetskopia |
| `--bwlimit <limit>` | Tak för överföringen, till exempel `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Välj basavbildning eller strategi för blockdelta uttryckligen |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Avmontera repositoryt om det är monterat. Pull vägrar att skriva över ett monterat repository, utom sådana som bygger på kataloger.
2. Kör pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` och `--strategy` fungerar som för push.
3. Ange `--up` för att montera och driftsätta i samma kommando, eller kör `rdc repo up` efteråt.

## Se vad en push lämnade

```bash
rdc repo list --machine server-1
```

Kopian visas under sitt eget namn. En andra rad med ett GUID är den sparade bas som gör nästa push inkrementell. `rdc backup list --machine <machine>` läser bara mapparna `hot/` och `cold/` från schemalagda körningar, så en skickad kopia visas inte där.

## Migrera

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migreringen sker i två faser, en masskopiering medan repositoryt körs och ett kort stopp för skillnaden. Repositoryt flyttas, så källans avbildningar tas bort efteråt. Ange `--keep-source` för att behålla dem. Push rör inte källan.

| Alternativ | Effekt |
|--------|--------|
| `--provision <provider>` | Skapa målet via en leverantör som `hetzner` eller `linode` |
| `--checkpoint` | Accepteras inte i den här versionen. Appen startar från sin disk |
| `--skip-dns` | Uppdatera inte DNS-poster |
| `--bwlimit`, `--delta-base`, `--strategy` | Som för push |

## Relaterat

- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Ladda ned säkerhetskopior](/sv/docs/backup-download)
- [Repositoryn](/sv/docs/repositories)
