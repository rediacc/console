---
title: "Flet commits, og ryd op i dem"
description: "Flet en fork eller et commit ind i en anden uden at ændre et kørende repository, fjern derefter commits, der ikke kan nås, og kontrollér refs."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: da
sourceHash: "825a40ffd0b50bf9"
---

# Flet commits, og ryd op i dem

`rdc repo merge` henter en kildecommit eller kildefork ind i en arbejdsfork, der er målet. Resultatet bygges i en kopi og byttes derefter ind, så en afbrudt fletning efterlader det oprindelige mål intakt. `rdc repo gc` og `rdc repo admin fsck` holder commitlageret i orden. Modellen bag commits og branches er beskrevet i [Git-lignende branching](/da/docs/repo-branching).

## Flet

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Mulighed | Beskrivelse |
|---|---|
| `--from <source>` | Kildecommit eller kildefork. Påkrævet |
| `--force` | Luk først et monteret eller kørende mål ned, og flet derefter. Uden den afvises et sådant mål |
| `--resolve <ours\|theirs>` | Trevejsfletning fil for fil. Filer, der er ændret på begge sider, beholder målets version (`ours`) eller overtager kildens (`theirs`) |
| `--base <guid>` | Fælles forfader til trevejsfletningen. Standard er kildecommittens forælder eller målets aktuelle commit |

Uden `--resolve` tager fletningen hele kildens image, så målet bliver til kilden. Med `--resolve` tages filer, der kun er ændret på den ene side, fra den side, og filer, der er ændret på begge sider, følger flaget. Stier med konflikter meldes:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Konflikter løses for hele filer. Der frembringes hverken ændringsblokke på linjeniveau eller konfliktmarkører.

## Fjern commits, der ikke kan nås

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Et commit kan nås, når spidsen af en branch eller `HEAD` fører til den gennem kæden af forældre. `gc` viser de commits på maskinen, som ingen ref når, og sletter dem kun med `--apply`. En monteret commit eller en arbejdsfork bliver aldrig fjernet. Det samme gælder de data, som en forfremmelse (promote) har erstattet: `gc` viser disse `pre-promote-`-poster på en separat liste, og `rdc repo delete <name>:pre-promote-<date>` sletter en, som der ikke længere er brug for. Skriv altid delen efter kolonet: uden den betyder navnet selve appen. Kommandoen bliver da afvist, så længe konfigurationen indeholder en fork af appen, og ellers sletter den appen.

## Kontrollér refs

```bash
rdc repo admin fsck -m server-1
```

`fsck` læser kun. Den melder refs uden mål (en branch eller `HEAD`, der peger på et commit, som ikke findes på maskinen) og forældreløse commits (commits, som ingen ref når). Vil du slette forældreløse commits, så se først forhåndsvisningen fra `rdc repo gc -m server-1`, og tilføj derefter `--apply`.

## Relateret

- [Git-lignende branching](/da/docs/repo-branching)
- [rdc repo diff](/da/docs/repo-diff)
