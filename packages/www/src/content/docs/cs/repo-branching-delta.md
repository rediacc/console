---
title: "Delta push a pull"
description: "Přenášejte mezi stroji jen změněné bloky repozitáře s využitím neměnného základu, který je na obou stranách."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: cs
sourceHash: "d8c930220364651e"
---

# Delta push a pull

Když je na dvou strojích stejný neměnný základ, příkazy `rdc repo push` a `rdc repo pull` přenášejí jen změněné bloky místo celého zašifrovaného obrazu. Repozitář o velikosti 1 GB s několika změněnými bloky se přenese v řádu megabajtů.

## Automatická delta

V běžném případě není potřeba žádný přepínač. Po úplném push si CLI nechá odeslaný obraz na obou strojích jako neměnný základ a zaznamená ho. Další push téhož repozitáře už pošle jen deltu.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Úplný opakovaný push existujícího forku vyžaduje `--force`, protože nahradí celý obraz.

## Pevně určený základ

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` určuje neměnný commit, který existuje na obou strojích. Na obou stranách musí být identický, což commit nebo fork s `--immutable` zaručuje.
- `--strategy <auto|physical|shared>` určuje, jak se zjišťují změněné bloky. `auto` je správná volba téměř vždy.
- `pull --force` přepíše existující místní repozitář.

## Omezení

- Delta přenos funguje jen mezi stroji. Push do cloudového objektového úložiště vždy posílá celý obraz.
- Základ musí být na obou strojích a bajt po bajtu stejný.

Celý postup na příkladu ukazuje [tutoriál delta přenosu](/cs/docs/tutorial-delta-transfer).

## Související

- [Větvení jako v Gitu](/cs/docs/repo-branching)
- [Migrace repozitáře](/cs/docs/repositories-migrate)
