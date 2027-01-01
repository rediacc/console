---
title: "Felsökning: distributioner"
description: "Rätta nekad åtkomst från SELinux och AppArmor, fel i pakethanteraren och en saknad kärnmodul på serveroperativsystem som stöds."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: sv
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Felsökning: distributioner

De serveroperativsystem som stöds är Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 och Oracle Linux 10 ([Systemkrav](/sv/docs/requirements)). De har olika säkerhetspolicyer och pakethanterare. De flesta installationer fungerar utan ändringar; fallen nedan är undantagen.

## Nekad åtkomst från SELinux

Fedora 43 och Oracle Linux 10 kör SELinux i tvingande läge (enforcing). Installationen lägger inte in någon egen policy. Om installationen misslyckas med nekad åtkomst hittar du posterna i serverns granskningslogg:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Om posten anger en filsökväg sätter du om etiketten med `restorecon -v /path` i stället för att stänga av SELinux. Vill du tillfälligt pröva om SELinux är orsaken kör du `sudo setenforce 0`, och sedan `sudo setenforce 1` när den nya etiketten fungerar.

## Nekad åtkomst från AppArmor

Ubuntu 24.04 och openSUSE Leap 16.0 kör AppArmor. Om en container blockeras letar du efter posten om nekad åtkomst:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

En tjänst som blockeras av profilen kan ange `security_opt: [apparmor=unconfined]` i sin compose-fil. Den körs då utan detta skydd, så gör det bara när inget annat hjälper. Se [Rediaccs regler](/sv/docs/rules-of-rediacc).

## Fel i pakethanteraren

| OS | Fel | Åtgärd |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | En cache ligger tillfälligt efter. Kör `apt-get update` igen efter cirka 15 sekunder |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Föråldrade metadata för paketförrådet. Kör `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Kör `sudo zypper refresh rediacc` en gång |

## En kärnmodul saknas

På RHEL 10, Rocky Linux 10 och AlmaLinux 10 stannar `rdc machine setup` med ett meddelande som innehåller `failed to load` och `module`. En kärnmodul som Rediacc behöver för sin lagring saknas.

Standardkärnan i RHEL 10 levereras utan den här modulen. Det är distributionens beslut och inte ett fel i Rediacc. Använd Oracle Linux 10 i stället: dess Unbreakable Enterprise Kernel, som är standard, innehåller modulen. Se [Systemkrav](/sv/docs/requirements).

## Relaterat

- [Felsökning](/sv/docs/troubleshooting)
- [Systemkrav](/sv/docs/requirements)
