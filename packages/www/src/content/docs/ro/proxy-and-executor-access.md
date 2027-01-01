---
title: Accesul executantului și permisele pentru sisteme
description: Cum ajung la sisteme oamenii și serviciul de comenzi și cum restricționați adresele de la care se pot conecta cheile SSH
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: ro
sourceHash: "2db6e84fc71217bb"
---

# Accesul executantului și permisele pentru sisteme

Oamenii și serviciul de comenzi ajung la sisteme cu permise de scurtă durată, iar o organizație poate restricționa adresele de rețea de la care se poate conecta fiecare cheie SSH. Pentru modelul de execuție, consultați [Proxy și executant](/ro/docs/proxy-and-executor).

## Permisele pentru sisteme

Un permis pentru sistem este un certificat SSH valabil aproximativ 8 ore, semnat de o autoritate deținută de administratorii organizației. Sistemele au încredere în autoritate, nu în chei individuale. Un membru eliminat pierde accesul la sisteme când permisul expiră sau imediat, prin întreruperea de urgență.

## Înregistrarea identității unei gazde

Serviciul de comenzi se conectează numai la sisteme care au o cheie de gazdă înregistrată. O cheie de gazdă schimbată este refuzată până când un administrator o confirmă pe cea nouă.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` arată rezultatul scanării fără să îl înregistreze. Consola web oferă același pas și afișează amprenta pentru confirmare.

## Restricționarea adreselor sursă

Secțiunea `access` din configurație conține intervalele IPv4 și IPv6 permise pentru cheile SSH, stabilite pentru întreaga configurație, pe cheie sau pe sistem. Un sistem acceptă apoi o cheie numai de la adresele de la care se conectează executantul său.

1. Înregistrați o cheie cu intervalele executantului găzduit:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Cele două intervale sunt intervale de ieșire observate ale executantului găzduit, nu o listă publicată, deci se pot schimba.

2. Atribuiți cheia unui sistem:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` și `--clear-ranges` ajustează intervalele pentru acel sistem.

3. Previzualizați, apoi scrieți liniile de acces pe sistem:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Citiți liniile în vigoare cu `rdc machine access show <machine>`.

`machine setup` aplică din nou liniile de acces, astfel încât un sistem reconstruit își recapătă restricțiile.

## Trimiteri refuzate

| Eroare | Semnificație | Ce faceți |
|---|---|---|
| `ACCESS_LOCKOUT` | Trimiterea ar bloca sesiunea SSH curentă, deoarece adresa ei este în afara intervalelor cheii folosite. Nu se scrie nimic. | Adăugați adresa curentă la intervale sau trimiteți de la o adresă permisă |
| `ACCESS_FILE_CHANGED` | Fișierul s-a modificat între timp pe sistem. Nu s-a aplicat nimic. | Reîncercați trimiterea |

## Pagini conexe

- [Proxy și executant](/ro/docs/proxy-and-executor)
- [Modelul de securitate](/ro/docs/security-model)
- [Consola web](/ro/docs/web-console)
