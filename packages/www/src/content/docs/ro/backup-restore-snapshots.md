---
title: "Instantanee de backup"
description: "Cum funcționează instantaneele din spațiul de fragmente, cât consumă din cotă și ce nu promit."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: ro
sourceHash: "0d7c86a79b40bf93"
---

# Instantanee de backup

Un instantaneu este o copie completă și criptată a unui depozit la un anumit moment. Datele pe care spațiul de backup le deține deja nu se încarcă niciodată a doua oară. Proprietățile de mai jos decurg de aici.

## Proprietăți

- **Costă doar modificările.** Prima execuție încarcă toate datele scrise. Execuțiile următoare încarcă doar datele care s-au modificat și pe care spațiul nu le are deja.
- **Datele identice se stochează o singură dată.** Instantaneele își partajează datele nemodificate, la fel ca un depozit și [forkurile sale](/ro/docs/tutorial-forking).
- **Restaurările nu devin mai lente în timp.** Fiecare instantaneu se restaurează direct, fără să reia un lanț de incremente. Spațiul care nu a fost scris niciodată rămâne gol, așa că o restaurare ocupă pe disc doar cât au nevoie datele.
- **Fiecare instantaneu este independent.** Nu trebuie păstrat niciun backup complet și niciun increment defect nu le invalidează pe cele ulterioare.
- **Verificarea compară fiecare fragment stocat cu suma sa de control.** Consultați [Verificare și reparare](/ro/docs/backup-restore-verify).
- **O execuție întreruptă se reia.** Datele care au ajuns deja nu se trimit din nou.

## Comenzi

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Opțiune | Efect |
|--------|--------|
| `--dry-run` | Doar planificare. Necesită în continuare licența și un server de conturi |
| `--cold` | Oprește containerele în timpul înghețării. Consultați [Instantanee la rece](/ro/docs/backup-restore-cold). Nu se poate combina cu `--dry-run` |
| `--reseed` | Nu se bazează pe ancora locală și încarcă inventarul complet. Datele se numără din nou în cotă |
| `--accept-identity-change` | Ia imaginea drept noua referință după ce identitatea de criptare a depozitului se schimbă sau depozitul se micșorează. O execuție programată nu folosește niciodată această opțiune |
| `--bwlimit <rate>` | Limită de încărcare, implicit nelimitată |
| `--read-bwlimit <rate>` | Limită pentru citirea imaginii de pe disc (implicit `50M`, `0` = nelimitată) |
| `--parallelism <n>` | Fragmente încărcate simultan (implicit 4) |
| `--hash-parallelism <n>` | Procese de calcul al sumelor (implicit 1, `0` = unul pentru fiecare CPU, până la 16) |
| `--cpu-limit <percent>` | Plafon de CPU, 1-100 (implicit 50) |

## Cost

Cota numără octeții fizici unici stocați după deduplicare, astfel că treizeci de instantanee ale unui depozit care se schimbă lent costă aproape cât unul. `rdc backup usage` afișează octeții stocați în raport cu cota. Limitele fiecărui plan sunt pe [pagina de prețuri](/ro/pricing). Un sistem cu licență Free nu are backup găzduit, iar comenzile de backup îl refuză cu un mesaj care recomandă trecerea la un plan superior.

## Ce nu promite un instantaneu

- **Câte un singur depozit pe rând.** Două depozite care depind unul de altul nu sunt capturate ca o pereche coordonată.
- **Nu este replicare continuă.** Scrierile de după ultimul instantaneu se pot pierde.
- **Nu este WORM certificat.** Celulele pot fi doar create, nu și suprascrise, autorizația unui sistem nu permite ștergerea, iar ștergerea se face pe server, conform regulilor de păstrare. Astfel, un sistem compromis nu își poate distruge backupurile, dar aceasta nu este o certificare de conformitate.

## Pagini conexe

- [Backup și restaurare](/ro/docs/backup-restore)
- [Destinații de backup](/ro/docs/backup-destinations)
- [Păstrare și stocare](/ro/docs/backup-restore-retention)
