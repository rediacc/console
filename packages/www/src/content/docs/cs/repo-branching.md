---
title: "Větvení jako v Gitu"
description: "Zacházejte s forky jako s commity v Gitu: zmrazte fork do neměnného commitu, pojmenovávejte větve, vytvářejte z commitů zapisovatelné forky a procházejte historii."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: cs
sourceHash: "bc3cbc366cf18cbc"
---

# Větvení jako v Gitu

Rediacc mění okamžité forky v historii podobnou Gitu. **Commit** je zmrazený fork, jehož obsah se nezmění ani o bajt a který nelze připojit. **Větev** je název, který ukazuje na commit. `rdc repo checkout` změní commit zpět v zapisovatelný fork a `rdc repo merge` spojí dvě linie historie.

Commity drží stroj. Místní konfigurace CLI drží názvy větví, `HEAD` a reflog, což je stejné rozdělení, jaké Git dělá mezi objekty a referencemi.

## Kdy to použít

- Zmrazte fork, který stojí za uchování, například výsledek běhu AI agenta ve forku produkce, a pojmenujte ho.
- Před riskantní migrací udělejte commit, abyste měli bod pro návrat, který se nemůže změnit.
- Porovnejte libovolné dva commity pomocí [`rdc repo diff`](/cs/docs/repo-diff).
- Zkontrolovanou práci sloučíte zpět pomocí [`rdc repo merge`](/cs/docs/repo-branching-merge).

Pro kopii na jedno použití stačí obyčejný `rdc repo fork`. Commity se vyplatí, když stav stojí za pojmenování nebo předání dál.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Fork musí být připojený. Commit zaznamená zprávu, autora, čas a rodiče a pracovní fork pokračuje beze změny. Commit neměnného repozitáře je odmítnut: nejprve z něj udělejte checkout do zapisovatelného forku.

## Větev

```bash
rdc repo branch my-app:work --branch staging
```

Tím se jen zaznamená název v místní konfiguraci. Fork potřebuje alespoň jeden commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

První tvar provede checkout commitu podle jeho celého GUID, který vypíše `rdc repo commit`. Zkrácený GUID se nenajde. S `--from` je prvním argumentem název větve na daném pracovním forku. Checkout je téměř okamžitý při jakékoli velikosti repozitáře.

## Procházení historie

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` čte řetězec rodičů zaznamenaný v době commitu, od nejnovějšího, a nic přitom nepřipojuje. Výsledek ve formátu JSON obsahuje `success`, `start` a pole `entries`. Každý záznam má `guid`, `parent`, `immutable` a, pokud jsou nastaveny, `message`, `author` a `committed_at`.

## Neměnné forky

`rdc repo fork --immutable` vytvoří zmrazený fork v jednom kroku, bez samostatného commitu. Hodí se jako základ, který musí být na dvou strojích identický pro [delta přenos](/cs/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Omezení

- Názvy větví, `HEAD` a reflog jsou v místní konfiguraci, ne na stroji. Odesláním commitu se přenese commit, ne název větve.
- Commit nelze připojit. Chcete-li ho spustit nebo upravit, udělejte checkout.
- Historie je jediný řetězec rodičů. `log` se zastaví u commitu, jehož metadata na dotazovaném stroji chybějí.

## Související

- [Slučování a úklid commitů](/cs/docs/repo-branching-merge)
- [Delta push a pull](/cs/docs/repo-branching-delta)
- [rdc repo diff](/cs/docs/repo-diff)
- [Repozitáře](/cs/docs/repositories)
- [Tutoriál k větvení](/cs/docs/tutorial-branching)
