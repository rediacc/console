---
title: "Rješavanje problema: distribucije"
description: "Riješite odbijanja sustava SELinux i AppArmor, pogreške upravitelja paketa i modul jezgre koji nedostaje na podržanim poslužiteljskim operacijskim sustavima."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: hr
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Rješavanje problema: distribucije

Podržani poslužiteljski operacijski sustavi su Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 i Oracle Linux 10 ([Zahtjevi](/hr/docs/requirements)). Razlikuju se po sigurnosnim pravilima i upravitelju paketa. Većina postavljanja prolazi bez izmjena; slučajevi u nastavku obuhvaćaju iznimke.

## Odbijanja sustava SELinux

Fedora 43 i Oracle Linux 10 koriste SELinux u načinu prisilne primjene (enforcing). Postavljanje ne instalira vlastita pravila. Kad postavljanje ne uspije zbog odbijenog pristupa, pronađite odbijanja u revizijskom dnevniku:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Ako odbijanje navodi putanju datoteke, ponovno joj dodijelite oznaku naredbom `restorecon -v /path` umjesto da isključite SELinux. Kako biste provjerili je li SELinux uzrok, privremeno pokrenite `sudo setenforce 0`, a zatim `sudo setenforce 1` kad nova oznaka bude na mjestu.

## Odbijanja sustava AppArmor

Ubuntu 24.04 i openSUSE Leap 16.0 koriste AppArmor. Kad je spremnik blokiran, potražite odbijanje:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Usluga koju profil blokira može u svojoj compose datoteci navesti `security_opt: [apparmor=unconfined]`. Tada radi bez te zaštite, stoga to učinite samo tamo gdje ništa drugo ne pomaže. Pogledajte [Pravila za Rediacc](/hr/docs/rules-of-rediacc).

## Pogreške upravitelja paketa

| OS | Pogreška | Rješenje |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Predmemorija nakratko kasni. Nakon otprilike 15 sekundi ponovite `apt-get update` |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Zastarjeli metapodaci repozitorija paketa. Pokrenite `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Jednom pokrenite `sudo zypper refresh rediacc` |

## Nedostaje modul jezgre

Na sustavima RHEL 10, Rocky Linux 10 i AlmaLinux 10 `rdc machine setup` zaustavlja se uz poruku koja sadrži `failed to load` i `module`. Nedostaje modul jezgre koji Rediaccu treba za njegovu pohranu.

Standardna jezgra sustava RHEL 10 dolazi bez tog modula, što je odluka distribucije, a ne pogreška sustava Rediacc. Umjesto toga upotrijebite Oracle Linux 10: njegova zadana jezgra Unbreakable Enterprise Kernel sadrži ga. Pogledajte [Zahtjevi](/hr/docs/requirements).

## Povezano

- [Rješavanje problema](/hr/docs/troubleshooting)
- [Zahtjevi](/hr/docs/requirements)
