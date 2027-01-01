---
title: "Snapshots i sikkerhedskopiering"
description: "Hvordan snapshots i chunklageret virker, hvad de koster af kvoten, og hvad de ikke lover."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: da
sourceHash: "0d7c86a79b40bf93"
---

# Snapshots i sikkerhedskopiering

Et snapshot er en komplet, krypteret kopi af et repository på et bestemt tidspunkt. Data, som backuplageret allerede har, uploades aldrig to gange. Egenskaberne nedenfor følger af det.

## Egenskaber

- **Kun ændringer koster noget.** Den første kørsel uploader alle skrevne data. Senere kørsler uploader kun data, der er ændret, og som lageret ikke allerede har.
- **Identiske data gemmes én gang.** Snapshots deler deres uændrede data, og det gør et repository og dets [forks](/da/docs/tutorial-forking) også.
- **Gendannelser bliver ikke langsommere med alderen.** Hvert snapshot gendannes direkte, uden at en kæde af inkrementer skal afspilles. Plads, der aldrig er skrevet til, forbliver tom, så en gendannelse kun bruger den diskplads, dataene kræver.
- **Hvert snapshot står alene.** Der skal ikke gemmes en fuld sikkerhedskopi, og et beskadiget inkrement gør ikke senere snapshots ugyldige.
- **Verifikation kontrollerer hver gemt del mod dens kontrolsum.** Se [Verificer og reparer](/da/docs/backup-restore-verify).
- **En afbrudt kørsel genoptages.** Data, der allerede er nået frem, sendes ikke igen.

## Kommandoer

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Mulighed | Virkning |
|--------|--------|
| `--dry-run` | Kun planlægning. Kræver stadig licensen og en kontoserver |
| `--cold` | Stop containerne omkring fastfrysningen. Se [Kolde snapshots](/da/docs/backup-restore-cold). Kan ikke kombineres med `--dry-run` |
| `--reseed` | Stol ikke på det lokale anker, og upload hele indholdet. Belaster kvoten igen |
| `--accept-identity-change` | Brug imaget som det nye udgangspunkt, efter at repositoryets krypteringsidentitet er ændret, eller repositoryet er blevet mindre. En planlagt kørsel har aldrig denne mulighed med |
| `--bwlimit <rate>` | Loft for upload, ubegrænset som standard |
| `--read-bwlimit <rate>` | Loft for læsning af imaget fra disken (standard `50M`, `0` = ubegrænset) |
| `--parallelism <n>` | Antal chunks, der uploades samtidig (standard 4) |
| `--hash-parallelism <n>` | Arbejdsprocesser til hashing (standard 1, `0` = én pr. CPU, op til 16) |
| `--cpu-limit <percent>` | CPU-loft, 1-100 (standard 50) |

## Omkostninger

Kvoten tæller de unikke byte, der fysisk er gemt efter deduplikering, så tredive snapshots af et repository, der ændrer sig langsomt, koster næsten det samme som ét. `rdc backup usage` viser de gemte byte i forhold til kvoten. Planernes kvoter står på [siden med priser](/da/pricing). En maskine med en gratis licens har ingen hostet sikkerhedskopiering, og backupkommandoerne afviser den med en besked om opgradering.

## Hvad et snapshot ikke lover

- **Ét repository ad gangen.** To repositories, der afhænger af hinanden, gemmes ikke som et koordineret par.
- **Ikke løbende replikering.** Skrivninger siden det seneste snapshot kan gå tabt.
- **Ikke certificeret WORM.** Celler kan kun oprettes, ikke overskrives, en maskines tilladelse giver ikke lov til at slette, og sletning sker på serversiden efter reglerne for opbevaring. Det forhindrer en kompromitteret maskine i at ødelægge sine sikkerhedskopier, men det er ikke en compliance-certificering.

## Relateret

- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Destinationer for sikkerhedskopier](/da/docs/backup-destinations)
- [Opbevaring og lagerplads](/da/docs/backup-restore-retention)
