---
title: "CLI i agent na poslužitelju"
description: "Što radi na radnoj stanici, što na poslužitelju i zašto je za svakodnevni rad potreban samo rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: hr
sourceHash: "fc35718b4066450d"
---

# CLI i agent na poslužitelju

Rediacc ima dva dijela. CLI `rdc` radi na radnoj stanici, a Rediacc agent radi na svakom poslužitelju. Ručno se instalira samo `rdc`. Svaki se zadatak pokreće iz `rdc`.

| | rdc | Rediacc agent |
|---|-----|-------|
| **Radi na** | Radnoj stanici | Svakom poslužitelju |
| **Povezuje se putem** | SSH-a | Prima posao od naredbe `rdc` |
| **Koriste ga** | Svi | Njime upravlja `rdc`, ništa se ne radi ručno |
| **Instalacija** | Instalira se ručno | `rdc` ga instalira i održava ažurnim |

> Svakodnevni rad u potpunosti se odvija u `rdc`.

## Kako rade zajedno

Svaka naredba `rdc` obavlja cijeli posao s radne stanice:

1. Čita lokalnu konfiguraciju (`~/.config/rediacc/rediacc.json`)
2. Povezuje se s poslužiteljem putem SSH-a
3. Ažurira Rediacc agenta na poslužitelju ako je potrebna novija verzija
4. Izvodi operaciju na poslužitelju
5. Vraća rezultat u terminal

U tijeku rada nema ručne SSH sesije ni instalacije na strani poslužitelja.

## Za uobičajen rad koristite `rdc`

Svi uobičajeni zadaci obavljaju se putem `rdc` na radnoj stanici:

```bash
# Set up a new server
rdc machine setup server-1

# Create and start a repository
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Stop a repository
rdc repo down my-app

# Check machine health
rdc machine health server-1
```

Cijeli postupak opisan je na stranici [Brzi početak](/hr/docs/quick-start).

Interaktivnu ljusku na poslužitelju otvara naredba `rdc term connect server-1`. Mali skup naredbi za izravan rad na poslužitelju, primjerice za hitni oporavak kada se radna stanica ne može povezati, naveden je na stranici [Referenca za poslužitelj](/hr/docs/server-reference). Za njih su potrebne root ovlasti (`sudo`).

## Eksperimentalno: `rdc ops` (lokalni virtualni strojevi)

`rdc ops` upravlja lokalnim klasterom virtualnih strojeva na radnoj stanici:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Izvodi se putem lokalnog adaptera.

Te se naredbe izvode lokalno, a ne putem SSH-a. Cijela dokumentacija nalazi se na stranici [Eksperimentalni virtualni strojevi](/hr/docs/experimental-vms).

## Napomena o datoteci Rediaccfile

`Rediaccfile` pokreće i zaustavlja svoje usluge pomoću `renet compose -- ...`, naredbe Rediacc agenta. Funkcije iz datoteke Rediaccfile izvode se na poslužitelju, gdje je Rediacc agent već instaliran, pa ista datoteka radi na svakom stroju.

S radne stanice radna opterećenja pokrećite i zaustavljajte naredbama `rdc repo up` i `rdc repo down`.
