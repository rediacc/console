---
title: Sisteme acceptate și limitele punctelor de control
description: "Sistemele de operare acceptate și cerințele de kernel."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: ro
sourceHash: "3d91bf5fb2f17272"
---

# Sisteme acceptate și limitele punctelor de control

Sistemele la distanță trebuie să ruleze unul dintre sistemele de operare testate în CI de mai jos și un kernel **6.1 sau mai nou**. Configurarea respinge kernelurile mai vechi cu o eroare clară. Lista corespunde paginii [Cerințe](/ro/docs/requirements).

## Sisteme de operare acceptate

| Sistem de operare | Versiunea minimă | Kernel implicit |
|---|---|---|
| Ubuntu | 24.04 LTS (recomandat) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Kernelul 6.1 aduce îmbunătățiri de stocare importante pentru datastore-urile mari și este necesar pentru izolarea de rețea care separă depozitele. Rocky Linux 10 și RHEL 10 nu sunt acceptate, deoarece kernelul lor standard nu include un modul de stocare de care Rediacc are nevoie. Oracle Linux 10 funcționează, pentru că Unbreakable Enterprise Kernel îl include.

Toate cele cinci sisteme oferă funcțiile de kernel de care Rediacc are nevoie, inclusiv cgroups v2. Landlock este obligatoriu: Rediacc refuză shell-urile și transferurile cu cheie de depozit când verificarea sandboxului nu îl raportează ca disponibil. Patru sisteme activează Landlock implicit. Pe Oracle Linux 10 trebuie adăugat în lista `lsm=` de la pornire. Consultați [Cerințe](/ro/docs/requirements).

## Limitele pentru punctele de control și restaurare

Opțiunea `--checkpoint` nu este acceptată în această versiune. Aplicația pornește de pe discul ei. Ce cerea opțiunea până acum este descris în [Reguli pentru migrarea live](/ro/docs/rules-of-rediacc-criu).

## Pagini conexe

- [Cerințe](/ro/docs/requirements)
- [Limite și cote](/ro/docs/limits)
