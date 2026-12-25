---
title: "Selitev repozitorija"
description: "Preselite repozitorij v živo na drug stroj z minimalnim nedelovanjem in počistite ostanke po neuspelih operacijah."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: sl
sourceHash: "b5faaa7a5979dccf"
---

# Selitev repozitorija

`rdc repo migrate` preseli repozitorij z enega stroja na drugega, medtem ko ta še teče. Nedelovanje je omejeno na zadnjo sinhronizacijo, običajno od nekaj sekund do nekaj minut, odvisno od hitrosti zapisovanja podatkov.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Kako poteka selitev

1. **Predhodno kopiranje.** Podatki se prenašajo, medtem ko repozitorij še teče na izvoru.
2. **Preklop.** Repozitorij se na izvoru ustavi, zadnji prehod sinhronizira preostale spremembe in repozitorij se zažene na cilju.
3. **Preusmeritev.** Usmerjanje se preklopi na novi stroj in DNS se posodobi, razen če podate `--skip-dns`.

Privzeto se izvorne slike izbrišejo, ko selitev uspe. Če jih želite obdržati, podajte `--keep-source`.

![Selitev repozitorija v živo](/img/repo-migrate-flow.svg)

## Možnosti

| Možnost | Opis |
|---|---|
| `--to <place>` | Ciljni stroj ali gruča |
| `--provision <provider>` | Cilj najprej vzpostavi prek ponudnika v oblaku, na primer `hetzner` ali `linode` |
| `--checkpoint` | S CRIU zajame in obnovi pomnilnik procesov |
| `--bwlimit <limit>` | Omejitev hitrosti prenosa, na primer `12.5M`, `12Mi` ali `100Mbps` |
| `--skip-dns` | Zapisi DNS ostanejo nespremenjeni |
| `--keep-source` | Po uspešni selitvi ohrani izvorne slike |
| `--delta-base <guid>`, `--strategy <strategy>` | Napreden nadzor razlike ob preklopu. Glejte [prenos razlik](/sl/docs/repo-branching-delta) |

## Push ali migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operacija | Kopiranje | Selitev |
| Izvor po tem | Nespremenjen | Odstranjen, razen z `--keep-source` |
| Nedelovanje | Brez | Kratek preklop |
| Posodobitev DNS | Ne | Da, razen z `--skip-dns` |
| Običajna raba | Varnostna kopija, klon za testno okolje | Zamenjava stroja |

## Čiščenje ostankov

Po brisanju repozitorijev ali obnovitvi po neuspelih operacijah lahko ostanejo osirotele priklopne mape in datoteke zaklepov. Najprej si jih oglejte, nato jih odstranite:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Odstranijo se samo viri brez ustrezne slike repozitorija, nepraznih priklopnih map pa se nikoli ne odstrani. Vse možnosti so na strani [Čiščenje](/sl/docs/pruning).

## Povezane strani

- [Repozitoriji](/sl/docs/repositories)
- [Vadnica o selitvi v živo](/sl/docs/tutorial-live-migration)
- [Vodnik za selitev](/sl/docs/migration)
