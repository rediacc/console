---
title: "Odgovor na incident: istražite, prijavite i sačuvajte dokaze"
description: "Otvorite istragu o repozitoriju ili stroju, provjerite dokaze, prijavite incident kako biste ih zamrznuli i pokrenuli rokove od 24 sata i 72 sata te ih izvezite naredbom rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: hr
sourceHash: "6d60d39c552007d6"
---

# Odgovor na incident

Ovaj postupak obuhvaća incident u vlastitim repozitorijima kupca. Koristi zapise opisane na stranici [Forenzika](/hr/docs/forensics). Na korisničkim računima koje hostira Rediacc ti su zapisi planirani i još nisu dostupni. Za incidente u sustavima same tvrtke Rediacc vrijedi [Odgovor na sigurnosne incidente](/hr/docs/security-incident-response).

## Pristup

Za istragu su potrebni plaćeni paket i uloga vlasnika ili administratora. Za otvaranje istrage potrebna je nedavna ponovna autentifikacija. Istraga zatim ostaje otvorena 60 minuta. Svaki se uvid bilježi u revizijski dnevnik. Podrška tvrtke Rediacc vidi podatke samo uz ovlaštenje koje izda kupac, koje traje najviše 7 dana i može se opozvati u bilo kojem trenutku.

Za čitanje iz CLI-ja potreban je opseg `forensics:read`, a za prijavu i zatvaranje `incident:manage`. Vlasnici i administratori dobivaju oba nakon pojačanog odobrenja u pregledniku na portalu.

## Čitanje vremenske crte

**Istraga** u portalu najprije traži aplikaciju ili poslužitelj te razdoblje. Popis označava sve one koji nisu poslali nijedan zapis. Na stranici aplikacije i stranici poslužitelja nalazi se gumb **Istraga** koji vodi ravno na njihovu vremensku crtu.

Stranica Istraga spaja jedan repozitorij ili stroj u vremensku crtu revizijskih događaja, pokretanja, mrežnih tokova, otvaranja datoteka i anomalija, za razdoblje do 31 dana. Dio bez dokaza prikazuje se kao redak praznine koji imenuje stroj i razlog. Isti su podaci dostupni iz CLI-ja:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` i `--until` primaju trenutak prema ISO 8601 ili vremenski raspon unatrag od sada, kao što su `90m`, `24h` ili `7d`. Zadano razdoblje su zadnja 24 sata.

## Provjera dokaza

**Provjeri dokaze** u pregledniku ponovno izračunava lance sažetaka za razdoblje i navodi svaku prazninu i izmjenu. Dokazi veći od 2 GiB preveliki su za preglednik, pa ih provjerite iz direktorija:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Naredba završava s kodom `1` kada pronađe prazninu ili izmjenu. `--machine-key` navodi ključ stroja od 64 znaka izvan direktorija i može se ponoviti.

## Prijava incidenta

Prijavom se dokazi zamrzavaju: incident se bilježi s razdobljem, osobom koja ga je prijavila i vremenom saznanja, razdoblje se štiti od uklanjanja, radi se fork repozitorija kao snimka stanja s oznakom `incident-<id>`, a prikupljanje prelazi na `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Od trenutka saznanja teku tri roka. Trenutak saznanja može se postaviti ranije od prijave, ali nikada kasnije:

| Rok | Dospijeva |
|---|---|
| Rano upozorenje | 24 sata nakon saznanja |
| Obavijest | 72 sata nakon saznanja |
| Završno izvješće | Jedan kalendarski mjesec nakon obavijesti |

`rdc incident status [id]` prikazuje za svaki rok stanje: na čekanju, dospijeva unutar 6 sati, prekoračen ili dovršen.

Ako korak na stroju ne uspije, zapis ostaje, a naredba završava s kodom `1` i navodi naredbu koja ponavlja samo neuspjele korake:

```bash
rdc incident declare mail --resume <id>
```

`--resume` zadržava izvorno razdoblje i trenutak saznanja, pa se ne može kombinirati s `--since`, `--until` i `--aware-at`.

## Izvoz dokaza

```bash
rdc incident export <id> --out ./incident-evidence
```

Izvoz sadrži zapis o incidentu, vremensku crtu i izvorne datoteke s dokazima. Lanci se pritom provjeravaju, a rezultat je u `verification.json`. Naredba završava s kodom `1` kada dokazi pokazuju prazninu ili izmjenu. Uz `--stage` umjesto toga zapisuje potpisano izvješće ([Izvješća o incidentima](/hr/docs/incident-reports)).

## Zatvaranje incidenta

```bash
rdc incident close <id>
```

Zaštita dokaza prestaje 30 dana nakon zatvaranja.

## Povezano

- [Forenzika](/hr/docs/forensics)
- [Izvješća o incidentima](/hr/docs/incident-reports)
- [Odgovor na sigurnosne incidente](/hr/docs/security-incident-response)
