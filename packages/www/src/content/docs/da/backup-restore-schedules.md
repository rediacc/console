---
title: "Planlagte sikkerhedskopier"
description: "Definér navngivne backupstrategier, knyt dem til maskiner, udrul dem som tidsplaner på maskinen, og kør, se eller annuller sikkerhedskopier."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: da
sourceHash: "936f111711ac67ed"
---

# Planlagte sikkerhedskopier

En strategi er en navngivet tidsplan med en backuptilstand, en valgfri båndbreddegrænse, filtre for repositories og en opbevaringspolitik. Strategier knyttes til maskiner, og en udrulning gør de tilknyttede strategier til planlagte timere på maskinen.

En almindelig opsætning er en varm strategi hver time for alle originale repositories plus en ugentlig kold strategi for de repositories, der kræver [applikationskonsistente snapshots](/da/docs/backup-restore-cold). Fælles celler gemmes kun én gang.

## Definér en strategi

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Valgmulighed | Virkning |
|--------|--------|
| `--destination <name>` | En label for destinationen. Tilføj `--target <storeId>` for at vælge et lager, se [Destinationer for sikkerhedskopier](/da/docs/backup-destinations) |
| `--cron <expression>` | Tidsplan, for eksempel `"0 2 * * *"` |
| `--mode <hot\|cold>` | Backuptilstand |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Lofter for upload, disklæsning og CPU. `none` fjerner de to sidste |
| `--include <repos>`, `--exclude <repos>` | Kommaseparerede filtre. Når det ene sættes, ryddes det andet, og `none` rydder et filter |
| `--include-forks`, `--no-include-forks` | Sikkerhedskopiér også forks af hvert repository, som strategien dækker. Slået fra som standard |
| `--retention <spec>` | For eksempel `last=7,daily=7,weekly=4,monthly=6`. `none` fjerner den. Se [Angiv en politik](/da/docs/backup-restore-retention#declare-a-policy) for de apps, den når |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Se [Sikkerhedskopiering på kritisk niveau](/da/docs/backup-restore-critical) |
| `--enable`, `--disable` | Slå strategien til eller fra |

Ukendte navne afvises, når strategien gemmes.

Vis og undersøg strategier med `rdc backup strategy list` og `rdc backup strategy show <name>`. Fjern en med `rdc backup strategy remove <name>`, tilføj `--unbind` for at fjerne den fra alle maskiner, eller `--destination <name>` for kun at fjerne én destination.

## Originaler og forks

En strategi sikkerhedskopierer originaler. En fork er en kopi til at arbejde på, så det er valgfrit at sikkerhedskopiere den. Uden `--include` dækker en strategi alt i datastoren undtagen de forks, der er registreret i konfigurationen. Et repository, som konfigurationen ikke kender, er stadig dækket.

| Det vil du sikkerhedskopiere | Brug |
|------------|-----|
| Én original | `--include orders` |
| Én fork | `--include orders:test` |
| En original og dens forks | `--include 'orders:*'` |
| Alle forks | `--include-forks` |

`--include` begrænser en strategi til de navne, den angiver. Vil du føje én fork til en strategi, der dækker alt, så giv forken et mål med `--repo-rpo orders:test=24h` eller brug en strategi nummer to. `--exclude orders` udelader originalen, og `--exclude 'orders:*'` også dens forks.

Når du opretter, sletter eller forfremmer en fork med rdc på en computer, opdateres den udrullede tidsplan. Den forbliver, som den er, efter en kommando, der er kørt gennem den hostede tjeneste, mens en sikkerhedskopiering kører, og når timerne ikke angiver nogen kontoserver. rdc gør i så fald opmærksom på det, og `rdc backup schedule -m server-1` opdaterer tidsplanen. Efter en forfremmelse beholder originalen sine sikkerhedskopier, nu med de forfremmede data.

Når originalen slettes, eller en fork omdøbes i konfigurationen, kan forken blive en original, som timerne stadig udelader. `rdc backup status` nævner sådan en app og afslutter med kode 1.

En tidsplan, der er udrullet med rdc 4.0.1, sikkerhedskopierer også forks. Kør `rdc backup schedule -m server-1` én gang efter opdateringen med den konfiguration, der udrullede den. Kørslen udskriver først de originaler, der bliver, og de forks, der udelades, og `--dry-run` udskriver det samme uden at ændre noget. Forks, der er blevet sikkerhedskopieret indtil da, nævnes i en advarsel med deres id'er, fordi en anden konfiguration kan have en af dem som original. Snapshots, der allerede er gemt, slettes ikke.

Opdater rdc på alle computere, der deler konfigurationen, før du bruger `--include-forks`: rdc 4.0.1 fjerner den indstilling, når den gemmer konfigurationen.

## Tilknyt og udrul

En strategi, der ikke er knyttet til nogen maskine, udrulles aldrig. Tilknytningen ændrer kun den lokale konfiguration, så maskinen er uberørt, indtil der udrulles.

1. Tilknyt: `rdc backup strategy bind hourly-hot --machine server-1`. Fortryd med `unbind`.
2. Forhåndsvis: `rdc backup schedule -m server-1 --dry-run`. Den viser hver strategi som `created`, `updated`, `unchanged` eller `removed`.
3. Udrul: `rdc backup schedule -m server-1`. Kør den igen efter hver ændring af en strategi eller tilknytning. Efter at den sidste strategi er deaktiveret eller frakoblet, fjerner kommandoen timerne fra maskinen. Indtil du kører den, kører de videre. Kommandoen spørger først, fordi det stopper alle planlagte sikkerhedskopieringer dér, og timere fra en anden konfiguration kan se ens ud. Et script bekræfter det med `--adopt-origin`.

Udrulningen rører kun de tidsplaner, hvis indhold er ændret, så en gentagelse gør ingenting. Hvis der kører en sikkerhedskopi for en strategi, der skal ændres, stopper udrulningen med en besked om at annullere den eller angive `--force`, som anvender ændringen, næste gang timeren udløses, uden at afbryde kørslen. `--reset-failed` rydder maskinens registrering af tidligere mislykkede kørsler efter en vellykket udrulning. Den er slået fra som standard, så tidligere fejl forbliver synlige for advarslerne.

Udrulningen sammenligner de nye timere med dem på maskinen. Den nævner hver original, der ville blive sikkerhedskopieret sjældnere, med det længste mellemrum eller antallet af sikkerhedskopier om ugen, før og efter. Flere sikkerhedskopier inden for en time tæller som én. En person får besked, og udrulningen fortsætter, mens en AI-agent bliver afvist. Et tidspunkt, der er sat på selve maskinen med `systemctl edit`, bliver ved med at gælde og sammenlignes ikke.


## Kør, undersøg og annuller

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` starter en sikkerhedskopiering nu, også når der ikke er udrullet timere. `status` viser timere, seneste resultater og én række pr. destination og nævner hvert repository, hvis egen sikkerhedskopiering er stoppet. En fork, som ingen tidsplan dækker, vises som valgfri og regnes ikke for et fund. Udelad strategiens navn for at handle på dem alle.

## Hold store repositories ude af hyppige strategier

Et stort repository, der kan genskabes fuldt ud, eller et, hvis sikkerhedskopiering ville vare længere end intervallet, hører hjemme i en ugentlig strategi via `--include`, for en overskridelse dropper alle timerudløsninger undervejs ([Kolde snapshots](/da/docs/backup-restore-cold)). Det er ofte nok kun at sikkerhedskopiere råkilderne.

## Poolplads og afbrydelser

Hver kørsel arbejder ud fra et øjebliksbillede af datastoren, så dataene er konsistente, mens repositories fortsat skriver. Indtil kørslen slutter, holder det snapshot fast i delte blokke, så sletninger og [trim](/da/docs/repositories-storage#reclaim-space-with-trim) frigør mindre plads. [Rapporten om lagerpladsens tilstand](/da/docs/monitoring#storage-health) viser, hvor meget der holdes fast. Et stop eller en genstart afbryder overførslen, og næste kørsel fortsætter fra de celler, der allerede er gemt.

## Relateret

- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Destinationer for sikkerhedskopier](/da/docs/backup-destinations)
- [Opbevaring og lagerplads](/da/docs/backup-restore-retention)
