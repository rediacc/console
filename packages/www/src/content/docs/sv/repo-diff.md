---
title: "rdc repo diff"
description: "Visa en diff på filnivå i git-stil mellan två forkade repositoryn utan att montera eller gå igenom båda träden för hand."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: sv
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` listar de filer som har ändrats mellan två besläktade repositoryn: en fork och dess original, eller två repositoryn som har forkats från en gemensam förfader. Kommandot läser bara. Det körs på maskinen, och kostnaden följer mängden ändrade data snarare än repositoryts storlek, så ett repository på 1 GB och ett på 100 GB med samma ändringar tar lika lång tid.

## När du ska använda det

- Se vilka filer en AI-agent har rört i en fork av produktionen innan du för tillbaka ändringen.
- Bekräfta efter en återställning att den väntade uppsättningen filer kom tillbaka och att inget annat har ändrats.
- Granska den samlade avvikelsen för en långlivad fork.

Båda sidorna måste ha en gemensam förfader i forkkedjan, så obesläktade repositoryn kan inte jämföras.

## Kör en diff

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Positionsargumentet är målet (den nya sidan). `--base` är den gamla sidan och är som standard det original som är registrerat i den lokala konfigurationen.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` betyder tillagd, `M` ändrad, `D` borttagen och `R` namnbytt.

## Alternativ

| Alternativ | Beskrivning |
|---|---|
| `--base <ref>` | Repository att jämföra med |
| `--name-only` | En sökväg per rad, utan statusbokstav |
| `--stat` | Ändringar i byte och block per fil, med en summa |
| `--content [path]` | Unified diff för en textfil. Binära filer rapporteras som `Binary files differ` |
| `--fast` | Hoppa över bekräftelsen av innehållet. Snabbare, men en fil kan felaktigt rapporteras som ändrad |
| `-o json` | Strukturerade utdata för skript och agenter |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON-utdata

Resultatet finns i `data` i det vanliga höljet ([Referens för JSON-utdata](/sv/docs/ai-agents-json-output)): antalen `added`, `modified`, `deleted` och `renamed`, `total_bytes_changed` och en `entries`-matris. Förloppet skrivs till stderr, så stdout hålls ren för `jq`.

| Fält i posten | Beskrivning |
|---|---|
| `status` | `A`, `M`, `D` eller `R` |
| `path`, `old_path` | Sökväg på målsidan. `old_path` visas vid namnbyten |
| `type` | `file`, `dir`, `symlink` eller `other` |
| `old_size`, `size` | Storlek i byte på varje sida |
| `bytes_changed`, `blocks_changed` | Mängden ändrade data, avrundad uppåt till hela block |
| `content_changed` | Om innehållet har ändrats, inte bara metadata |
| `mode_changed`, `uid_changed`, `gid_changed` | Ändringar i metadata, med det gamla och nya värdet bredvid när de är sanna |
| `old_target`, `new_target` | Målen för symboliska länkar, när länkarna har ändrats |

## Begränsningar

- Ett namnbyte upptäcks bara när samma fil behåller sin identitet. Att ta bort och skapa på nytt visas som en borttagning plus ett tillägg.
- `--content` hanterar bara textfiler.
- Ett kraftigt fragmenterat filsystem gör att körningen tar längre tid även när få byte har ändrats.

## Relaterat

- [Git-liknande förgrening](/sv/docs/repo-branching)
- [Repositoryn](/sv/docs/repositories)
- [Git diff för krypterade diskavbildningar](/sv/blog/git-diff-for-encrypted-disk-images)
