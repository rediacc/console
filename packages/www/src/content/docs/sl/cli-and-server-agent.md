---
title: "CLI in agent na strežniku"
description: "Kaj teče na delovni postaji, kaj na strežniku in zakaj za vsakdanje delo zadošča samo rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: sl
sourceHash: "fc35718b4066450d"
---

# CLI in agent na strežniku

Rediacc ima dva dela. CLI `rdc` teče na delovni postaji, agent Rediacc pa na vsakem strežniku. Ročno se namesti samo `rdc`. Vsako opravilo začnete z `rdc`.

| | rdc | Agent Rediacc |
|---|-----|-------|
| **Teče na** | Delovni postaji | Vsakem strežniku |
| **Povezava prek** | SSH | Delo prejema od `rdc` |
| **Uporabljajo ga** | Vsi | Upravlja ga `rdc`, ročno ni treba narediti nič |
| **Namestitev** | Namesti se ročno | Namesti in posodablja ga `rdc` |

> Vsakdanje delo v celoti poteka v `rdc`.

## Kako delujeta skupaj

Vsak ukaz `rdc` opravi celotno delo z delovne postaje:

1. Prebere lokalno konfiguracijo (`~/.config/rediacc/rediacc.json`)
2. Poveže se s strežnikom prek SSH
3. Posodobi agenta Rediacc na strežniku, če je potrebna novejša različica
4. Izvede operacijo na strežniku
5. Vrne rezultat v terminal

V postopku ni ročne seje SSH niti koraka za namestitev na strežniku.

## Za običajno delo uporabljajte `rdc`

Vsa pogosta opravila potekajo prek `rdc` na delovni postaji:

```bash
# Nastavi nov strežnik
rdc machine setup server-1

# Ustvari in zažene repozitorij
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Ustavi repozitorij
rdc repo down my-app

# Preveri stanje stroja
rdc machine health server-1
```

Celoten potek je opisan na strani [Hitri začetek](/sl/docs/quick-start).

Interaktivno lupino na strežniku odprete z `rdc term connect server-1`. Majhen nabor ukazov za delo neposredno na strežniku, na primer za nujno obnovitev, kadar se delovna postaja ne more povezati, je naveden na strani [Strežniška referenca](/sl/docs/server-reference). Zahtevajo pravice root (`sudo`).

## Poskusno: `rdc ops` (lokalni virtualni stroji)

`rdc ops` upravlja lokalno gručo virtualnih strojev na delovni postaji:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Teče prek lokalnega vmesnika.

Ti ukazi tečejo lokalno, ne prek SSH. Celotna dokumentacija je na strani [Poskusni virtualni stroji](/sl/docs/experimental-vms).

## Opomba o Rediaccfile

`Rediaccfile` svoje storitve zažene in ustavi z `renet compose -- ...`, ukazom agenta Rediacc. Funkcije v Rediaccfile tečejo na strežniku, kjer je agent že nameščen, zato ista datoteka deluje na vsakem stroju.

Z delovne postaje delovne obremenitve zaženite in ustavite z `rdc repo up` in `rdc repo down`.
