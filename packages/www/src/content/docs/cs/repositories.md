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
sourceHash: "25834c9293c1dd8c"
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

`rdc repo down --checkpoint` před odpojením uloží běžící stav kontejnerů se štítkem `rediacc.checkpoint=true`. Spouštění a zastavování popisují [Služby](/cs/docs/services).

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
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` kontroluje integritu souborového systému. `template list` zobrazí dostupné šablony.

## Odstranění

```bash
rdc repo delete my-app
```

Odstraněním se repozitář a jeho data zničí a nelze to vrátit. Položka konfigurace forku se archivuje a lze ji obnovit pomocí `rdc repo admin archive restore`. U repozitáře typu grand archivuje položku také `--archive-config`. Přidáním `--dry-run` zobrazíte náhled a s `--purge-backups` se jeho cloudové zálohy odstraní po uplynutí [čekací doby před odstraněním](/cs/docs/backup-restore-retention#delayed-destruction), ve výchozím nastavení 7 dnů, místo aby se čekalo, až vyprší.

## Související

- [Úložiště a velikost](/cs/docs/repositories-storage): změna velikosti, trim a automatické zvětšování
- [Limity prostředků](/cs/docs/repositories-limits): paměť, CPU, I/O a RAM svazek
- [Tajné údaje](/cs/docs/repositories-secrets): přihlašovací údaje při nasazení
- [Migrace repozitáře](/cs/docs/repositories-migrate): živá migrace a úklid
- [Služby](/cs/docs/services)
