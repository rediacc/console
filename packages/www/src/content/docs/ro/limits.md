---
title: Limite și cote
description: >-
  Referință pentru limitele, valorile maxime și cotele care se aplică depozitelor,
  serviciilor, rețelei și stocării Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: ro
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Limite și cote

Această pagină adună limitele de care trebuie să țineți cont la o implementare. Trei sunt fixe și nu se schimbă odată cu hardware-ul: 61 de servicii pe depozit, versiunea minimă 6.1 a kernelului Linux și plafonul Let's Encrypt pentru numărul de certificate pe domeniu. Celelalte sunt flexibile și cresc odată cu sistemul. Valorile care depind de plan (dimensiunea depozitului, utilizatorii, depozitele, stocarea de backup găzduită) sunt pe [pagina de prețuri](/ro/pricing).

## Servicii pe depozit

Un depozit rulează cel mult **61 de servicii** simultan. Fiecare serviciu primește propria adresă IP privată, iar blocul de adrese al unui depozit are 61 de locuri. Atingerea plafonului indică de obicei o problemă de arhitectură: mutați containerele auxiliare și agenții de monitorizare într-un depozit separat sau reduceți numărul de procese independente.

## Depozite și forkuri

Nu există un plafon fix pentru numărul de depozite pe sistem. Decid discul, RAM-ul și CPU-ul:

| Resursă | Efect |
|---|---|
| Disc | Fiecare depozit este criptat și stocat în pool-ul datastore-ului, iar toate depozitele trebuie să încapă în el |
| RAM | Fiecare depozit pornit își lansează propriul daemon Docker și propriile containere |
| CPU | Pornirile, backupurile și forkurile în paralel adaugă o încărcare temporară |

Sistemele cu 32 GB de RAM și 500 GB de stocare rulează în mod obișnuit 100 de depozite sau mai multe. Nici forkurile nu au o limită. Un fork împarte datele neschimbate cu sursa, are propriile adrese și propriul daemon Docker și ocupă spațiu pe disc numai pentru datele scrise după creare.

## Dimensiunea datastore-ului și a depozitului

Datastore-ul este un pool de dimensiune fixă, creat la configurarea sistemului. Nu crește niciodată singur.

- Minimul recomandat este de 50 GB, iar maximul este dat de dimensiunea discului.
- [Măriți pool-ul](/ro/docs/setup-datastore#grow-a-datastore) manual. Cel creat la configurarea sistemului crește în timp ce este în uz, unul local suplimentar offline.
- Pool-ul necesită **kernel Linux 6.1 sau mai nou**.

Fiecare depozit are o dimensiune maximă stabilită la creare, implicit 10 GB. Modificați-o manual cu `rdc repo resize` sau setați o [politică automată de dimensiune](/ro/docs/repositories-storage#automatic-size-policy), pentru ca sistemul să îl mărească în timp ce rulează, până la un plafon explicit. Numai depozitele cresc automat, niciodată pool-ul. Un depozit ocupă doar ce s-a scris, iar [`repo trim`](/ro/docs/repositories-storage#reclaim-space-with-trim) returnează pool-ului spațiul eliberat. Suma cotelor poate depăși pool-ul, așa că urmăriți [raportul privind starea stocării](/ro/docs/monitoring#storage-health).

## CLI

| Limită | Valoare |
|---|---|
| Comenzi `rdc` simultane pe sistem | Nelimitate; fiecare își deschide propria conexiune SSH |
| Porniri de depozite în paralel (`repo up --all`) | 3 implicit, se stabilește cu `--concurrency` |
| Durata unei sesiuni `rdc` | Fără expirare |

## Pagini conexe

- [Porturi, rute și certificate](/ro/docs/limits-networking)
- [Limite și cotă pentru backupuri](/ro/docs/limits-backups)
- [Sisteme acceptate și limitele punctelor de control](/ro/docs/limits-platform)
- [Cerințe](/ro/docs/requirements)
