---
title: "Hoidla migreerimine"
description: "Tõsta hoidla lühikese seisakuga teise masinasse ja puhasta ebaõnnestunud toimingute jäägid."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: et
sourceHash: "43077971f9f377e3"
sourceCommit: "56c804ff06f0195b2f8e3d6748a08b1097e9fdf1"
---

# Hoidla migreerimine

`rdc repo migrate` liigutab hoidla ühest masinast teise. Esimene koopia tehakse siis, kui rakendus töötab. Seejärel rakendus peatub, järgnevad vahepealsed muudatused ja rakendus käivitub uues masinas. Seisak on rakenduse sulgemine, see viimane koopia ja käivitumine uues masinas, tavaliselt mõnest sekundist mõne minutini.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Kuidas migratsioon kulgeb

1. **Eelkopeerimine.** Andmeid kantakse üle, kuni hoidla töötab allikas edasi.
2. **Ümberlülitus.** Hoidla peatub allikas, viimane läbimine sünkroonib ülejäänud muudatused ja hoidla käivitub sihtmärgis.
3. **Vahetus.** Marsruutimine osutab uuele masinale ja DNS uuendatakse, kui pole antud lippu `--skip-dns`.

Vaikimisi kustutatakse allika tõmmised pärast edukat liigutamist. Nende säilitamiseks lisa `--keep-source`.

![Hoidla reaalajas migratsioon](/img/repo-migrate-flow.svg)

## Valikud

| Valik | Kirjeldus |
|---|---|
| `--to <place>` | Sihtmasin või klaster |
| `--provision <provider>` | Loo sihtmärk esmalt pilveteenuse pakkuja kaudu, näiteks `hetzner` või `linode` |
| `--checkpoint` | Praegu seda vastu ei võeta. Rakendus käivitub sihtmasinas puhtalt oma kettalt |
| `--bwlimit <limit>` | Ülekande ülempiir, näiteks `12.5M`, `12Mi` või `100Mbps` |
| `--skip-dns` | Jäta DNS-kirjed muutmata |
| `--keep-source` | Säilita allika tõmmised pärast edukat liigutamist |
| `--delta-base <guid>`, `--strategy <strategy>` | Ümberlülituse deltaülekande täpsem juhtimine. Vaata [deltaülekannet](/et/docs/repo-branching-delta) |

## Push või migreerimine

| | `repo push` | `repo migrate` |
|---|---|---|
| Toiming | Kopeerimine | Liigutamine |
| Allikas pärast | Muutumatu | Eemaldatud, kui pole `--keep-source` |
| Seisak | Puudub | Lühike ümberlülitus |
| DNS-i uuendus | Ei | Jah, kui pole `--skip-dns` |
| Tüüpiline kasutus | Varukoopia, vahekeskkonna koopia | Masina asendamine |

## Jääkide puhastamine

Hoidlate kustutamise või ebaõnnestunud toimingutest taastumise järel võivad alles jääda orvuks jäänud haakekataloogid ja lukufailid. Vaata eelvaates ja seejärel eemalda need:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Eemaldatakse ainult ressursid, millel pole vastavat hoidla tõmmist, ja mittetühje haakekatalooge ei eemaldata kunagi. Kõik valikud vaata [Puhastamine](/et/docs/pruning).

## Seotud

- [Repositooriumid](/et/docs/repositories)
- [Reaalajas migratsiooni õpetus](/et/docs/tutorial-live-migration)
- [Migratsioonijuhend](/et/docs/migration)
