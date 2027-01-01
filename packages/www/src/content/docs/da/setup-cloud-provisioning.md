---
title: "Klargøring i skyen"
description: "Opret og nedlæg servere hos en cloududbyder fra rdc-CLI'en, inklusive opsætning og konfiguration af proxyen."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: da
sourceHash: "c11ae943b94e8040"
---

# Klargøring i skyen

I stedet for at oprette en server manuelt kan du registrere en cloududbyder én gang og lade `rdc machine provision` oprette den virtuelle maskine, registrere den og sætte den op. Klargøringen kører gennem [OpenTofu](https://opentofu.org/), som skal være installeret på arbejdsstationen.

## Forbered

1. Installer OpenTofu fra [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Registrer en SSH-nøgle i konfigurationen, så nye servere har tillid til den:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Eksportér udbyderens API-token i en miljøvariabel. Tokenet angives aldrig på kommandolinjen.

## Tilføj en udbyder

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Mulighed | Beskrivelse |
|--------|-------------|
| `--provider <source>` | Kendt udbyder som `linode/linode` eller `hetznercloud/hcloud`. Kun få er testet. Indstillingerne for AWS, Azure og Google Cloud er ikke testet endnu |
| `--source <source>` | OpenTofu-kilde til en egen udbyder, med `--resource`, `--ipv4-output` og `--ssh-key-attr` til at knytte den til CLI'en |
| `--token-env <var>` | Miljøvariabel, der indeholder API-tokenet |
| `--region <region>`, `--type <type>`, `--image <image>` | Standardværdier for nye maskiner |
| `--ssh-user <user>` | SSH-bruger, som standard `root` |

Enten `--provider` eller `--source` er påkrævet. `rdc provider list` viser de registrerede udbydere, og `rdc provider remove <name>` sletter en.

## Klargør en maskine

```bash
rdc machine provision prod-2 --provider my-linode
```

Kommandoen:

1. Opretter den virtuelle maskine.
2. Venter på SSH.
3. Registrerer maskinen i konfigurationen.
4. Installerer Rediacc-agenten og dens afhængigheder.
5. Konfigurerer proxyen og DNS og tager basisdomænet fra søstermaskiner, medmindre `--base-domain` er angivet.

`--region`, `--type` og `--image` tilsidesætter udbyderens standardværdier for én maskine. `--no-infra` springer trinnet med proxy og DNS over, og `--debug` udskriver detaljeret output.

## Nedlæg en maskine

```bash
rdc machine deprovision prod-2
```

Kommandoen sletter den virtuelle maskine og fjerner den fra konfigurationen. Den beder om bekræftelse, medmindre `--force` er angivet, og virker kun for maskiner, der er oprettet med `machine provision`. `--archive-repos` arkiverer konfigurationsposterne for repositories, der er placeret på maskinen, så adgangsoplysningerne beholdes og kan gendannes.

Kommandoen viser først repositories på maskinen. Den afvises, også med `--force`, når den aktuelle konfiguration ikke nævner et af dem, eller når listen ikke kan læses, fordi en anden konfigurations repository ville gå tabt. En maskine, der er væk eller ikke længere svarer, fjerner du fra konfigurationen med `rdc machine remove prod-2`, som ikke ødelægger noget. En server, der stadig findes, sletter du derefter hos udbyderen.

## Relateret

- [Opsætning af maskiner](/da/docs/setup) for servere, der er oprettet manuelt
- [Opsætning af offentlig trafik](/da/docs/setup-infrastructure) om trinnet med proxy og DNS
- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore) til at beskytte repositories, før en maskine nedlægges
