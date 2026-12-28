---
title: "Repozitáře"
description: "Vytváření, připojování, výpis, forkování a odstraňování šifrovaných repozitářů na vzdálených strojích."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: cs
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repozitáře

Repozitář je šifrovaná, izolovaná jednotka na vzdáleném stroji s vlastním klíčem, který je uložený v konfiguraci zákazníka. Po připojení poskytuje izolovaný souborový systém pro data aplikace, vyhrazeného démona Dockeru odděleného od démona hostitele a soukromý síťový rozsah s vlastní adresou pro každou službu.

## Vytvoření repozitáře

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` a `--size` (například `5G` nebo `50G`) jsou povinné. Příkaz vygeneruje hodnoty repozitáře, mimo jiné:

- **GUID repozitáře**: identifikuje repozitář na stroji.
- **Klíč disku**: heslová fráze, která otevírá disk repozitáře a jeho zálohy. Je uložený v konfiguraci zákazníka, v poli `credential`, a na stroji se neukládá.

> **Klíč disku bezpečně uschovejte.** Po jeho ztrátě nelze data obnovit.

## Připojení a odpojení

Připojení je součástí nasazení: `rdc repo up` repozitář dešifruje, připojí a pak spustí jeho Rediaccfile. Samostatný příkaz pro připojení neexistuje.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` se v této verzi nepřijímá. Aplikace se spustí ze svého disku. Spouštění a zastavování popisují [Služby](/cs/docs/services).

## Kontrola stavu a výpis

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Výpis obsahuje sloupec `Type`:

| Typ | Význam |
|---|---|
| `grand` | Repozitář nejvyšší úrovně |
| `fork` | Fork jiného repozitáře |
| `unknown` | CLI nedokáže repozitář zařadit, obvykle pozůstatek přerušené operace |

Neznámé položky uklidíte pomocí [`rdc machine prune --prune-unknown`](/cs/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Fork je nový, nezávislý repozitář s vlastním GUID a vlastním síťovým rozsahem. Nezměněná data sdílí s původním repozitářem, takže je připravený během sekund bez ohledu na velikost a další místo na disku zabírá jen v rozsahu změn.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Fork začíná s klíčem disku a daty původního repozitáře, včetně přihlašovacích údajů uložených v souborech. Viz [Co Rediacc neizoluje](/cs/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Tajné údaje, přidělení GPU a přidělená oprávnění se nekopírují. Fork začíná bez nich. Viz [Tajné údaje](/cs/docs/repositories-secrets).
- S `--no-wait` příkaz skončí, jakmile kontejnery nastartují. Průběh sledujte pomocí `rdc machine status <machine> --containers`.

Zmrazení, pojmenování a slučování forků jako commitů v gitu popisuje [Větvení jako v Gitu](/cs/docs/repo-branching).

## Oprava vlastnictví

Soubory nahrané z pracovní stanice si ponechávají vlastnictví místního uživatele. Předejte je univerzálnímu uživateli `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` nastaví jiného vlastníka. `--root-owned` předá tomuto vlastníkovi soubory vlastněné rootem, `--dry-run` ukáže náhled a `--undo` změnu vrátí. Kdy to použít, ukazuje [Průvodce migrací](/cs/docs/migration).

## Kontrola a použití šablony

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` kontroluje integritu souborového systému. `template list` zobrazí dostupné šablony.

## Odstranění

```bash
rdc repo delete my-app
```

Aplikace se zastaví a její stroj uchovává disk nejméně 7 dní. Do té doby se dá obnovit se svými daty, tajnými údaji a cloudovými zálohami:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Fork se odstraní ihned a jeho data nelze obnovit. Ihned může člověk odstranit také aplikaci, pomocí `--now` u terminálu. AI agent to nemůže.

Přidáním `--dry-run` zobrazíte náhled. S `--now` přidejte `--purge-backups`, aby se její cloudové zálohy odstranily po uplynutí [čekací doby před odstraněním](/cs/docs/backup-restore-retention#delayed-destruction), ve výchozím nastavení 7 dnů, místo aby se čekalo, až vyprší.

## Související

- [Úložiště a velikost](/cs/docs/repositories-storage): změna velikosti, trim a automatické zvětšování
- [Limity prostředků](/cs/docs/repositories-limits): paměť, CPU, I/O a RAM svazek
- [Tajné údaje](/cs/docs/repositories-secrets): přihlašovací údaje při nasazení
- [Migrace repozitáře](/cs/docs/repositories-migrate): průběh přesunu a úklid
- [Služby](/cs/docs/services)
