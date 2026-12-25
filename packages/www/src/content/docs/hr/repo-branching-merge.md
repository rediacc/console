---
title: "Spajanje i čišćenje commitova"
description: "Spojite jedan fork ili commit u drugi bez mijenjanja aktivnog repozitorija, zatim uklonite nedostupne commitove i provjerite reference."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: hr
sourceHash: "825a40ffd0b50bf9"
---

# Spajanje i čišćenje commitova

`rdc repo merge` unosi izvorni commit ili fork u ciljni radni fork. Rezultat se gradi u kopiji i zatim zamjenjuje cilj, pa prekinuto spajanje ostavlja izvorni cilj netaknutim. `rdc repo gc` i `rdc repo admin fsck` održavaju spremište commitova urednim. Model commitova i grana opisuje stranica [Grananje kao u Gitu](/hr/docs/repo-branching).

## Spajanje

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Opcija | Opis |
|---|---|
| `--from <source>` | Izvorni commit ili fork. Obvezno |
| `--force` | Najprije zaustavlja montirani ili pokrenuti cilj, a zatim spaja. Bez nje se takav cilj odbija |
| `--resolve <ours\|theirs>` | Trosmjerno spajanje po datotekama. Datoteke izmijenjene na objema stranama zadržavaju verziju cilja (`ours`) ili preuzimaju verziju izvora (`theirs`) |
| `--base <guid>` | Zajednički predak za trosmjerno spajanje. Zadano je roditelj izvornog commita ili trenutačni commit cilja |

Bez `--resolve` spajanje preuzima cijelu izvornu sliku, pa cilj postaje izvor. Uz `--resolve` datoteke izmijenjene samo na jednoj strani preuzimaju se s te strane, a za datoteke izmijenjene na objema stranama vrijedi zastavica. Sukobljene se putanje prijavljuju:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Rješavanje sukoba radi s cijelim datotekama. Ne stvara dijelove na razini redaka ni oznake sukoba.

## Uklanjanje nedostupnih commitova

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Commit je dostupan kad do njega kroz lanac roditelja vodi vrh neke grane ili `HEAD`. `gc` ispisuje commitove na stroju do kojih ne vodi nijedna referenca, a briše ih samo uz `--apply`. Montirani commit ili radni fork nikad se ne uklanjaju. Ne uklanjaju se ni podaci koje je promote zamijenio: `gc` te `pre-promote-` unose ispisuje zasebno, a unos koji više nije potreban briše naredba `rdc repo delete <name>:pre-promote-<date>`. Uvijek napišite dio iza dvotočke: bez njega naziv označava samu aplikaciju. Naredba se tada odbija dok konfiguracija sadrži fork te aplikacije, a inače briše aplikaciju.

## Provjera referenci

```bash
rdc repo admin fsck -m server-1
```

`fsck` samo čita. Prijavljuje viseće reference (grana ili `HEAD` koji pokazuje na commit kojeg nema na stroju) i osamljene commitove (commitove do kojih ne vodi nijedna referenca). Ako želite izbrisati osamljene commitove, najprije provjerite pregled koji daje naredba `rdc repo gc -m server-1`, a zatim dodajte `--apply`.

## Povezano

- [Grananje kao u Gitu](/hr/docs/repo-branching)
- [rdc repo diff](/hr/docs/repo-diff)
