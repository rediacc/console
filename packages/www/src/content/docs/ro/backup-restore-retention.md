---
title: "Păstrarea și stocarea backupurilor"
description: "Declarați cât istoric de instantanee se păstrează, amânați cererile distructive și citiți stocarea activă și cea în așteptare."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: ro
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Păstrarea și stocarea backupurilor

Serverul aplică regulile de păstrare în spațiul de fragmente (chunk store), așa că nu este nevoie de o curățare pe partea clientului. O politică aparține unei linii de depozite: un depozit și forkurile lui au un istoric comun, iar o politică setată pe nume acoperă toată familia. Fiecare flux de backup (un depozit pe un sistem) este protejat și separat, astfel încât aplicarea regulilor nu elimină niciodată cele mai noi instantanee ale unui flux sau ancora lui curentă, iar un fork care își curăță istoricul nu poate consuma minimul păstrat pentru alt flux.

Când nu este declarată nicio politică, se aplică una implicită a serverului sau a planului.

## Declararea unei politici

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Citiți politica în vigoare și proveniența ei cu `rdc backup retention my-app`. Fără un nume, comanda listează numai politicile care au fost setate, cu o aplicație și forkurile ei pe o singură linie.
2. Rulați `preview` ca să vedeți ce ar șterge următoarea curățare și cât spațiu ar elibera. Nu se șterge nimic.
3. Rulați `set` cu cel puțin o regulă. `set` înlocuiește toate regulile, așa că transmiteți de fiecare dată întreaga politică. `set` fără reguli este refuzat.
4. Rulați `clear` ca să reveniți la politica implicită. Se aplică atunci politica implicită, iar aceasta șterge și backupuri mai vechi. Cu o fereastră de ștergere amânată, modificarea poate intra în vigoare mai târziu.

| Regulă | Păstrează |
|------|-------|
| `--keep-last <n>` | Cele mai recente instantanee |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Cel mai nou instantaneu din fiecare oră, zi, săptămână, lună sau an, pentru numărul de perioade indicat |
| `--keep-within <duration>` | Toate instantaneele aflate în acest interval față de cel mai nou din flux, de exemplu `24h` |
| `--stream <id>` | Aplică politica unui singur flux |

O strategie poate conține politica pentru depozitele ei: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, iar `--retention none` o elimină. Politica ajunge la aplicațiile pe care le acoperă strategia însăși. O strategie care acoperă numai un fork nu setează nicio politică, deoarece un fork are istoric comun cu aplicația lui. Din același motiv, o politică pe o aplicație elimină și backupurile vechi ale forkurilor ei.

Când două strategii cu politici diferite acoperă aceeași aplicație, nu se trimite niciuna dintre politici, iar `rdc backup schedule` numește ambele strategii. Dați-le același `--retention`, scoateți aplicația dintr-una dintre ele sau setați o politică pentru aplicația însăși cu `retention set`. O politică deja în vigoare rămâne în vigoare până atunci, iar `rdc backup retention clear my-app` revine la politica implicită.

Sunt protejate și cele mai noi instantanee care au trecut o verificare, consultați [Verificarea și repararea](/ro/docs/backup-restore-verify).

Un singur instantaneu se șterge cu `rdc backup snapshots delete my-app <snapshot-id>`. Datele folosite numai de el sunt eliminate la 7 zile după [termenul de așteptare pentru ștergeri](#delayed-destruction). Un instantaneu al unui fork este refuzat sub numele aplicației lui, deci indicați forkul, de exemplu `my-app:test`. Când depozitul unui instantaneu nu mai este în configurație, instantaneul trebuie șters de o persoană, dintr-un terminal, tastând id-ul instantaneului.

## După ștergerea unui depozit

| Ce s-a șters | Backupurile sale din cloud |
|---------|-------------------|
| O aplicație, de către o persoană care aprobă ștergerea cu o cheie de acces | Rămân așa cum sunt până la 7 zile după ce sistemul renunță la disc sau până la încheierea [termenului de așteptare pentru ștergeri](#delayed-destruction), dacă aceasta are loc mai târziu. Apoi cele mai noi 3 din fiecare flux se păstrează 90 de zile, după care expiră |
| O aplicație, de către un script sau un AI, ori fără acea aprobare | Rămân și se contorizează în cota planului până când le șterge o persoană |
| O aplicație, cu `rdc repo delete my-app --now --purge-backups` | Toate se șterg când se încheie termenul de așteptare, inclusiv cele ale forkurilor ei. Numai o persoană poate face acest lucru. Într-un script, aplicația este ștearsă, backupurile ei rămân, iar comanda se încheie cu o eroare care arată comanda cu care o persoană le șterge |
| Un fork | Rămân și se contorizează în cota planului până când le șterge o persoană sau le elimină politica de păstrare a aplicației |

Sistemul păstrează discul unei aplicații cel puțin 7 zile, sau deloc cu `--now`.

Instantaneele unui fork șters sunt stocate împreună cu cele ale aplicației lui. O persoană le șterge unul câte unul, ca mai sus. `rdc backup purge my-app` le șterge pe toate deodată, împreună cu toate backupurile aplicației, când se încheie termenul de așteptare pentru ștergeri.

### Aplicația este deja ștearsă

După o ștergere cu `--now`, `rdc backup purge my-app` funcționează în continuare. După orice altă ștergere, numele aplicației nu mai este în configurație, așa că backupurile ei se șterg după id:

```bash
rdc backup purge --lineage <id>
```

1. Luați comanda cu id-ul din rezultatul afișat la ștergere sau rulați `rdc backup purge my-app`, care o indică. `rdc backup usage` listează și el id-urile.
2. Tastați id-ul încă o dată când vi-l cere comanda.
3. Ca să anulați înainte de încheierea termenului de așteptare, rulați aceeași comandă cu `--cancel`.

Când forkuri ale aplicației sunt încă în configurație, backupurile lor se șterg și ele, iar acest lucru îl poate face numai o persoană, dintr-un terminal. Fără backupurile ei, o aplicație poate fi totuși readusă cu `rdc repo undelete` cât timp sistemul ei păstrează discul.

## Ștergere amânată

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Cu o fereastră de `D` zile (de la 0 la 30, implicit 7), ștergerea unui instantaneu, eliminarea definitivă a unui depozit (`rdc backup purge`) și o modificare a politicii care păstrează mai puțin așteaptă toate `D` zile și pot fi anulate până atunci cu `undelete` sau `purge --cancel`. Un instantaneu șters poate fi restaurat în continuare cât timp așteaptă, iar proprietarul și administratorii sunt anunțați imediat. O modificare care păstrează mai mult se aplică imediat. O eliminare definitivă (purge) șterge datele când se încheie fereastra. După ștergerea unui instantaneu sau o modificare care păstrează mai puțin, datele sunt eliminate la `D + 7` zile după cerere.

Limite: fereastra este impusă de serverul de conturi, nu de stocarea de obiecte, deci nu este vorba de stocare WORM. Nu protejează împotriva unui proprietar sau administrator care așteaptă până la expirarea ei și nici împotriva pierderii stocării înseși când există o singură destinație.

## Stocarea activă și cea în așteptare

`rdc backup usage` raportează două valori. Stocarea activă este ceea ce pot restaura instantaneele păstrate și numai ea se ia în calcul la cota planului. Stocarea în așteptare este cea pe care niciun instantaneu păstrat nu o mai folosește. Este ținută într-o perioadă de grație de 7 zile înainte de ștergere și nu este facturată.

Stocarea în așteptare este plafonată la dublul cotei planului. Peste plafon, unui flux care a finalizat un backup cu mai puțin de 60 de minute în urmă i se refuză o încărcare nouă până când stocarea în așteptare se golește, iar execuția își ratează [ținta de protecție](/ro/docs/backup-restore-critical). Un flux care rulează la o oră sau mai rar nu este refuzat niciodată. `rdc backup reconcile --check` compară registrul octeților stocați cu spațiul de stocare și se încheie cu codul 1 dacă există o diferență.

## Pagini conexe

- [Backup și restaurare](/ro/docs/backup-restore)
- [Curățare](/ro/docs/pruning)
- [Destinații de backup](/ro/docs/backup-destinations)
