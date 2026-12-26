---
title: "Monitorizare: reparare"
description: "Aplicați remedierile sigure pentru constatările privind starea sistemelor și depozitelor, stabiliți o fereastră de mentenanță și rezolvați coliziunile de provocări ACME."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: ro
sourceHash: "c839e2225723c3cc"
---

# Monitorizare: reparare

`rdc machine health` doar raportează. `rdc machine repair` acționează asupra constatărilor care au o remediere sigură, apoi verifică din nou sistemul. Fiecare remediere confirmă mai întâi că problema încă există, deci a doua execuție raportează că nu este nimic de făcut.

## Rularea unei reparări

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Rulați cu `--dry-run` pentru a vedea ce s-ar executa.
2. Rulați fără această opțiune pentru a aplica remedierile permise implicit.
3. Citiți verificarea de la final. Codul de ieșire este `0` când nu mai rămâne nimic, `1` când rămân avertismente sau elemente pe care le poate rezolva numai operatorul și `2` când rămâne o eroare sau o constatare critică ori o remediere a eșuat. Repararea nu se încheie niciodată cu `3`.

Fiecare acțiune este scrisă în jurnalul sistemului sub eticheta `rediacc-repair` și apare în lista `actions` din `--output json`.

## Clase de remedieri

| Clasă | Comportament |
|---|---|
| `auto-safe` | Rulează implicit |
| `auto-with-backup` | Rulează numai cu `--with-backup`, după un instantaneu reușit; un instantaneu eșuat anulează remedierea |
| `operator-only` | Nu rulează niciodată. Comanda afișează ce trebuie rulat manual |

Orice acțiune care șterge date denumite explicit sau cheltuie bani este `operator-only`.

| Constatare | Remediere |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, apoi ștergerea containerelor oprite, a volumelor orfane și a imaginilor nefolosite |
| `container.unhealthy`, `container.restart-loop` | Repornirea containerului |
| Un serviciu Rediacc rulează încă o versiune înlocuită (codul se termină în `.binary.replaced`) | Repornirea serviciilor depozitelor afectate (numai în fereastra de mentenanță) |
| `cert.expiry.near` | Repornirea proxy-ului, ca să reîncerce reînnoirea |
| `acme.challenge.cname-shared` | Adăugarea unei înregistrări de ancorare ACME (mai jos) |
| `repo.health.warning`, `repo.health.error` | Rularea funcției `repair()` a depozitului |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Se afișează o comandă de rulat |

Constatările fără remediere, cum ar fi erorile SMART, temperatura, memoria și o verificare de backup eșuată, sunt doar raportate. Curățarea nu atinge niciodată directoarele home ale utilizatorilor hub.

## Fereastra de mentenanță

Unele remedieri rulează numai în fereastra de mentenanță a sistemului, scrisă `HH:MM-HH:MM` în UTC (poate trece peste miezul nopții). Un sistem fără fereastră stabilită nu le rulează niciodată singur.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` vă permite să rulați manual remedierile rezervate ferestrei.

## Repararea unui depozit

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Comanda rulează funcțiile `repair()` declarate de un Rediaccfile ([Servicii](/ro/docs/services)), cu aceleași clase. O funcție `repair()` fără declarație este `operator-only` și rulează numai după o confirmare sau cu `--yes`. Starea este verificată din nou după aceea, iar codul de ieșire urmează nivelul final: `0` în regulă sau fără verificare, `1` avertisment, `2` eroare sau reparare eșuată.

## Coliziuni de provocări ACME

O înregistrare DNS wildcard de tip CNAME face ca fiecare nume `_acme-challenge.<host>` să o urmeze, așa că reînnoirile de certificate intră în coliziune. Remedierea adaugă o înregistrare TXT cu valoarea `rediacc-acme-anchor` la fiecare nume aflat în coliziune, folosind tokenul Cloudflare al proxy-ului, apoi repornește proxy-ul. Înregistrările existente nu sunt modificate niciodată. Remedierea rulează și în timpul `rdc machine infra push`.

Pentru o delegare intenționată, de exemplu `_acme-challenge.mail.example.com` care indică altă zonă, treceți numele certificatului în `ACME_DELEGATED_NAMES` din fișierul `config.env` al proxy-ului. Numele din listă nu sunt niciodată ancorate sau raportate. Fără un token Cloudflare utilizabil, o delegare lasă constatarea `operator-only`. Când verificarea nu poate rezolva un nume, raportează `acme.challenge.unknown` ca avertisment.

## Pagini conexe

- [Monitorizare](/ro/docs/monitoring)
- [Servicii](/ro/docs/services)
- [Depozite](/ro/docs/repositories)
