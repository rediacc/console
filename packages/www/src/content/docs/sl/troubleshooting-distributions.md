---
title: "Odpravljanje težav: distribucije"
description: "Odpravite zavrnitve SELinux in AppArmor, napake upravljalnika paketov in manjkajoči modul jedra v podprtih strežniških operacijskih sistemih."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: sl
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Odpravljanje težav: distribucije

Podprti strežniški operacijski sistemi so Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 in Oracle Linux 10 ([Zahteve](/sl/docs/requirements)). Razlikujejo se po varnostnem pravilniku in upravljalniku paketov. Večina postavitev deluje brez sprememb; spodnji primeri zajemajo izjeme.

## Zavrnitve SELinux

Fedora 43 in Oracle Linux 10 imata SELinux v načinu uveljavljanja (enforcing). Priprava ne namesti lastnega pravilnika. Če priprava ne uspe zaradi zavrnjenega dostopa, zavrnitve poiščite v revizijskem dnevniku:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Če zavrnitev navaja pot do datoteke, ji z `restorecon -v /path` obnovite oznako, namesto da onemogočite SELinux. Če želite preveriti, ali je vzrok SELinux, začasno zaženite `sudo setenforce 0`, nato pa `sudo setenforce 1`, ko nova oznaka obvelja.

## Zavrnitve AppArmor

Ubuntu 24.04 in openSUSE Leap 16.0 uporabljata AppArmor. Če je vsebnik blokiran, poiščite zavrnitev:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Storitev, ki jo profil blokira, lahko v svoji datoteki compose navede `security_opt: [apparmor=unconfined]`. Potem teče brez te zaščite, zato to storite le tam, kjer nič drugega ne pomaga. Glejte [Pravila Rediacc](/sl/docs/rules-of-rediacc).

## Napake upravljalnika paketov

| OS | Napaka | Popravek |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Predpomnilnik za kratek čas zaostaja. `apt-get update` poskusite znova po približno 15 sekundah |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Zastareli metapodatki repozitorija. Zaženite `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Enkrat zaženite `sudo zypper refresh rediacc` |

## Manjka modul jedra

V sistemih RHEL 10, Rocky Linux 10 in AlmaLinux 10 se `rdc machine setup` ustavi s sporočilom, ki vsebuje `failed to load` in `module`. Manjka modul jedra, ki ga Rediacc potrebuje za svojo shrambo.

Privzeto jedro RHEL 10 tega modula nima, kar je odločitev distribucije in ne napaka Rediacc. Namesto tega uporabite Oracle Linux 10: njegovo privzeto jedro Unbreakable Enterprise Kernel ga vsebuje. Glejte [Zahteve](/sl/docs/requirements).

## Povezane strani

- [Odpravljanje težav](/sl/docs/troubleshooting)
- [Zahteve](/sl/docs/requirements)
