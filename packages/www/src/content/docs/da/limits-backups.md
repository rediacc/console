---
title: "Grænser og kvote for sikkerhedskopier"
description: "Grænser for samtidighed, opbevaring og lagerkvote for sikkerhedskopier i Rediacc."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: da
sourceHash: "d244d01bbed443e3"
---

# Grænser og kvote for sikkerhedskopier

Sikkerhedskopier begrænses af regler for samtidighed, af opbevaringspolitikken og af en lagerkvote pr. abonnement.

## Grænser

| Grænse | Værdi |
|---|---|
| Snapshots pr. repository | Ingen grænse ud over lagerkvoten. Hvert snapshot kan gendannes selvstændigt |
| Samtidige snapshots af ét repository | 1. En kørsel nummer to springes over og sættes ikke i kø. Kør den igen bagefter |
| Samtidige kolde snapshots | 1 pr. datastore. Endnu en `rdc backup snapshot --cold` afvises med det samme og stopper ingenting |
| Hyppighed af sikkerhedskopiering | Intet minimumsinterval. Begræns uploadhastigheden med `rdc backup strategy set <name> --bwlimit "6M"` |
| Sikkerhedskopiering på tværs af maskiner | Understøttes. Destinationen skal have nok plads i datastoren |

## Opbevaring

Angiv opbevaring med `rdc backup retention set` og flagene `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` eller `--keep-within`. Opbevaringen håndhæves på serveren. Se en politik på forhånd med `rdc backup retention preview`. `rdc backup retention clear` fjerner politikken, og så gælder planens eller serverens standard igen. Hver plan har sit eget loft for disse værdier.

## Lagerkvote

Snapshots lægges i et hostet chunklager, der måles pr. abonnement i **fysisk lagrede unikke bytes**: det, der opbevares efter deduplikering. Snapshots, der deler data, og repositories i samme forkfamilie tæller disse data én gang. Kvoten for hver plan står på [prissiden](/da/pricing). Et abonnement kan have sin egen afvigende værdi, så kontrollér det faktiske tal:

```bash
rdc backup usage
```

Registrerede (gratis) konti har intet hostet lager og sikkerhedskopierer til deres eget S3-lager.

Kvoten kontrolleres, før data flyttes. Et snapshot, der ville overskride den, afvises, når maskinen beder om at uploade. Det er tilladt at ramme kvoten præcist, og én byte over afvises. Uploads, der stadig er i gang, tæller som brugt. Der slettes aldrig noget, når kvoten overskrides: nye uploads stopper, og eksisterende snapshots bliver liggende.

## Når et abonnement udløber

Backuplageret bliver skrivebeskyttet. Eksisterende snapshots kan stadig læses, og der uploades ingen nye. Når en betalt plan slutter, og kontoen går over til planen Free, opbevares dataene i mindst **30 dage** og slettes derefter. Når et abonnement udløber uden det skift, opbevares dataene i **60 dage**. En suspendering sletter ikke i sig selv noget. En tilbagebetaling på abonnementet sætter sletningen på pause.

Kopier fra maskine til maskine lavet med `rdc repo push` bruger ikke denne kvote. De lander i destinationens datastore og begrænses af dens ledige plads.

## Relateret

- [Destinationer for sikkerhedskopier](/da/docs/backup-destinations)
- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Grænser og kvoter](/da/docs/limits)
