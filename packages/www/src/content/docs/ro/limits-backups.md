---
title: Limite și cotă pentru backupuri
description: Limitele de concurență, păstrare și cotă de stocare pentru backupurile Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: ro
sourceHash: "d244d01bbed443e3"
---

# Limite și cotă pentru backupuri

Backupurile sunt limitate de reguli de concurență, de politica de păstrare și de o cotă de stocare pentru fiecare abonament.

## Limite

| Limită | Valoare |
|---|---|
| Instantanee pe depozit | Nicio limită în afara cotei de stocare. Fiecare instantaneu se restaurează independent |
| Instantanee simultane ale unui depozit | 1. O a doua rulare este omisă, nu pusă în coadă. Rulați-o din nou după aceea |
| Instantanee la rece simultane | 1 pe datastore. O a doua comandă `rdc backup snapshot --cold` este refuzată imediat și nu oprește nimic |
| Frecvența backupurilor | Fără interval minim. Limitați viteza de încărcare cu `rdc backup strategy set <name> --bwlimit "6M"` |
| Backup între sisteme | Acceptat. Destinația are nevoie de suficient spațiu în datastore |

## Păstrare

Declarați păstrarea cu `rdc backup retention set` și cu opțiunile `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` sau `--keep-within`. Păstrarea este aplicată pe server. Previzualizați o politică cu `rdc backup retention preview`. `rdc backup retention clear` elimină politica, iar apoi se aplică din nou valoarea implicită a planului sau a serverului. Fiecare plan are propriul plafon pentru aceste valori.

## Cota de stocare

Instantaneele ajung în spațiul de fragmente găzduit, contorizată pe abonament în **octeți unici stocați fizic**: ceea ce se păstrează după deduplicare. Instantaneele care au date comune și depozitele dintr-o familie de forkuri numără acele date o singură dată. Cota fiecărui plan este pe [pagina de prețuri](/ro/pricing). Un abonament poate avea o valoare proprie, deci verificați cifra reală:

```bash
rdc backup usage
```

Conturile înregistrate (gratuite) nu au stocare găzduită și fac backup în propriul spațiu S3.

Cota este verificată înainte de mutarea datelor. Un instantaneu care ar depăși-o este refuzat când sistemul cere să încarce. Atingerea exactă a cotei este permisă, iar un octet în plus este refuzat. Încărcările aflate încă în curs se numără ca folosite. Depășirea cotei nu șterge niciodată nimic: încărcările noi se opresc, iar instantaneele existente rămân.

## Când expiră un abonament

Stocarea de backup rămâne numai pentru citire. Instantaneele existente pot fi citite în continuare, dar nu se mai încarcă altele noi. Când un plan plătit se încheie și contul trece la planul Free, datele se păstrează cel puțin **30 de zile**, apoi sunt șterse. Când un abonament expiră fără această trecere, datele se păstrează **60 de zile**. O suspendare, în sine, nu șterge nimic. O rambursare pentru abonament suspendă ștergerea.

Copiile de la un sistem la altul făcute cu `rdc repo push` nu folosesc această cotă. Ele ajung în datastore-ul de destinație și sunt limitate de spațiul liber al acestuia.

## Pagini conexe

- [Destinații de backup](/ro/docs/backup-destinations)
- [Backup și restaurare](/ro/docs/backup-restore)
- [Limite și cote](/ro/docs/limits)
