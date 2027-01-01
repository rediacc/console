---
title: "Slučování a úklid commitů"
description: "Sloučte jeden fork nebo commit do druhého bez zásahu do ostrého repozitáře a potom ukliďte nedosažitelné commity a zkontrolujte reference."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: cs
sourceHash: "825a40ffd0b50bf9"
---

# Slučování a úklid commitů

`rdc repo merge` přenese zdrojový commit nebo fork do cílového pracovního forku. Výsledek se sestaví v kopii, která pak cíl nahradí, takže přerušené sloučení nechá původní cíl beze změny. `rdc repo gc` a `rdc repo admin fsck` udržují úložiště commitů v pořádku. Model commitů a větví popisuje stránka [Větvení jako v Gitu](/cs/docs/repo-branching).

## Sloučení

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Volba | Popis |
|---|---|
| `--from <source>` | Zdrojový commit nebo fork. Povinné |
| `--force` | Nejprve vypne připojený nebo běžící cíl a potom sloučí. Bez této volby je takový cíl odmítnut |
| `--resolve <ours\|theirs>` | Třícestné sloučení po souborech. U souborů změněných na obou stranách se ponechá verze cíle (`ours`), nebo se převezme verze zdroje (`theirs`) |
| `--base <guid>` | Společný předek pro třícestné sloučení. Výchozí je rodič zdrojového commitu nebo aktuální commit cíle |

Bez `--resolve` sloučení převezme celý obraz zdroje, takže se cíl stane zdrojem. S `--resolve` se soubory změněné jen na jedné straně převezmou z této strany a soubory změněné na obou stranách se řídí přepínačem. Konfliktní cesty se vypíší:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Řešení konfliktů pracuje s celými soubory. Nevytváří bloky změn na úrovni řádků ani značky konfliktů.

## Úklid nedosažitelných commitů

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Commit je dosažitelný, když k němu přes řetězec rodičů vede vrchol některé větve nebo `HEAD`. `gc` vypíše commity na stroji, ke kterým nevede žádná reference, a odstraní je jen s `--apply`. Připojený commit ani pracovní fork se nikdy neuklízejí. Neuklízejí se ani data, která nahradilo povýšení (promote): `gc` tyto záznamy `pre-promote-` vypisuje zvlášť a příkaz `rdc repo delete <name>:pre-promote-<date>` odstraní ten, který už není potřeba. Část za dvojtečkou pište vždy: bez ní název znamená samotnou aplikaci. Příkaz je pak odmítnut, dokud konfigurace obsahuje fork aplikace, a jinak aplikaci odstraní.

## Kontrola referencí

```bash
rdc repo admin fsck -m server-1
```

`fsck` jen čte. Hlásí neplatné reference (větev nebo `HEAD` ukazující na commit, který na stroji není) a osiřelé commity (commity, ke kterým nevede žádná reference). Chcete-li smazat osiřelé commity, nejprve si prohlédněte náhled příkazu `rdc repo gc -m server-1` a teprve potom přidejte `--apply`.

## Související

- [Větvení jako v Gitu](/cs/docs/repo-branching)
- [rdc repo diff](/cs/docs/repo-diff)
