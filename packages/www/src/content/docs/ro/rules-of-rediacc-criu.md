---
title: "Reguli pentru migrarea live"
description: "Etichetați containerele pentru punct de control și restaurare și scrieți aplicații care rezistă unei restaurări."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: ro
sourceHash: "2ad4f41271fe5115"
---

# Reguli pentru migrarea live

Mecanismul de punct de control și restaurare (CRIU) salvează starea memoriei containerelor pornite, pentru ca ele să continue de unde s-au oprit, pe același sistem sau pe altul. Se activează separat pentru fiecare container, iar aplicațiile trebuie să tolereze resetarea conexiunilor provocată de o restaurare.

## Activarea printr-o etichetă

Adăugați `rediacc.checkpoint=true` la fiecare container al cărui proces trebuie să își păstreze starea. Containerele fără etichetă, cum sunt bazele de date și cache-urile, pornesc de la zero și își revin prin propriile mecanisme (un jurnal write-ahead sau un fișier append-only). CRIU este instalat de `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Nu setați manual capabilitățile CRIU. `renet compose` adaugă minimul de care are nevoie un container etichetat: un set mic de capabilități suplimentare, fără restricții AppArmor și spațiul de nume de utilizatori al gazdei. Containerele fără etichetă păstrează configurația implicită, mai strictă. Profilul seccomp implicit al Docker rămâne activ.

## Fluxuri cu punct de control

| Comandă | Efect |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Salvează starea proceselor înainte de oprire. Următorul `repo up` o restaurează. Acesta este fluxul principal pe același sistem. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Capturează memoria și discul containerelor etichetate și transferă volumul. Restaurarea se face pe destinație. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Clonează într-un fork starea părintelui în funcțiune. `repo up` pe fork o restaurează, iar părintele continuă să ruleze. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Mută un depozit împreună cu starea proceselor. |
| `rdc repo up <repo> --skip-checkpoint` | Ignoră starea salvată și pornește de la zero. |

`repo up` restaurează automat datele punctului de control când acestea există. Restaurarea respectă `depends_on` din compose: mai întâi pornesc bazele de date și trec verificarea de stare, apoi sunt restaurate containerele de aplicație etichetate.

Procesele restaurate care folosesc adresele părintelui ajung în schimb la serviciile proprii ale forkului, deci folosesc datele forkului și niciodată pe cele ale părintelui.

## Aplicații care rezistă unei restaurări

- **Conexiunile TCP nu mai sunt valabile după o restaurare.** Niciun flux acceptat nu păstrează conexiunile stabilite, deci orice conexiune persistentă (pool-uri de baze de date, websocket-uri, cozi) trebuie să trateze `ECONNRESET` și să se reconecteze.
- Folosiți biblioteci de pool de conexiuni care se reconectează automat.
- Adăugați o plasă de siguranță pentru erorile de socket nevalabil generate în interiorul bibliotecilor, de exemplu un handler `uncaughtException` în Node.js.
- Nu modificați politicile de repornire. Sunt gestionate automat.
- Conectați-vă la alte servicii după numele serviciului, nu după numele DNS din Docker.

[Șablonul heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) este o implementare de referință.

## Pagini conexe

- [Regulile Rediacc](/ro/docs/rules-of-rediacc)
- [Backup și restaurare](/ro/docs/backup-restore)
- [Depozite](/ro/docs/repositories)
- [Tutorial de migrare live](/ro/docs/tutorial-live-migration)
