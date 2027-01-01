---
title: "Problemen oplossen: distributies"
description: "Verhelp weigeringen van SELinux en AppArmor, fouten van de pakketbeheerder en een ontbrekende kernelmodule op ondersteunde serverbesturingssystemen."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: nl
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Problemen oplossen: distributies

De ondersteunde besturingssystemen voor servers zijn Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 en Oracle Linux 10 ([Vereisten](/nl/docs/requirements)). Ze verschillen in beveiligingsbeleid en pakketbeheerder. De meeste opstellingen werken zonder aanpassingen; de gevallen hieronder zijn de uitzonderingen.

## Weigeringen van SELinux

Fedora 43 en Oracle Linux 10 draaien SELinux in de modus enforcing. De installatie voegt geen eigen beleid toe. Als de installatie mislukt met toegangsweigeringen, zoek ze dan op in het auditlogboek:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Als een weigering een bestandspad noemt, label dat dan opnieuw met `restorecon -v /path` in plaats van SELinux uit te schakelen. Om tijdelijk vast te stellen of SELinux de oorzaak is, voert u `sudo setenforce 0` uit en daarna `sudo setenforce 1` zodra het nieuwe label standhoudt.

## Weigeringen van AppArmor

Ubuntu 24.04 en openSUSE Leap 16.0 draaien AppArmor. Als een container wordt geblokkeerd, zoek dan naar de weigering:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Een dienst die door het profiel wordt geblokkeerd, kan in zijn compose-bestand `security_opt: [apparmor=unconfined]` noemen. De dienst draait dan zonder deze bescherming, dus doe dit alleen als niets anders helpt. Zie [Regels van Rediacc](/nl/docs/rules-of-rediacc).

## Fouten van de pakketbeheerder

| Besturingssysteem | Fout | Oplossing |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Een cache loopt even achter. Probeer `apt-get update` na ongeveer 15 seconden opnieuw |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Verouderde metadata van de repository. Voer `sudo dnf clean all && sudo dnf makecache` uit |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Voer eenmaal `sudo zypper refresh rediacc` uit |

## Er ontbreekt een kernelmodule

Op RHEL 10, Rocky Linux 10 en AlmaLinux 10 stopt `rdc machine setup` met een melding die `failed to load` en `module` bevat. Er ontbreekt een kernelmodule die Rediacc nodig heeft voor de opslag.

De standaardkernel van RHEL 10 wordt zonder deze module geleverd; dat is een keuze van de distributie en geen fout van Rediacc. Gebruik in plaats daarvan Oracle Linux 10: de standaard Unbreakable Enterprise Kernel bevat de module. Zie [Vereisten](/nl/docs/requirements).

## Gerelateerd

- [Problemen oplossen](/nl/docs/troubleshooting)
- [Vereisten](/nl/docs/requirements)
