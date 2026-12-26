---
title: "Depanare: distribuții"
description: "Remediați refuzurile SELinux și AppArmor, erorile de manager de pachete și un modul de kernel lipsă pe sistemele de operare de server acceptate."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: ro
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Depanare: distribuții

Sistemele de operare de server acceptate sunt Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 și Oracle Linux 10 ([Cerințe](/ro/docs/requirements)). Ele diferă prin politica de securitate și prin managerul de pachete. Majoritatea configurațiilor funcționează fără modificări; cazurile de mai jos acoperă excepțiile.

## Refuzuri SELinux

Fedora 43 și Oracle Linux 10 rulează SELinux în mod enforcing. Configurarea nu instalează nicio politică personalizată. Când configurarea eșuează cu refuzuri de acces, căutați-le în jurnalul de audit:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Dacă un refuz numește calea unui fișier, reetichetați-l cu `restorecon -v /path` în loc să dezactivați SELinux. Pentru a confirma sau exclude temporar SELinux drept cauză, rulați `sudo setenforce 0`, apoi `sudo setenforce 1` după ce reetichetarea funcționează.

## Refuzuri AppArmor

Ubuntu 24.04 și openSUSE Leap 16.0 rulează AppArmor. Când un container este blocat, căutați refuzul:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Un serviciu pe care profilul îl blochează poate specifica `security_opt: [apparmor=unconfined]` în fișierul său compose. Atunci rulează fără această protecție, așa că faceți acest lucru numai când nimic altceva nu ajută. Consultați [Regulile Rediacc](/ro/docs/rules-of-rediacc).

## Erori de manager de pachete

| Sistem de operare | Eroare | Soluție |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Un cache este pentru scurt timp în urmă. Reîncercați `apt-get update` după aproximativ 15 secunde |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Metadate de depozit de pachete învechite. Rulați `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Rulați o dată `sudo zypper refresh rediacc` |

## Lipsește un modul de kernel

Pe RHEL 10, Rocky Linux 10 și AlmaLinux 10, `rdc machine setup` se oprește cu un mesaj care conține `failed to load` și `module`. Lipsește un modul de kernel de care Rediacc are nevoie pentru stocarea sa.

Kernelul standard RHEL 10 nu include acest modul, ceea ce este o decizie a distribuției și nu o eroare Rediacc. Folosiți în schimb Oracle Linux 10: kernelul său implicit, Unbreakable Enterprise Kernel, îl include. Consultați [Cerințe](/ro/docs/requirements).

## Pagini conexe

- [Depanare](/ro/docs/troubleshooting)
- [Cerințe](/ro/docs/requirements)
