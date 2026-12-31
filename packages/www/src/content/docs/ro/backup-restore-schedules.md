---
title: "Backupuri programate"
description: "Definiți strategii de backup cu nume, legați-le de sisteme, implementați-le ca programări pe sistem și rulați, inspectați sau anulați backupuri."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: ro
sourceHash: "936f111711ac67ed"
---

# Backupuri programate

O strategie este o programare cu nume, cu un mod de backup, o limită opțională de lățime de bandă, filtre de depozite și o politică de păstrare. Strategiile se leagă de sisteme, iar o implementare transformă strategiile legate în temporizatoare programate pe sistem.

O configurare obișnuită este o strategie la cald, din oră în oră, pentru fiecare depozit original, plus una la rece, săptămânală, pentru depozitele care au nevoie de [instantanee consistente pentru aplicație](/ro/docs/backup-restore-cold). Celulele comune se stochează o singură dată.

## Definirea unei strategii

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Opțiune | Efect |
|--------|--------|
| `--destination <name>` | O etichetă pentru destinație. Adăugați `--target <storeId>` pentru a alege un spațiu de backup, vedeți [Destinații de backup](/ro/docs/backup-destinations) |
| `--cron <expression>` | Programarea, de exemplu `"0 2 * * *"` |
| `--mode <hot\|cold>` | Modul de backup |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Limite pentru încărcare, citire de pe disc și CPU. `none` le anulează pe ultimele două |
| `--include <repos>`, `--exclude <repos>` | Filtre separate prin virgulă. Setarea unuia îl șterge pe celălalt, iar `none` șterge un filtru |
| `--include-forks`, `--no-include-forks` | Face backup și forkurilor fiecărui depozit acoperit de strategie. Dezactivată implicit |
| `--retention <spec>` | De exemplu `last=7,daily=7,weekly=4,monthly=6`. `none` o elimină. Aplicațiile la care ajunge sunt descrise în [Declararea unei politici](/ro/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Vedeți [Backupuri de nivel critic](/ro/docs/backup-restore-critical) |
| `--enable`, `--disable` | Activează sau dezactivează strategia |

Numele necunoscute sunt refuzate la salvarea strategiei.

Listați și inspectați cu `rdc backup strategy list` și `rdc backup strategy show <name>`. Eliminați cu `rdc backup strategy remove <name>`, adăugați `--unbind` pentru a o desprinde de toate sistemele sau `--destination <name>` pentru a elimina o singură destinație.

## Originale și forkuri

O strategie face backup originalelor. Un fork este o copie de lucru, deci backupul lui este opțional. Fără `--include`, o strategie acoperă tot ce se află în datastore, cu excepția forkurilor înregistrate în configurație. Un depozit pe care configurația nu îl cunoaște rămâne acoperit.

| Ce intră în backup | Folosiți |
|------------|-----|
| Un original | `--include orders` |
| Un fork | `--include orders:test` |
| Un original și forkurile lui | `--include 'orders:*'` |
| Toate forkurile | `--include-forks` |

`--include` limitează o strategie la numele pe care le listează. Ca să adăugați un fork la o strategie care acoperă tot, dați-i forkului o țintă cu `--repo-rpo orders:test=24h` sau folosiți o a doua strategie. `--exclude orders` lasă deoparte originalul, iar `--exclude 'orders:*'` și forkurile lui.

Crearea, ștergerea sau promovarea unui fork cu rdc pe un calculator actualizează programarea implementată. Aceasta rămâne neschimbată după o comandă care a rulat prin serviciul găzduit, cât timp rulează un backup și atunci când temporizatoarele nu numesc niciun server de conturi. În aceste cazuri rdc vă anunță, iar `rdc backup schedule -m server-1` o actualizează. După o promovare, originalul își păstrează backupurile, acum cu datele promovate.

Când originalul este șters sau un fork este redenumit în configurație, forkul poate deveni un original pe care temporizatoarele îl lasă în continuare deoparte. `rdc backup status` numește o asemenea aplicație și se încheie cu codul 1.

O programare implementată cu rdc 4.0.1 face backup și forkurilor. Rulați o dată `rdc backup schedule -m server-1` după actualizare, din configurația cu care a fost implementată. Comanda afișează mai întâi originalele care rămân și forkurile care sunt lăsate deoparte, iar `--dry-run` afișează același lucru fără nicio modificare. Forkurile care intrau în backup până atunci sunt numite într-un avertisment, cu id-urile lor, pentru că o altă configurație poate avea unul dintre ele ca original. Instantaneele deja stocate nu sunt șterse.

Actualizați rdc pe toate calculatoarele care folosesc în comun configurația înainte de a folosi `--include-forks`: rdc 4.0.1 pierde această setare când salvează configurația.

## Legare și implementare

O strategie care nu este legată de niciun sistem nu se implementează niciodată. Legarea modifică doar configurația locală, deci sistemul rămâne neatins până la o implementare.

1. Legați: `rdc backup strategy bind hourly-hot --machine server-1`. Anulați cu `unbind`.
2. Previzualizați: `rdc backup schedule -m server-1 --dry-run`. Comanda listează fiecare strategie ca `created`, `updated`, `unchanged` sau `removed`.
3. Implementați: `rdc backup schedule -m server-1`. Rulați din nou după fiecare modificare a unei strategii sau a unei legări. După ce ultima strategie a fost dezactivată sau dezlegată, comanda elimină temporizatoarele de pe sistem. Până când o rulați, ele funcționează în continuare. Comanda întreabă mai întâi, pentru că astfel se opresc toate backupurile planificate de acolo, iar temporizatoarele altei configurații pot arăta la fel. Un script confirmă cu `--adopt-origin`.

Implementarea modifică doar programările al căror conținut s-a schimbat, deci o repetare nu face nimic. Dacă rulează un backup pentru o strategie care urmează să se schimbe, implementarea se oprește cu indicația de a-l anula sau de a transmite `--force`, care aplică modificarea la următoarea declanșare fără a opri execuția. `--reset-failed` șterge de pe sistem evidența execuțiilor eșuate anterior după o implementare reușită și este dezactivată implicit, astfel încât eșecurile anterioare rămân vizibile pentru alerte.

Implementarea compară noile temporizatoare cu cele de pe sistem. Numește fiecare original care ar primi backup mai rar, cu cel mai lung interval sau numărul de backupuri pe săptămână, înainte și după. Mai multe backupuri în decurs de o oră contează ca unul. O persoană este anunțată și implementarea continuă, iar un agent AI este refuzat. O oră setată chiar pe sistem, cu `systemctl edit`, rămâne în vigoare și nu este comparată.


## Rulare, inspectare și anulare

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` pornește un backup acum, chiar dacă nu este implementat niciun temporizator. `status` arată temporizatoarele, rezultatele recente și câte un rând pentru fiecare destinație și numește fiecare depozit al cărui backup propriu s-a oprit. Un fork pe care nu îl acoperă nicio programare este listat ca opțional și nu reprezintă o constatare. Omiteți numele strategiei pentru a acționa asupra tuturor.

## Depozitele mari în afara strategiilor frecvente

Un depozit mare, care poate fi regenerat integral, sau unul al cărui backup ar dura mai mult decât intervalul își are locul într-o strategie săptămânală prin `--include`, deoarece o depășire face să se piardă toate declanșările temporizatorului din timpul ei ([Instantanee la rece](/ro/docs/backup-restore-cold)). Adesea este suficient un backup doar al surselor brute.

## Spațiul din pool și întreruperile

Fiecare execuție lucrează pe un instantaneu momentan al datastore-ului, așa că datele sunt consistente cât timp depozitele continuă să scrie. Până la încheierea execuției, acel instantaneu reține blocuri partajate, deci ștergerile și [operațiile trim](/ro/docs/repositories-storage#reclaim-space-with-trim) eliberează mai puțin spațiu. [Raportul privind starea stocării](/ro/docs/monitoring#storage-health) arată cât este reținut. O oprire sau o repornire întrerupe transferul, iar următoarea execuție continuă de la celulele deja stocate.

## Pagini conexe

- [Backup și restaurare](/ro/docs/backup-restore)
- [Destinații de backup](/ro/docs/backup-destinations)
- [Păstrare și stocare](/ro/docs/backup-restore-retention)
