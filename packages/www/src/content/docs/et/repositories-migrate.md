---
title: "Hoidla migreerimine"
description: "Migreeri hoidla töötavalt teise masinasse minimaalse seisakuga ja puhasta ebaõnnestunud toimingute jäägid."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: et
sourceHash: "b5faaa7a5979dccf"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Hoidla migreerimine

`rdc repo migrate` liigutab hoidla ühest masinast teise, kuni see töötab edasi. Seisak piirdub viimase sünkroonimisega, tavaliselt sekundid kuni paar minutit, sõltuvalt andmete kirjutamise kiirusest.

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
| `--checkpoint` | Jäädvusta ja taasta protsessi mälu CRIU-ga |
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
