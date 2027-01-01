---
title: "Destinationer for sikkerhedskopier"
description: "Send hver backupstrategi til mere end ét lager, gendan fra det lager, der har det bedste snapshot, og læs én statusrække pr. destination."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: da
sourceHash: "b01b885de3164b32"
---

# Destinationer for sikkerhedskopier

En backupstrategi kan skrive til mere end ét lager. Hver destination er et separat gendannelsespunkt med sit eget snapshot og sin egen statusrække, så et lager, der fejler, aldrig går ud over et andet. Alle lagre hører til én konto.

## Lagre

Hvert abonnement har et lager med navnet `home`, som en destination, der ikke nævner et lager, skriver til. Der kan registreres to typer mere.

- `hosted-r2`: endnu en hostet region. Ved registreringen angives et id og regionen.
- `customer-s3`: en bucket på S3, RustFS eller en anden S3-kompatibel tjeneste. Ved registreringen angives et id, HTTPS-endepunktet, bucketen, signeringsregionen (som standard `us-east-1`) og ét nøglepar (access key).

En maskine har aldrig nøglerne til en kundes bucket, kun kortlivede URL'er til ét lager.

Registrering sker med et API-kald til kontoen, ikke med en `rdc`-kommando: `POST /backups/stores` registrerer, `GET /backups/stores` viser listen, og `DELETE /backups/stores/<id>` udfaser. Ændringer kræver et API-token med rettigheden `backup:manage`, oprettet af en nuværende ejer eller administrator af organisationen, og visning af listen kræver `backup:read`. Hver ændring registreres i revisionsloggen, og ingen liste viser en hemmelighed.

Serveren kontrollerer et lager, før den accepterer det. Lagre, der ikke håndhæver kontrolsummer, afvises, et endepunkt skal bruge HTTPS på port 443 og må ikke ligge i et internt netværk, og et lager, der afviser en sletning, registreres med oprydning slået fra. Registrering af et eksisterende id udskifter dets adgangsoplysninger. Et lager kan ikke udfases, mens en aktiveret destination nævner det, og `home` kan ikke udfases.

Planen begrænser antallet af lagre, `home` medregnet: 1 med den gratis licens, 2 på planen Free, 3 på Professional, 5 på Business og 10 på Enterprise.

## Angiv en destinations lager

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` kræver `--destination` og er som standard `home`. To aktiverede destinationer i samme strategi kan ikke nævne samme lager, og et uregistreret lager afvises med listen over registrerede id'er.

Hver planlagt kørsel tager ét snapshot pr. aktiveret destination i den rækkefølge, de er angivet. En destination, der fejler, får ikke den næste til at blive sprunget over, og kørslen afslutter stadig med en kode forskellig fra nul. `--replicate-from <storeId>` gør en destination til en replika, som kontoserveren fylder fra et andet lager, så maskinen ikke uploader noget til den.

## Gendan fra et lager

`backup restore`, `backup browse --at` og `backup download --store` accepterer `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Uden `--from` rangordner kontoserveren de lagre, der har snapshots af repository-linjen, med det lager først, hvis nyeste snapshot bestod sin seneste verifikation. Kommandoen starter der og går videre, når fejlen skyldes lageret: en serverfejl, en afvist tilladelse eller et endepunkt, der ikke svarer. Et manglende, udløbet eller beskadiget snapshot ser ens ud alle steder, så den fejl vises i stedet. Med `--from` læses kun det lager. Hvis rangordningen ikke kan læses, bruges `home`.

## Status pr. destination

`rdc backup status` udskriver én række pr. destination: lageret, dets seneste kørsel og resultat, dets nyeste snapshot, resultatet af den seneste verifikation, og om oprydning er slået til. Det nyeste snapshot er det nyeste fra et hvilket som helst repository på maskinen, så to kolonner mere nævner enkelte repositories: `stopped` viser dem, hvis egen sikkerhedskopi er forsinket, og `noBackup` dem, der ikke har nogen egen sikkerhedskopi. En sikkerhedskopiering, der er stoppet, afslutter kommandoen med afslutningskode 1. En manglende gør ikke, fordi en plan bevidst kan udelade et repository. Et lager, som kontoen ikke kan rapportere om, vises med `-`, og kontrollen af udeblevne kørsler foretages pr. lager.

## Kvote og oprydning

Hostede lagre tæller med i planens kvote efter de unikke byte, der fysisk er gemt, som vises af `rdc backup usage`. Byte i en kundes bucket tælles ikke med, men de metadata, der gemmes for den, måles som for et hostet lager.

Et lager med oprydning slået fra beholder alle objekter. Udløbne snapshots tilbydes ikke længere til gendannelse, og bucketen vokser, indtil samme id registreres igen med nøgler, der må slette.

## Relateret

- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Opbevaring og lagerplads](/da/docs/backup-restore-retention)
- [Planlagte sikkerhedskopier](/da/docs/backup-restore-schedules)
