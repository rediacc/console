---
title: "Destinații de backup"
description: "Trimiteți backupurile fiecărei strategii în mai multe spații, restaurați din spațiul care are cel mai bun instantaneu și citiți un rând de stare pentru fiecare destinație."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: ro
sourceHash: "b01b885de3164b32"
---

# Destinații de backup

O strategie de backup poate scrie în mai multe spații de backup. Fiecare destinație este un punct de recuperare separat, cu propriul instantaneu și propriul rând de stare, așa că un spațiu defect nu le afectează pe celelalte. Toate spațiile aparțin unui singur cont.

## Spații de backup

Fiecare abonament are un spațiu numit `home`, în care scrie orice destinație fără un spațiu indicat. Se mai pot înregistra două tipuri.

- `hosted-r2`: a doua regiune găzduită. Înregistrarea cere un id și regiunea.
- `customer-s3`: un bucket pe S3, RustFS sau orice serviciu compatibil S3. Înregistrarea cere un id, endpoint-ul HTTPS, bucketul, regiunea de semnare (implicit `us-east-1`) și o pereche de chei de acces.

Un sistem nu deține niciodată cheile unui bucket al clientului, ci doar URL-uri de scurtă durată pentru un singur spațiu.

Înregistrarea este un apel la API-ul contului, nu o comandă `rdc`: `POST /backups/stores` înregistrează, `GET /backups/stores` listează, iar `DELETE /backups/stores/<id>` retrage. Modificările necesită un token API cu permisiunea `backup:manage`, creat de un proprietar sau administrator actual al organizației, iar listarea necesită `backup:read`. Fiecare modificare este înregistrată în audit și nicio listare nu afișează un secret.

Serverul verifică un spațiu înainte de a-l accepta. Spațiile care nu impun sume de control sunt refuzate, un endpoint trebuie să folosească HTTPS pe portul 443 și nu poate fi într-o rețea internă, iar un spațiu care refuză o ștergere este înregistrat cu curățarea dezactivată. Înregistrarea unui id existent îi rotește datele de autentificare. Un spațiu nu poate fi retras cât timp îl folosește o destinație activă, iar `home` nu poate fi retras.

Planul limitează numărul de spații, inclusiv `home`: 1 cu licența Free, 2 cu planul Free, 3 cu Professional, 5 cu Business și 10 cu Enterprise.

## Alegerea spațiului unei destinații

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` necesită `--destination` și are valoarea implicită `home`. Două destinații active ale aceleiași strategii nu pot indica același spațiu, iar un spațiu neînregistrat este refuzat, cu lista id-urilor înregistrate.

Fiecare execuție programată face câte un instantaneu pentru fiecare destinație activă, în ordinea declarării. Dacă o destinație eșuează, urmează totuși cea de după ea, iar execuția se încheie totuși cu un cod diferit de zero. `--replicate-from <storeId>` face dintr-o destinație o replică pe care serverul de conturi o completează din alt spațiu, așa că sistemul nu încarcă nimic în ea.

## Restaurarea dintr-un spațiu

`backup restore`, `backup browse --at` și `backup download --store` acceptă `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Fără `--from`, serverul de conturi ordonează spațiile care conțin linia depozitului, pe primul loc fiind cel al cărui cel mai nou instantaneu a trecut ultima verificare. Comanda începe de acolo și trece mai departe când eșecul ține de spațiu: o eroare de server, o autorizație refuzată sau un endpoint care nu răspunde. Un instantaneu lipsă, expirat sau corupt arată la fel peste tot, așa că în acest caz se afișează eroarea. Cu `--from`, se citește doar acel spațiu. Dacă ordonarea nu poate fi citită, se folosește `home`.

## Starea fiecărei destinații

`rdc backup status` afișează un rând pentru fiecare destinație: spațiul, ultima execuție și rezultatul ei, cel mai nou instantaneu, rezultatul ultimei verificări și dacă este activată curățarea. Cel mai nou instantaneu poate fi al oricărui depozit de pe sistem, așa că încă două coloane numesc depozite individuale: `stopped` le listează pe cele al căror backup propriu este întârziat, iar `noBackup` pe cele fără un backup propriu. Un backup oprit încheie comanda cu codul de ieșire 1. Unul lipsă nu, pentru că un plan poate omite intenționat un depozit. Pentru un spațiu despre care contul nu poate raporta se afișează `-`, iar verificarea execuțiilor ratate se face pentru fiecare spațiu.

## Cotă și curățare

Spațiile găzduite se iau în calcul în cota planului după octeții fizici unici stocați, afișați de `rdc backup usage`. Octeții dintr-un bucket al clientului nu se iau în calcul, dar metadatele păstrate pentru el sunt contorizate ca la un spațiu găzduit.

Un spațiu cu curățarea dezactivată păstrează toate obiectele. Instantaneele expirate nu mai sunt oferite pentru restaurare, iar bucketul crește până când același id este înregistrat din nou cu chei care permit ștergerea.

## Pagini conexe

- [Backup și restaurare](/ro/docs/backup-restore)
- [Păstrare și stocare](/ro/docs/backup-restore-retention)
- [Backupuri programate](/ro/docs/backup-restore-schedules)
