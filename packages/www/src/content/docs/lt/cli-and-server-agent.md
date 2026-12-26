---
title: "CLI ir serverio agentas"
description: "Kas veikia darbo kompiuteryje, kas serveryje ir kodėl kasdieniam darbui pakanka rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: lt
sourceHash: "fc35718b4066450d"
---

# CLI ir serverio agentas

Rediacc sudaro dvi dalys. `rdc` CLI veikia darbo kompiuteryje, o Rediacc agentas veikia kiekviename serveryje. Rankomis įdiegiama tik `rdc`. Kiekviena užduotis pradedama iš `rdc`.

| | rdc | Rediacc agentas |
|---|-----|-------|
| **Veikia** | Darbo kompiuteryje | Kiekviename serveryje |
| **Jungiasi per** | SSH | Gauna darbus iš `rdc` |
| **Naudoja** | Visi | Valdomas `rdc`, rankomis nieko valdyti nereikia |
| **Diegimas** | Įdiegiama rankomis | Jį įdiegia ir atnaujina `rdc` |

> Kasdienis darbas vyksta tik per `rdc`.

## Kaip jie veikia kartu

Kiekviena `rdc` komanda atlieka visą darbą iš darbo kompiuterio:

1. Nuskaito vietinę konfigūraciją (`~/.config/rediacc/rediacc.json`)
2. Prisijungia prie serverio per SSH
3. Atnaujina Rediacc agentą serveryje, jei reikia naujesnės versijos
4. Įvykdo operaciją serveryje
5. Grąžina rezultatą į terminalą

Rankinio SSH seanso ir diegimo veiksmo serveryje šioje eigoje nėra.

## Įprastam darbui naudokite `rdc`

Visos įprastos užduotys atliekamos per `rdc` darbo kompiuteryje:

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

Visą eigą rasite puslapyje [Greita pradžia](/lt/docs/quick-start).

Interaktyvų serverio apvalkalą atveria `rdc term connect server-1`. Nedidelis darbui tiesiai serveryje skirtų komandų rinkinys, pavyzdžiui, avariniam atkūrimui, kai darbo kompiuteris negali prisijungti, išvardytas [Serverio žinyne](/lt/docs/server-reference). Joms reikia root teisių (`sudo`).

## Eksperimentinė funkcija: `rdc ops` (vietinės virtualiosios mašinos)

`rdc ops` valdo vietinį virtualiųjų mašinų klasterį darbo kompiuteryje:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Vykdoma per vietinį adapterį.

Šios komandos vykdomos vietoje, ne per SSH. Visą dokumentaciją žr. [Eksperimentinės virtualiosios mašinos](/lt/docs/experimental-vms).

## Pastaba apie Rediaccfile

`Rediaccfile` paleidžia ir sustabdo savo paslaugas su `renet compose -- ...`, Rediacc agento komanda. Rediaccfile funkcijos vykdomos serveryje, kur Rediacc agentas jau įdiegtas, todėl tas pats failas veikia kiekviename įrenginyje.

Darbo kompiuteryje darbo krūvius paleiskite ir sustabdykite su `rdc repo up` ir `rdc repo down`.
