---
title: "Problēmu novēršana: distribūcijas"
description: "Novērsiet SELinux un AppArmor liegumus, pakotņu pārvaldnieka kļūdas un trūkstošu kodola moduli atbalstītajās servera operētājsistēmās."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: lv
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Problēmu novēršana: distribūcijas

Atbalstītās servera operētājsistēmas ir Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 un Oracle Linux 10 ([Prasības](/lv/docs/requirements)). Tās atšķiras ar drošības politiku un pakotņu pārvaldnieku. Lielākā daļa uzstādījumu darbojas bez izmaiņām; tālāk aprakstīti izņēmumi.

## SELinux liegumi

Fedora 43 un Oracle Linux 10 darbina SELinux piespiedu (enforcing) režīmā. Iestatīšana neinstalē pielāgotu politiku. Ja iestatīšana neizdodas piekļuves liegumu dēļ, atrodiet tos audita žurnālā:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Ja liegumā nosaukts faila ceļš, marķējiet to no jauna ar `restorecon -v /path`, nevis izslēdziet SELinux. Lai uz laiku noskaidrotu, vai vainīgs ir SELinux, izpildiet `sudo setenforce 0`, tad `sudo setenforce 1`, kad jaunais marķējums ir spēkā.

## AppArmor liegumi

Ubuntu 24.04 un openSUSE Leap 16.0 darbina AppArmor. Ja konteiners tiek bloķēts, meklējiet liegumu:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Pakalpojums, kuru profils bloķē, savā compose failā var norādīt `security_opt: [apparmor=unconfined]`. Tad tas darbojas bez šīs aizsardzības, tāpēc dariet to tikai tur, kur nekas cits nelīdz. Skatiet [Rediacc noteikumi](/lv/docs/rules-of-rediacc).

## Pakotņu pārvaldnieka kļūdas

| OS | Kļūda | Risinājums |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Kešatmiņa uz brīdi atpaliek. Pēc aptuveni 15 sekundēm atkārtojiet `apt-get update` |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Novecojuši repozitorija metadati. Izpildiet `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Vienreiz izpildiet `sudo zypper refresh rediacc` |

## Trūkst kodola moduļa

RHEL 10, Rocky Linux 10 un AlmaLinux 10 sistēmā `rdc machine setup` apstājas ar ziņojumu, kurā ir `failed to load` un `module`. Trūkst kodola moduļa, kas Rediacc vajadzīgs tā krātuvei.

Standarta RHEL 10 kodolā šī moduļa nav; tas ir distribūcijas lēmums, nevis Rediacc kļūda. Tā vietā lietojiet Oracle Linux 10: tā noklusējuma Unbreakable Enterprise Kernel šo moduli ietver. Skatiet [Prasības](/lv/docs/requirements).

## Saistītās lapas

- [Problēmu novēršana](/lv/docs/troubleshooting)
- [Prasības](/lv/docs/requirements)
