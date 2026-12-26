---
title: "Reguli de securitate"
description: "Criptarea, datele de autentificare, sandboxul și politicile de securitate ale gazdei pentru depozitele Rediacc."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: ro
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Reguli de securitate

Depozitele sunt criptate în repaus și izolate unele de altele. Pagina aceasta adună câteva consecințe pentru aplicații și operatori.

## Criptare și date de autentificare

- **Criptarea este obligatorie** pentru depozitele standard, iar fiecare depozit are propria cheie.
- **Datele de autentificare se află în configurația CLI**, `~/.config/rediacc/rediacc.json` pentru configurația implicită. Pierderea configurației înseamnă pierderea accesului la volumele criptate, așa că faceți un backup al ei.
- **Nu puneți niciodată datele de autentificare în Git.** Folosiți `env_file`, secrete pe depozit (consultați [Secretele depozitului](/ro/docs/repositories-secrets)) și secrete generate în `up()`.
- **Izolare.** Daemonul Docker, rețeaua și stocarea fiecărui depozit sunt separate de ale oricărui alt depozit de pe sistem.

## Sandbox

Agenții AI lucrează implicit numai pe forkuri. Fiecare depozit are propria cheie SSH și fiecare conexiune rulează în sandbox: alte depozite nu pot fi citite, scrierile în directorul personal sunt separate pe depozit, iar kernelul impune această graniță.

`sudo` eșuează într-un sandbox cu mesajul `no new privileges flag is set`. Este intenționat: sandboxul interzice ridicarea privilegiilor, iar proprietarul depozitului are deja toate permisiunile necesare în interiorul depozitului. Rulați lucrările privilegiate de pe gazdă în afara sandboxului sau din `up()`, într-un Rediaccfile implementat prin `rdc repo up`.

## Politicile de securitate ale gazdei

`rdc machine setup` nu instalează nicio politică SELinux personalizată și niciun profil AppArmor. Containerele rulează sub politica implicită a gazdei pe orice sistem de operare acceptat. Gazdele care au nevoie de o izolare mai strictă la nivelul containerelor trebuie să o configureze înainte de implementare.

| Sistem de operare | Politica implicită |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor cu profilul standard pentru containere Docker |
| Fedora 43, Oracle Linux 10 | SELinux în mod enforcing, context standard de container; fără politică suplimentară |
| Debian 13 | AppArmor disponibil, dar neimpus pe toate domeniile; profilul Docker se aplică totuși |

Un serviciu iese de sub profilul AppArmor numai atunci când fișierul său compose specifică `security_opt: [apparmor=unconfined]`. Dacă configurarea eșuează cu refuzuri SELinux, consultați [Depanare](/ro/docs/troubleshooting).

## Pagini conexe

- [Regulile Rediacc](/ro/docs/rules-of-rediacc)
- [Cerințe](/ro/docs/requirements)
- [Modelul de securitate](/ro/docs/security-model)
