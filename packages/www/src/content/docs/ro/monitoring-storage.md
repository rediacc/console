---
title: "Monitorizare: starea stocării și scrub"
description: "Citiți raportul privind starea stocării pentru cotă, spațiu partajat și recuperabil și verificați scrubul săptămânal de integritate al datastore-ului."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: ro
sourceHash: "11b9b44331887555"
---

# Monitorizare: starea stocării și scrub

Un depozit ocupă pe disc numai cât au datele pe care le conține, iar forkurile partajează cu părintele datele neschimbate. Raportul privind starea stocării arată cât costă de fapt fiecare depozit în pool, iar scrubul săptămânal detectează coruperea silențioasă a datelor.

## Raportul privind starea stocării

```bash
rdc machine status server-1 --storage-health
```

| Coloană | Semnificație |
|---|---|
| Quota | Dimensiunea maximă până la care poate crește depozitul |
| Allocated | Cât ocupă depozitul în pool acum |
| Unique | Date deținute numai de acest depozit |
| Shared | Date partajate cu forkurile și cu alte depozite înrudite |
| Reclaimable | Spațiu alocat care nu mai este folosit; [`rdc repo trim`](/ro/docs/repositories-storage#reclaim-space-with-trim) îl returnează. `-` când depozitul este demontat |
| Discards | Dacă spațiul eliberat în depozit se întoarce în pool |
| Divergence | Partea din depozit care este numai a lui |
| Frag | Scor de fragmentare; informativ |

Cota și alocarea diferă intenționat. Un depozit cu o cotă de 20 GB care stochează 6 GB costă în pool aproximativ 6 GB, așa că suma cotelor poate depăși dimensiunea poolului.

Sub tabel, un rezumat al poolului arată gradul de umplere și cât spațiu țin ocupat instantaneele de backup. Cât timp rulează un backup, instantaneul lui referă în continuare datele partajate, așa că ștergerile și operațiile trim eliberează mai puțin spațiu până la încheierea ciclului. Instantaneele rămase de la backupuri întrerupte sunt eliminate automat sau cu `rdc machine prune`. Un al doilea rezumat dă dimensiunea virtuală, datele unice, datele partajate și eficiența. O eficiență de aproape 100% este normală pentru multe forkuri ale aceluiași părinte.

Scanarea durează între 5 și 15 secunde.

### Despre fragmentare

Coloana Frag arată valori mari la sarcini de lucru cu baze de date și containere și nu prezice viteza de citire pe SSD-uri. Intenționat nu există o comandă de defragmentare: defragmentarea ar opri partajarea datelor între forkuri și instantanee și ar putea umfla utilizarea poolului.

## Scrubul săptămânal

Fiecare sistem rulează săptămânal un scrub de integritate al datastore-ului, duminica la 02:00, ora sistemului, cu o întârziere aleatoare de până la o oră și cu prioritate I/O de inactivitate. Estimați aproximativ 8 minute la 100 GB pe SSD. Programarea se face automat la instalarea sau actualizarea agentului Rediacc.

Ultimul rezultat apare ca `scrub_status` în `rdc machine status server-1 --system --output json`.

| Stare | Semnificație |
|---|---|
| `ok` | Ultimul scrub nu a găsit erori |
| `never_run` | Scrubul este programat, dar nu a rulat încă |
| `overdue` | Ultimul scrub a avut loc acum mai mult de 14 zile |
| `errors_found` | Sume de control nepotrivite; consultați `total_errors` și `uncorrectable` |
| `failed` | Scrubul s-a încheiat cu o eroare |

Blocurile necorectabile nu pot fi reparate, pentru că un datastore pe un singur disc nu păstrează o a doua copie. Restaurați depozitul afectat din cel mai recent backup ([Backup și restaurare](/ro/docs/backup-restore)).

### Pornirea imediată a unui scrub

După o pană de curent sau o migrare de disc:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Comanda se încheie când scrubul este gata și nu afișează niciun rezultat. Citiți rezultatul în `scrub_status`.

## Pagini conexe

- [Monitorizare](/ro/docs/monitoring)
- [Depozite](/ro/docs/repositories)
- [Limite și cote](/ro/docs/limits)
