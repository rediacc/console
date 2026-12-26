---
title: "Sikkerhedskopiering og gendannelse"
description: "Tag snapshots af krypterede repositories til et chunklager, hvor kun ændrede celler uploades og hvert snapshot gendannes direkte, eller behold en kopi på en anden maskine."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: da
sourceHash: "0d2da61a5cca09fd"
---

# Sikkerhedskopiering og gendannelse

Rediacc sikkerhedskopierer krypterede repositories og gendanner dem på den samme maskine eller en anden. Alt, der forlader maskinen, er krypteret, og du skal bruge repositoryets disknøgle fra konfigurationen for at gendanne.

Der findes to uafhængige måder. Et repository, der er sikkerhedskopieret på den ene, er ikke sikkerhedskopieret på den anden.

| Måde | Kommando | Brug |
|------|---------|-----|
| Snapshots til chunklager | `rdc backup snapshot` | En historik, du kan gå tilbage i. Den primære måde |
| En kopi på en anden maskine | `rdc repo push`, `rdc repo pull` | Den aktuelle tilstand på hardware, du selv har kontrol over. Ingen cloudkonto |

## Tag et snapshot

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Den første kørsel uploader alle skrevne celler. Senere kørsler uploader kun celler, som lageret ikke allerede har, og hvert snapshot gendannes direkte uden en kæde af trinvise kopier. Snapshots kræver en kontoserver, som maskinen kan nå, og et repository med licens; uden dem afvises kommandoen, også med `--dry-run`. Se [Snapshots](/da/docs/backup-restore-snapshots).

## Gendan

`rdc backup restore` gør en sikkerhedskopi til et repository i drift. Det er den samme kommando for et chunklager og for en kopi, som et push har efterladt på en maskine.

**Den første regel ved gendannelse:** Arbejd aldrig på en kundes eneste kopi. Lav en kopi først, og gendan til et nyt sted.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Vis de fulde snapshot-id'er med `rdc backup manifests my-app -o json`; tabellen viser en kort form. Listen indeholder også snapshots af repositoryets forks og fra maskiner, det tidligere lå på, hvert med sit repository og sin maskine.
2. Vælg tidspunktet med `--at`, som tager et snapshot-id eller et tidspunkt i RFC 3339-format. Et tidspunkt giver det nyeste snapshot af dette repository fra denne maskine, taget på det tidspunkt eller før, og et tidspunkt uden et tidligere snapshot afvises. Før gendannelsen læser noget, oplyser den, hvilket repository, hvilken maskine og hvilket tidspunkt snapshottet stammer fra. Er snapshottet af et andet repository, for eksempel en fork, spørger den først, og uden en terminal stopper den.
3. Navngiv resultatet med `--as`. En gendannelse under et nyt navn overskriver intet, og et navn, der allerede findes, afvises.
4. Tilføj `--up` for at udrulle repositoryet efter overførslen.

Før noget placeres, prøver gendannelsen at åbne det samlede image med disknøglen fra konfigurationen. Hvis det mislykkes, placeres intet, og de downloadede data bliver liggende til et nyt forsøg. `--allow-unopenable` placerer et image fra før et skift af disknøglen.

Hemmeligheder, der er gemt i Rediacc, kommer ikke med tilbage ved en gendannelse: Udelad `--up`, sæt dem igen med `rdc repo secret set <repo> --key <KEY> --value - --current ""`, og start derefter repositoryet med `rdc repo up <repo>`. Se [Hemmeligheder i repositories](/da/docs/repositories-secrets).

| Flag | Virkning |
|------|--------|
| `--from <storeId>` | Læs ét navngivet lager, uden alternativ. Se [Destinationer for sikkerhedskopier](/da/docs/backup-destinations) |
| `--any-stream` | Sammen med `--at`: vis også sikkerhedskopier fra forks og andre maskiner, og spørg, hvilken der skal bruges. Uden en terminal stopper kommandoen med listen, og sammen med et snapshot-id bekræfter flaget, at et andet repository er ment |
| `--path <file-or-dir>` | Gendan kun den sti, sammen med `--at` |
| `--to <dir>` | Sammen med `--path`: hvor den skal placeres |
| `--no-seed` | Hent hver chunk fra lageret, hvilket beviser, at lageret kan læses |
| `--salvage` | Fortsæt forbi tabte chunks, sammen med `--as`. Se [Verificer og reparer](/da/docs/backup-restore-verify) |

[Konfigurationslageret](/da/docs/config-storage) giver dig disknøglen tilbage på en ny maskine.

En sikkerhedskopi kan kun åbnes med repositoryets disknøgle, og kontoen har den aldrig i læsbar form. Disknøglen ligger i konfigurationen på den arbejdsstation, der oprettede repositoryet.

- **Med konfigurationslager.** Kør `rdc auth login`, derefter `rdc vault enable`, tilføj den nye maskine, og gendan. En oplåsningsnøgle eller gendannelseskoden åbner lageret.
- **Uden det.** Kopiér konfigurationsfilen fra den gamle arbejdsstation, eller en sikkerhedskopi af filen, ind i konfigurationsmappen, og angiv den med `--config <name>`. Er der ingen kopi tilbage, kan ingen åbne sikkerhedskopierne. `rdc vault enable` forhindrer det, forudsat at den blev kørt før tabet.

## Opbevaring

Serveren rydder op i snapshots efter en opbevaringspolitik for hver repository-linje. Angiv en med `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Regler, forhåndsvisninger og udskudt sletning beskrives i [Opbevaring og lagerplads](/da/docs/backup-restore-retention).

## Hostet backuplager

Portalens side Lagerplads på `/account/backup-storage` viser forbruget af hostet sikkerhedskopiering i forhold til planens kvote og de repositories, der bruger den. En maskine med en gratis licens har ingen hostet sikkerhedskopiering. Når kvoten er overskredet, beholdes de eksisterende sikkerhedskopier, og nye uploads blokeres, indtil forbruget falder, eller planen bliver større.

## I dette afsnit

- [Snapshots](/da/docs/backup-restore-snapshots): virkemåde, omkostninger og begrænsninger.
- [Kolde snapshots](/da/docs/backup-restore-cold): applikationskonsistente kørsler.
- [Kopier mellem maskiner](/da/docs/backup-restore-machine-copy): push, pull og migrate.
- [Opbevaring og lagerplads](/da/docs/backup-restore-retention): politik, udskudt sletning, forbrug.
- [Verificer og reparer](/da/docs/backup-restore-verify): trin, kontrol af disknøgle, redning.
- [Sikkerhedskopiering på kritisk niveau](/da/docs/backup-restore-critical): mål, hooks, cellestørrelse.
- [Planlagte sikkerhedskopier](/da/docs/backup-restore-schedules): strategier og timere.

## Relateret

- [Destinationer for sikkerhedskopier](/da/docs/backup-destinations)
- [Download af sikkerhedskopier](/da/docs/backup-download)
- [Oprydning](/da/docs/pruning)
