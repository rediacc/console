---
title: "Vetvenie ako v Gite"
description: "Pracujte s forkmi ako s commitmi v Gite: zmrazte fork do nemenného commitu, pomenujte vetvy, vytvorte z commitu zapisovateľný fork a prechádzajte históriu."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: sk
sourceHash: "bc3cbc366cf18cbc"
---

# Vetvenie ako v Gite

Rediacc mení okamžité forky na históriu podobnú Gitu. **Commit** je zmrazený fork s nemenným obsahom, ktorý sa odmieta pripojiť. **Vetva** je názov, ktorý ukazuje na commit. `rdc repo checkout` zmení commit späť na zapisovateľný fork a `rdc repo merge` spojí dve línie histórie.

Commity sú na stroji. Lokálna konfigurácia CLI obsahuje názvy vetiev, `HEAD` a reflog, čo je rovnaké rozdelenie, aké robí Git medzi objektmi a referenciami.

## Kedy to použiť

- Zmrazte fork, ktorý stojí za uchovanie, napríklad výsledok behu AI agenta vo forku produkcie, a pomenujte ho.
- Pred rizikovou migráciou urobte commit, aby ste mali bod návratu, ktorý sa nedá zmeniť.
- Porovnajte ľubovoľné dva commity pomocou [`rdc repo diff`](/sk/docs/repo-diff).
- Skontrolovanú prácu zlúčte späť pomocou [`rdc repo merge`](/sk/docs/repo-branching-merge).

Na jednorazovú kópiu stačí obyčajný `rdc repo fork`. Commity sa oplatia, keď má stav zmysel pomenovať alebo preniesť.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Fork musí byť pripojený. Commit zaznamená správu, autora, čas a rodiča a pracovný fork pokračuje bez zmeny. Commit nemenného repozitára sa odmietne: najprv z neho cez checkout vytvorte zapisovateľný fork.

## Vetva

```bash
rdc repo branch my-app:work --branch staging
```

Príkaz len zaznamená názov v lokálnej konfigurácii. Fork potrebuje aspoň jeden commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Prvá forma urobí checkout commitu podľa celého GUID, ktorý vypíše `rdc repo commit`. Skrátený GUID sa nenájde. S prepínačom `--from` je prvý argument názov vetvy na danom pracovnom forku. Checkout je takmer okamžitý pri akejkoľvek veľkosti repozitára.

## Prechádzanie histórie

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` číta reťaz rodičov zaznamenanú pri commite bez toho, aby niečo pripájal, od najnovšieho. Výsledok JSON obsahuje `success`, `start` a pole `entries`. Každá položka má `guid`, `parent`, `immutable` a, ak sú nastavené, `message`, `author` a `committed_at`.

## Nemenné forky

`rdc repo fork --immutable` vytvorí zmrazený fork v jednom kroku, bez samostatného commitu. Hodí sa ako základ, ktorý musí byť na dvoch strojoch rovnaký pre [rozdielový prenos](/sk/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Obmedzenia

- Názvy vetiev, `HEAD` a reflog sú v lokálnej konfigurácii, nie na stroji. Odoslaním commitu sa prenesie commit, nie názov vetvy.
- Commit sa nedá pripojiť. Ak ho chcete spustiť alebo upraviť, urobte checkout.
- História je jedna reťaz rodičov. `log` sa zastaví pri commite, ktorého metadáta na dopytovanom stroji chýbajú.

## Súvisiace

- [Zlúčenie a upratanie commitov](/sk/docs/repo-branching-merge)
- [Rozdielový push a pull](/sk/docs/repo-branching-delta)
- [rdc repo diff](/sk/docs/repo-diff)
- [Repozitáre](/sk/docs/repositories)
- [Tutoriál o vetvení](/sk/docs/tutorial-branching)
