---
title: "Reguli pentru migrarea live"
description: "Ce face rdc cu --checkpoint și --skip-checkpoint în această versiune și ce cerea opțiunea până acum."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: ro
sourceHash: "9bf150bef905c00f"
---

# Reguli pentru migrarea live

> Opțiunea `--checkpoint` nu este acceptată în această versiune. Aplicația pornește de pe discul ei. Această pagină descrie ce s-ar putea întoarce într-o versiune ulterioară.

| Comandă | Efect |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Este refuzată în această versiune. Aplicația pornește de pe discul ei. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Este refuzată în această versiune. Aplicația pornește de pe discul ei. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Este refuzată în această versiune. Aplicația pornește de pe discul ei. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Este refuzată în această versiune. Aplicația pornește de pe discul ei. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Este refuzată în această versiune. Aplicația pornește de pe discul ei. |
| `rdc repo up <repo> --skip-checkpoint` | Nu are niciun efect în această versiune: aplicația pornește întotdeauna de pe discul ei. |

## Într-o versiune ulterioară

Opțiunea s-ar putea întoarce într-o versiune ulterioară. Iată ce cerea până acum.

Mecanismul de punct de control și restaurare (CRIU) salvează starea memoriei containerelor pornite, pentru ca ele să continue de unde s-au oprit, pe același sistem sau pe altul. Se activează separat pentru fiecare container, iar aplicațiile trebuie să tolereze resetarea conexiunilor provocată de o restaurare.

### Activarea printr-o etichetă

Adăugați `rediacc.checkpoint=true` la fiecare container al cărui proces trebuie să își păstreze starea. Containerele fără etichetă, cum sunt bazele de date și cache-urile, pornesc de la zero și își revin prin propriile mecanisme (un jurnal write-ahead sau un fișier append-only). CRIU este instalat de `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Nu setați manual capabilitățile CRIU. `renet compose` adaugă minimul de care are nevoie un container etichetat: un set mic de capabilități suplimentare, fără restricții AppArmor și spațiul de nume de utilizatori al gazdei. Containerele fără etichetă păstrează configurația implicită, mai strictă. Profilul seccomp implicit al Docker rămâne activ.

### Fluxuri cu punct de control

`repo up` restaurează automat datele punctului de control când acestea există. Imaginea de memorie este restaurată numai dacă pe disc nu a mai rulat nimic de când a fost creată. Altfel, aplicația pornește de pe discul ei, iar rdc anunță acest lucru. Restaurarea respectă `depends_on` din compose: mai întâi pornesc bazele de date și trec verificarea de stare, apoi sunt restaurate containerele de aplicație etichetate.

Procesele restaurate care folosesc adresele părintelui ajung în schimb la serviciile proprii ale forkului, deci folosesc datele forkului și niciodată pe cele ale părintelui.

### Aplicații care rezistă unei restaurări

- **Conexiunile TCP nu mai sunt valabile după o restaurare.** Niciun flux acceptat nu păstrează conexiunile stabilite, deci orice conexiune persistentă (pool-uri de baze de date, websocket-uri, cozi) trebuie să trateze `ECONNRESET` și să se reconecteze.
- Folosiți biblioteci de pool de conexiuni care se reconectează automat.
- Adăugați o plasă de siguranță pentru erorile de socket nevalabil generate în interiorul bibliotecilor, de exemplu un handler `uncaughtException` în Node.js.
- Nu modificați politicile de repornire. Sunt gestionate automat.
- Conectați-vă la alte servicii după numele serviciului, nu după numele DNS din Docker.

[Șablonul heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) este o implementare de referință.

### Limitele pentru punctele de control și restaurare

Punctele de control au următoarele constrângeri:

- **Kernel.** Linux 6.1 sau mai nou pe ambele sisteme.
- **Rețea de tip host.** Pentru containerele cu configurații de rețea personalizate nu se poate crea un punct de control.
- **Memorie.** Punctul de control are dimensiunea memoriei rezidente a procesului. Un proces care păstrează 4 GB în cache produce un punct de control de 4 GB.
- **Fork în funcționare pe același sistem.** `rdc repo fork <name> --tag <tag> --checkpoint` urmat de `rdc repo up` funcționează cât timp depozitul părinte rulează. Procesele restaurate sunt redirecționate de la adresele părintelui la cele proprii ale forkului, iar prima refolosire a unei conexiuni TCP restaurate eșuează în continuare.

## Pagini conexe

- [Regulile Rediacc](/ro/docs/rules-of-rediacc)
- [Backup și restaurare](/ro/docs/backup-restore)
- [Depozite](/ro/docs/repositories)
- [Tutorial de migrare live](/ro/docs/tutorial-live-migration)
