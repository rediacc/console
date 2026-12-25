---
title: "Premještanje repozitorija"
description: "Premjestite repozitorij na drugi stroj tijekom rada uz minimalan zastoj i očistite ostatke nakon neuspjelih operacija."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: hr
sourceHash: "b5faaa7a5979dccf"
---

# Premještanje repozitorija

`rdc repo migrate` premješta repozitorij s jednog stroja na drugi dok on i dalje radi. Zastoj je ograničen na posljednju sinkronizaciju, obično od nekoliko sekundi do nekoliko minuta, ovisno o tome koliko se brzo zapisuju podaci.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Kako teče premještanje

1. **Prethodno kopiranje.** Podaci se prenose dok repozitorij i dalje radi na izvoru.
2. **Prebacivanje.** Repozitorij se zaustavlja na izvoru, posljednji prolaz sinkronizira preostale promjene i repozitorij se pokreće na cilju.
3. **Preusmjeravanje.** Usmjeravanje pokazuje na novi stroj i DNS se ažurira, osim ako je naveden `--skip-dns`.

Izvorne slike zadano se brišu nakon uspješnog premještanja. Proslijedite `--keep-source` kako biste ih zadržali.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opcije

| Opcija | Opis |
|---|---|
| `--to <place>` | Odredišni stroj ili klaster |
| `--provision <provider>` | Najprije priprema cilj kod pružatelja usluga u oblaku, na primjer `hetzner` ili `linode` |
| `--checkpoint` | Snima i obnavlja memoriju procesa alatom CRIU |
| `--bwlimit <limit>` | Ograničenje prijenosa, na primjer `12.5M`, `12Mi` ili `100Mbps` |
| `--skip-dns` | Ostavlja DNS zapise nepromijenjenima |
| `--keep-source` | Zadržava izvorne slike nakon uspješnog premještanja |
| `--delta-base <guid>`, `--strategy <strategy>` | Napredno upravljanje prijenosom razlika pri prebacivanju. Pogledajte [prijenos razlika](/hr/docs/repo-branching-delta) |

## Push ili migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operacija | Kopiranje | Premještanje |
| Izvor nakon toga | Nepromijenjen | Uklonjen, osim uz `--keep-source` |
| Zastoj | Nema | Kratko prebacivanje |
| Ažuriranje DNS-a | Ne | Da, osim uz `--skip-dns` |
| Uobičajena namjena | Sigurnosna kopija, probni klon | Zamjena stroja |

## Čišćenje ostataka

Nakon brisanja repozitorija ili oporavka od neuspjelih operacija mogu ostati napušteni direktoriji montiranja i datoteke zaključavanja. Najprije ih pregledajte, a zatim uklonite:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Uklanjaju se samo resursi bez odgovarajuće slike repozitorija, a direktoriji montiranja koji nisu prazni nikada se ne uklanjaju. Sve opcije pogledajte na stranici [Čišćenje](/hr/docs/pruning).

## Povezano

- [Repozitoriji](/hr/docs/repositories)
- [Vodič: migracija uživo](/hr/docs/tutorial-live-migration)
- [Vodič za migraciju](/hr/docs/migration)
