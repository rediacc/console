---
title: "Răspunsul la incidente: investigare, declarare și păstrarea dovezilor"
description: "Deschideți o investigație pentru un depozit sau un sistem, verificați dovezile, declarați un incident pentru a le îngheța și a porni termenele de 24 de ore și 72 de ore și exportați totul cu rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: ro
sourceHash: "6d60d39c552007d6"
---

# Răspunsul la incidente

Acest flux de lucru se referă la un incident din depozitele proprii ale unui client. Folosește înregistrările descrise în [Analiza criminalistică](/ro/docs/forensics). În conturile găzduite de Rediacc, aceste înregistrări sunt planificate și încă indisponibile. Incidentele din propriile sisteme ale Rediacc urmează procedura din [Răspunsul la incidente de securitate](/ro/docs/security-incident-response).

## Acces

Investigarea necesită un plan plătit și rolul de proprietar sau administrator. Deschiderea unei investigații cere o reautentificare recentă. Investigația rămâne apoi deschisă 60 de minute. Fiecare vizualizare este înregistrată în audit. Asistența Rediacc vede datele numai pe baza unei autorizații emise de client, care durează cel mult 7 zile și poate fi revocată oricând.

Citirea din CLI necesită domeniul de acces `forensics:read`, iar declararea și închiderea necesită `incident:manage`. Proprietarii și administratorii le primesc pe ambele după o aprobare cu drepturi ridicate, dată în browser, în portal.

## Citirea cronologiei

**Investigare** din portal cere mai întâi o aplicație sau un server și o perioadă. Lista marchează fiecare element care nu a trimis nicio înregistrare. Pagina unei aplicații și pagina unui server au un buton **Investigare** care duce direct la cronologia lor.

Pagina Investigare reunește într-o cronologie evenimentele de audit, execuțiile, fluxurile de rețea, deschiderile de fișiere și anomaliile unui depozit sau ale unui sistem, pe un interval de cel mult 31 de zile. O perioadă fără dovezi apare ca un rând de tip gol, care indică sistemul și motivul. Aceleași date sunt disponibile din CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` și `--until` acceptă un moment în format ISO 8601 sau un interval înapoi de la momentul actual, cum ar fi `90m`, `24h` sau `7d`. Intervalul implicit este de ultimele 24 de ore.

## Verificarea dovezilor

**Verificare dovezi** recalculează în browser lanțurile de hash pentru interval și enumeră fiecare gol și fiecare modificare. Dovezile de peste 2 GiB sunt prea mari pentru browser, așa că verificați-le dintr-un director:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Comanda se încheie cu codul `1` când găsește un gol sau o modificare. `--machine-key` furnizează o cheie de sistem de 64 de caractere din afara directorului și poate fi repetat.

## Declararea unui incident

Declararea îngheață dovezile: incidentul este înregistrat cu intervalul lui, cu persoana care l-a declarat și cu momentul în care s-a luat cunoștință de el, intervalul este protejat împotriva ștergerii, se creează un fork al depozitului, ca instantaneu cu eticheta `incident-<id>`, iar captura trece la `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

La momentul luării la cunoștință pornesc trei termene. Acest moment poate fi stabilit mai devreme decât declararea, niciodată mai târziu:

| Termen | Scadență |
|---|---|
| Avertizare timpurie | 24 de ore de la luarea la cunoștință |
| Notificare | 72 de ore de la luarea la cunoștință |
| Raport final | O lună calendaristică de la notificare |

`rdc incident status [id]` arată fiecare termen ca în așteptare, scadent în mai puțin de 6 ore, depășit sau îndeplinit.

Dacă un pas pe un sistem eșuează, înregistrarea se păstrează, comanda se încheie cu codul `1` și indică comanda care repetă numai pașii eșuați:

```bash
rdc incident declare mail --resume <id>
```

`--resume` păstrează intervalul inițial și momentul luării la cunoștință, de aceea nu poate fi folosit împreună cu `--since`, `--until` și `--aware-at`.

## Exportul dovezilor

```bash
rdc incident export <id> --out ./incident-evidence
```

Exportul conține înregistrarea incidentului, cronologia și fișierele de dovezi brute. Lanțurile sunt verificate pe parcurs, iar rezultatul se află în `verification.json`. Comanda se încheie cu codul `1` când dovezile arată un gol sau o modificare. Cu `--stage`, scrie în schimb un raport semnat ([Rapoarte de incident](/ro/docs/incident-reports)).

## Închiderea unui incident

```bash
rdc incident close <id>
```

Protecția dovezilor încetează la 30 de zile după închidere.

## Pagini conexe

- [Analiza criminalistică](/ro/docs/forensics)
- [Rapoarte de incident](/ro/docs/incident-reports)
- [Răspunsul la incidente de securitate](/ro/docs/security-incident-response)
