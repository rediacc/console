---
title: "Fejlfinding: distributioner"
description: "Ret afvisninger fra SELinux og AppArmor, fejl i pakkehåndteringen og et manglende kernemodul på understøttede serveroperativsystemer."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: da
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Fejlfinding: distributioner

De understøttede serveroperativsystemer er Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 og Oracle Linux 10 ([Systemkrav](/da/docs/requirements)). De har forskellige sikkerhedspolitikker og pakkehåndteringer. De fleste opsætninger virker uændret; tilfældene nedenfor dækker undtagelserne.

## Afvisninger fra SELinux

Fedora 43 og Oracle Linux 10 kører SELinux i enforcing-tilstand. Opsætningen installerer ingen egen politik. Mislykkes opsætningen med adgangsafvisninger, så find dem i revisionsloggen:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Nævner en afvisning en filsti, så giv filen den rigtige label igen med `restorecon -v /path` i stedet for at slå SELinux fra. Vil du midlertidigt afgøre, om SELinux er årsagen, så kør `sudo setenforce 0` og derefter `sudo setenforce 1`, når den nye label holder.

## Afvisninger fra AppArmor

Ubuntu 24.04 og openSUSE Leap 16.0 kører AppArmor. Når en container blokeres, så led efter afvisningen:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

En tjeneste, som profilen blokerer, kan angive `security_opt: [apparmor=unconfined]` i sin compose-fil. Den kører så uden denne beskyttelse, så gør det kun, hvor intet andet hjælper. Se [Reglerne for Rediacc](/da/docs/rules-of-rediacc).

## Fejl i pakkehåndteringen

| OS | Fejl | Løsning |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | En cache er kortvarigt bagud. Prøv `apt-get update` igen efter cirka 15 sekunder |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Forældede metadata for arkivet. Kør `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Kør `sudo zypper refresh rediacc` én gang |

## Et kernemodul mangler

På RHEL 10, Rocky Linux 10 og AlmaLinux 10 stopper `rdc machine setup` med en meddelelse, der indeholder `failed to load` og `module`. Et kernemodul, som Rediacc skal bruge til sin lagring, mangler.

Standardkernen i RHEL 10 leveres uden dette modul, hvilket er distributionens beslutning og ikke en fejl i Rediacc. Brug Oracle Linux 10 i stedet: dens standardkerne, Unbreakable Enterprise Kernel, indeholder det. Se [Systemkrav](/da/docs/requirements).

## Relateret

- [Fejlfinding](/da/docs/troubleshooting)
- [Systemkrav](/da/docs/requirements)
