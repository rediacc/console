---
title: Sisteme acceptate și limitele punctelor de control
description: Sistemele de operare acceptate, cerințele de kernel și constrângerile pentru punctele de control și restaurare.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: ro
sourceHash: "1915c8ae616f4a08"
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

Migrarea live cu CRIU are următoarele constrângeri:

- **Activare explicită.** Se creează un punct de control numai pentru containerele etichetate `rediacc.checkpoint=true`. Bazele de date și serviciile fără stare pornesc de la zero la restaurare.
- **Kernel.** Linux 6.1 sau mai nou pe ambele sisteme.
- **Rețea de tip host.** Pentru containerele cu configurații de rețea personalizate nu se poate crea un punct de control.
- **Memorie.** Punctul de control are dimensiunea memoriei rezidente a procesului. Un proces care păstrează 4 GB în cache produce un punct de control de 4 GB.
- **Conexiuni TCP.** Conexiunile active nu sunt păstrate. Procesul restaurat vede socketuri închise și trebuie să se reconecteze.
- **Fork în funcționare pe același sistem.** `rdc repo fork <name> --tag <tag> --checkpoint` urmat de `rdc repo up` funcționează cât timp depozitul părinte rulează. Procesele restaurate sunt redirecționate de la adresele părintelui la cele proprii ale forkului, iar prima refolosire a unei conexiuni TCP restaurate eșuează în continuare.

## Pagini conexe

- [Cerințe](/ro/docs/requirements)
- [Limite și cote](/ro/docs/limits)
