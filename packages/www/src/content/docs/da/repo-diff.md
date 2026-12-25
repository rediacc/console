---
title: "rdc repo diff"
description: "Vis en diff i git-stil på filniveau mellem to forkede repositories uden at montere eller gennemgå begge træer manuelt."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: da
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` viser de filer, der er ændret mellem to beslægtede repositories: en fork og dens overordnede repository, eller to vilkårlige repositories, der er forket fra en fælles forfader. Kommandoen læser kun. Den kører på maskinen, og tiden afhænger af mængden af ændrede data og ikke af repositoryets størrelse, så et repository på 1 GB og et på 100 GB med de samme ændringer tager lige lang tid.

## Hvornår den skal bruges

- Se, hvilke filer en AI-agent har rørt i en fork af produktionen, før ændringen flettes tilbage.
- Kontrollér efter en gendannelse, at det forventede filsæt er kommet tilbage, og at intet andet har ændret sig.
- Undersøg, hvor meget en langlivet fork efterhånden afviger.

Begge sider skal have en fælles forfader, så repositories uden slægtskab kan ikke sammenlignes.

## Kør en diff

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Den positionelle reference er målet (den nye side). `--base` er den gamle side og er som standard det overordnede repository, der er registreret i den lokale konfiguration.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` betyder tilføjet, `M` ændret, `D` slettet og `R` omdøbt.

## Valgmuligheder

| Valgmulighed | Beskrivelse |
|---|---|
| `--base <ref>` | Det repository, der sammenlignes med |
| `--name-only` | Én sti pr. linje uden statusbogstav |
| `--stat` | Ændring i bytes og blokke pr. fil med en total |
| `--content [path]` | Unified diff af én tekstfil. Binære filer melder `Binary files differ` |
| `--fast` | Spring bekræftelsen af indholdet over. Hurtigere, men en fil kan fejlagtigt blive meldt som ændret |
| `-o json` | Struktureret output til scripts og agenter |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON-output

Resultatet ligger i `data` i standardkonvolutten ([Reference for JSON-output](/da/docs/ai-agents-json-output)): antallene `added`, `modified`, `deleted` og `renamed`, `total_bytes_changed` og et `entries`-array. Fremdriften sendes til stderr, så stdout forbliver ren til `jq`.

| Felt i posten | Beskrivelse |
|---|---|
| `status` | `A`, `M`, `D` eller `R` |
| `path`, `old_path` | Stien på målsiden. `old_path` findes ved omdøbninger |
| `type` | `file`, `dir`, `symlink` eller `other` |
| `old_size`, `size` | Størrelsen i bytes på hver side |
| `bytes_changed`, `blocks_changed` | Mængden af ændrede data, rundet op til hele blokke |
| `content_changed` | Om indholdet er ændret, ikke kun metadata |
| `mode_changed`, `uid_changed`, `gid_changed` | Ændringer i metadata, med den gamle og nye værdi angivet, når feltet er true |
| `old_target`, `new_target` | Målene for symlinks, ved ændrede symlinks |

## Begrænsninger

- En omdøbning opdages kun, når den samme fil bevarer sin identitet. Sletning og genoprettelse vises som en sletning plus en tilføjelse.
- `--content` håndterer kun tekstfiler.
- Et stærkt fragmenteret filsystem forlænger kørslen, også når kun få bytes er ændret.

## Relateret

- [Git-lignende branching](/da/docs/repo-branching)
- [Repositories](/da/docs/repositories)
- [Git diff til krypterede diskimages](/da/blog/git-diff-for-encrypted-disk-images)
