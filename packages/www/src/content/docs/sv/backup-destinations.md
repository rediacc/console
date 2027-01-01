---
title: "Mål för säkerhetskopior"
description: "Skicka varje säkerhetskopieringsstrategi till mer än ett lager, återställ från lagret med den bästa ögonblicksbilden och läs av en statusrad per mål."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: sv
sourceHash: "b01b885de3164b32"
---

# Mål för säkerhetskopior

En säkerhetskopieringsstrategi kan skriva till mer än ett lager. Varje mål är en egen återställningspunkt med egen ögonblicksbild och statusrad, så ett lager som fallerar förstör aldrig för ett annat. Alla lager hör till ett konto.

## Lager

Varje abonnemang har ett lager med namnet `home`. Ett mål som inte anger något lager skriver dit. Två typer till kan registreras.

- `hosted-r2`: en andra region hos Rediacc. Registreringen kräver ett id och regionen.
- `customer-s3`: en bucket på S3, RustFS eller en annan S3-kompatibel tjänst. Registreringen kräver ett id, HTTPS-slutpunkten, bucketen, signeringsregionen (standard `us-east-1`) och ett par åtkomstnycklar.

En maskin har aldrig nycklarna till en kunds bucket, bara kortlivade URL:er för ett lager.

Registreringen är ett anrop till kontots API, inte ett `rdc`-kommando: `POST /backups/stores` registrerar, `GET /backups/stores` listar och `DELETE /backups/stores/<id>` avvecklar. Ändringar kräver en API-token med behörigheten `backup:manage`, skapad av en nuvarande ägare eller administratör för organisationen, och att lista kräver `backup:read`. Varje ändring granskningsloggas, och ingen lista visar någon hemlighet.

Servern kontrollerar ett lager innan det godtas. Lager som inte upprätthåller kontrollsummor nekas, en slutpunkt måste använda HTTPS på port 443 och får inte ligga i ett internt nätverk, och ett lager som nekar borttagning registreras med gallringen avstängd. Om du registrerar ett id som redan finns byts dess inloggningsuppgifter. Ett lager kan inte avvecklas så länge ett aktiverat mål anger det, och `home` kan inte avvecklas.

Planen begränsar antalet lager, `home` inräknat: 1 med gratislicensen, 2 i Free-planen, 3 i Professional, 5 i Business och 10 i Enterprise.

## Ange lagret för ett mål

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` kräver `--destination` och har `home` som standard. Två aktiverade mål i samma strategi kan inte ange samma lager, och ett oregistrerat lager nekas med en lista över registrerade id:n.

Varje schemalagd körning tar en ögonblicksbild per aktiverat mål, i den ordning de är deklarerade. Ett mål som misslyckas gör inte att nästa hoppas över, och körningen avslutas ändå med en felkod. `--replicate-from <storeId>` gör målet till en replika som kontoservern fyller från ett annat lager, så maskinen laddar inte upp något till det.

## Återställ från ett lager

`backup restore`, `backup browse --at` och `backup download --store` godtar `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Utan `--from` rangordnar kontoservern lagren som innehåller repositorylinjen, med det lager först vars nyaste ögonblicksbild klarade sin senaste verifiering. Kommandot börjar där och går vidare när felet ligger hos lagret: ett serverfel, en nekad behörighet eller en slutpunkt som inte svarar. En ögonblicksbild som saknas, har gått ut eller är skadad ser likadan ut överallt, så då visas det felet i stället. Med `--from` läses bara det lagret. Om rangordningen inte kan läsas används `home`.

## Status per mål

`rdc backup status` skriver ut en rad per mål: lagret, dess senaste körning och resultat, dess nyaste ögonblicksbild, det senaste verifieringsresultatet och om gallringen är påslagen. Den nyaste ögonblicksbilden kan komma från vilket repository som helst på maskinen, så två kolumner till namnger enskilda repositoryn: `stopped` listar dem vars egen säkerhetskopiering är försenad, och `noBackup` dem som inte har någon egen säkerhetskopia. En stoppad säkerhetskopiering avslutar kommandot med avslutningskod 1. En saknad gör det inte, eftersom ett schema kan utelämna ett repository med avsikt. Ett lager som kontot inte kan rapportera om visas som `-`, och kontrollen av missade körningar görs per lager.

## Kvot och gallring

Lager hos Rediacc räknas mot planens kvot efter antalet fysiskt unika lagrade byte, som visas av `rdc backup usage`. Det som lagras i en kunds bucket räknas inte, men de metadata som sparas för den mäts på samma sätt som för ett lager hos Rediacc.

Ett lager med gallringen avstängd behåller alla objekt. Utgångna ögonblicksbilder erbjuds inte längre för återställning, och bucketen växer tills samma id registreras igen med nycklar som får ta bort.

## Relaterat

- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Lagringstid och lagring](/sv/docs/backup-restore-retention)
- [Schemalagda säkerhetskopior](/sv/docs/backup-restore-schedules)
