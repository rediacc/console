---
title: "Rettigheder og capabilities"
description: "Hvad funktionerne i en Rediaccfile må, hvordan en operatør giver flere rettigheder, og hvilke capability-labels containere kan bede om."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: da
sourceHash: "cdaecf96720e54a1"
---

# Rettigheder og capabilities

`up()` og `down()` kører som den universelle bruger (`rediacc`), ikke som root, i en sandbox, der begrænser, hvor de kan læse og skrive. Miljøet er bygget til funktionen: variablerne i [Tjenester](/da/docs/services), repositoryets `REDIACC_SECRET_*`-værdier og en minimal `PATH`. `sudo` er aldrig tilgængelig. En maskine, hvis kerne mangler sandboxen, afviser `up()` og `down()` i stedet for at køre dem uden begrænsning.

## Hvad fejler, og hvordan løser du det

Når en linje kræver mere end standarden, fejler den med sandboxens fejl. Journalen og CLI'en viser den pågældende linje i Rediaccfile sammen med kommandoen til at give rettigheden.

| En Rediaccfile gør | Den ser | Løsning |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Fjern `sudo`. Trinnet kræver enten ikke root eller kræver en tildelt rettighed |
| `chown` eller `rm -rf` på en mappe, som en container ejer | `Operation not permitted` | Kør trinnet som root i en engangscontainer: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Skriver `.env` eller andre filer i monteringen | Virker, filerne tilhører den universelle bruger | Ingen |
| Læser en beskyttet systemsti eller en blokenhed | `Permission denied` | Bed en operatør om adgang til stien |
| Læser en filhemmelighed direkte | `Permission denied` | Brug compose `secrets:` eller en hemmelighed i env-tilstand |
| `nvidia-smi` uden adgang til enheden | Enheden mangler | Giv adgang til enheden, se [GPU'er](/da/docs/gpu) |
| `sysctl -w` | `Permission denied` | Sæt værdien én gang på maskinen som administrator |

## Giv flere rettigheder

Kun en operatør giver adgang, og det sker uden for repositoryet:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` tilføjer én sti, skrivebeskyttet, medmindre `:rw` angives. Maskinen afviser en sti, der giver adgang til et andet repository, datastoren eller Rediaccs egen konfiguration.
- `--root` kører funktionerne som root uden at rettighederne sænkes. En kold sikkerhedskopiering afviser et sådant repository.
- En agent kan ikke give `--root`, medmindre operatøren har sat `REDIACC_ALLOW_GRAND_REPO`, før agenten startede.
- En fork starter uden tildelte rettigheder.

## Angiv, hvad en Rediaccfile har brug for

En kommentarlinje angiver et behov. Det er kun en anmodning og giver ingen rettigheder:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` sammenligner angivelsen med de tildelte rettigheder. Mangler en, afvises `up()`, før nogen linje kører, og meddelelsen viser den præcise kommando til at give rettigheden. `down()` kontrollerer den aldrig, så en redigeret kommentar kan ikke blokere en operatørs `repo down`. `machine converge` springer et sådant repository over som `needs_lifecycle_grant`.

## Capability-labels

Containere starter med et minimalt sæt Linux-capabilities. En tjeneste beder om flere med en compose-label:

| Label | Giver | Bruges til |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Checkpoint og gendannelse med CRIU. `--checkpoint` accepteres ikke i denne version. Se [Regler for live-migrering](/da/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` og `/dev/net/tun` | En WireGuard-klient inde i containeren |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Alle tjenester bruger værtens netværk, så afgræns en WireGuard-tunnel til et netværksnavnerum inde i containeren, så den ikke ændrer værtens routing. Indstillinger som `privileged: true`, `pid: host` og `ipc: host` afvises uanset labels, og repositoryets Docker-daemon svarer på dem med `403`.

## Relateret

- [Tjenester](/da/docs/services)
- [GPU'er](/da/docs/gpu)
- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
