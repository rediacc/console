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
sourceHash: "6b4e354e9c6350ca"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kopior mellan maskiner

`rdc repo push` och `rdc repo pull` kopierar ett krypterat repository mellan två maskiner som redan finns i konfigurationen, över SSH. Själva kopieringen går varken via kontoservern eller molnlagring. Båda kommandona kräver en giltig repositorylicens, och det räcker med en Free-licens ([Vad varje åtgärd kräver](/sv/docs/subscription-licensing-operations)). Behöver du historik för olika tidpunkter använder du [ögonblicksbilder](/sv/docs/backup-restore-snapshots) i stället.

Varje kommando arbetar med ett repository, angivet med en referens (`name`, `name:tag` eller `name@machine`). Kommandona kan inte köras för alla repositoryn på en gång.

## En fork på en annan maskin

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Det här skapar en tillfällig fork, skickar den till `server-1`, tar bort den tillfälliga forken från den första maskinen och startar kopian på den andra. Konfigurationen registrerar den som `my-app-server-1:staging`. Utan `--up` startas inte kopian.

- Originalet fortsätter att köras och ändras inte.
- All data i appen följer med, även sparade lösenord. Det gör inte resursgränserna.
- Efter ett avbrott kör du samma kommando igen. Det fortsätter där det slutade.

Om `server-1` inte har någon domän får kopian ingen offentlig adress. Så här ger du den en:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

Avbildningen kopieras med samma GUID, så det här är en säkerhetskopia eller migrering, inte en fork. Vill du ha en fristående kopia kan du [skapa en fork på den andra maskinen](#a-fork-on-another-machine). Den första överföringen innehåller hela avbildningen. Senare överföringar skickar bara ändrade block mot en sparad basavbildning, utan några flaggor. Kopian blir en säkerhetskopiefil, inte ett repository som körs. Så här gör du den till ett sådant:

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

1. Avmontera repositoryt om det är monterat. Pull vägrar att ersätta ett repository som används, även ett katalogbaserat.
2. Kör pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` och `--strategy` fungerar som för push.
3. Ange `--up` för att montera och driftsätta i samma kommando, eller kör `rdc repo up` efteråt.

## När kopian på målet kan vara nyare

En push eller pull ersätter kopian på målet bara när den kopian är ett tidigare tillstånd av det som skickas. Varje vanlig uppdatering är ett sådant fall, och ingen fråga ställs.

| Kopian på målet | Vad som händer |
|-----------------------------|--------------|
| Är det som en tidigare överföring härifrån lämnade där | Ersätts |
| Har använts där sedan dess, eller något annat har satts i dess ställe | Överföringen nekas innan något skickas, även med `--force` |
| Ingenting visar vilken som är äldst | Läggs undan, och överföringen fortsätter |

Resultatet av överföringen namnger en kopia som lades undan, med dess storlek och senaste skrivning. Den ligger kvar tills en person tar bort den. `rdc machine health` rapporterar den, och rapporterar även nekade överföringar, med slutkod 1 tills någon har beslutat. På maskinen som har kopian visar detta varje sådan kopia med de kommandon som hämtar tillbaka eller tar bort den:

```bash
sudo renet repository put-aside --list
```

Den första överföringen efter en uppdatering kan lägga undan en kopia en gång, eftersom ingen tidigare har lämnat någon anteckning. En kopia sparas för varje repository. När en andra är osäker nekas överföringen.

Att starta en standby räknas som att använda den, och nästa push till den nekas. Vill du prova en standby forkar du kopian där och startar forken.

En skrivning räknas efter sin tidpunkt. rdc ser inte en skrivning som ger en fil i ett katalogbaserat repository exakt sin gamla tid tillbaka, vilket `rsync --inplace -t` eller en VeraCrypt-container kan göra.

En pull kontrollerar inte det lediga utrymmet först. Den behöver upp till repositoryts storlek på maskinen som hämtar. Blir disken full misslyckas pull, det hämtade tas bort och kopian där förblir som den var.

Det rdc som startar överföringen avgör detta, så varje dator och varje jobb som kör push behöver ett aktuellt rdc.

## Se vad en push lämnade

```bash
rdc repo list --machine server-1
```

Kopian visas under sitt eget namn. En andra rad med ett GUID är den sparade bas som gör nästa push inkrementell. `rdc backup list --machine <machine>` läser bara mapparna `hot/` och `cold/` från schemalagda körningar, så en skickad kopia visas inte där.

## Migrera

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migreringen sker i två faser, en masskopiering medan repositoryt körs och ett kort stopp för skillnaden. Repositoryt flyttas: ingenting körs på den gamla maskinen efteråt. Dess disk sparas där i minst 7 dagar, eller med `--keep-source` tills en person tar bort den. Se [Den gamla disken](/sv/docs/repositories-migrate#the-old-disk). Push rör inte källan.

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
