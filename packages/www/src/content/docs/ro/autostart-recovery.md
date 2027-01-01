---
title: "Pornire automată și recuperare"
description: "Cum pornesc depozitele automat odată cu sistemul, cum le readuce reconciliatorul periodic pe cele care se opresc mai târziu și cum verificați starea recuperării."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: ro
sourceHash: "03b14ffb143cdc05"
---

# Pornire automată și recuperare

Depozitele cu pornire automată pornesc singure odată cu sistemul. Dacă unul se oprește după aceea, un reconciliator periodic îl repornește, fără întrebări și fără repornire manuală. Activarea și dezactivarea pornirii automate sunt descrise în [Servicii: pornire automată la boot](/ro/docs/services-autostart).

## Cum funcționează pornirea automată

Activarea pornirii automate adaugă un fișier cheie aleator ca a doua metodă de deblocare a volumului criptat al depozitului, astfel încât sistemul îl montează fără cheia de disc. Cheia de disc funcționează în continuare la fel. La pornirea sistemului, unitatea `rediacc-autostart.service` montează fiecare depozit cu pornire automată, îi pornește daemonul Docker și rulează hookul `up()` din Rediaccfile. La oprire rulează `down()`, oprește Docker și închide volumele.

> **Notă de securitate:** fișierul cheie deschide depozitul fără cheia de disc. Oricine are drepturi root pe sistem poate monta depozitele cu pornire automată. Cântăriți acest risc în raport cu modelul de amenințare înainte de a activa pornirea automată pe depozite sensibile.

Depozitele create înainte de apariția deblocării rapide cu fișier cheie au nevoie la fiecare montare de câteva secunde pentru derivarea cheii. Conversia lor este o operațiune făcută de operator pe sistem, cu depozitul demontat.

## Reconciliatorul periodic

Pornirea automată se execută o singură dată, la pornirea sistemului, iar watchdogul routerului repornește numai containerele dintr-un depozit montat cu daemonul Docker în funcțiune. Reconciliatorul acoperă restul. Unitatea `rediacc-autostart-reconcile.timer` se declanșează aproximativ la fiecare 3 minute și verifică fiecare depozit cu pornire automată:

1. Este volumul montat?
2. Rulează daemonul Docker al depozitului?
3. Sunt serviciile lui pornite?

Când o verificare eșuează, reconciliatorul montează volumul, pornește daemonul și rulează `up()`, folosind fișierul cheie. Sunt sărite depozitele în stare bună, depozitele preluate de un [backup la rece](/ro/docs/backup-restore-cold) în curs și depozitele aflate în intervalul de așteptare.

| Nivel | Se ocupă de |
|-------|---------|
| Watchdogul routerului | Un container căzut într-un depozit în stare bună |
| Reconciliator | Un depozit al cărui volum sau daemon Docker a dispărut |

## Intervale de așteptare și marcaje de eșec

Un depozit care nu își revine este reîncercat cu întârzieri din ce în ce mai mari.

| Număr de eșecuri | Așteptare până la următoarea încercare |
|---------------|------------------------------|
| 1 | 1 minut |
| 2 | 2 minute |
| 3 | 5 minute |
| 4 | 15 minute |
| 5 | 30 de minute |
| 6 și peste | 60 de minute |

După 5 eșecuri consecutive, reconciliatorul scrie un fișier marcaj și înregistrează o eroare. Marcajul rezistă la rotirea jurnalelor și arată că depozitul are nevoie de atenția operatorului. Recuperarea automată continuă, cu o încercare la fiecare 60 de minute. O recuperare reușită elimină marcajul.

Cauze frecvente:

- O licență de depozit care nu este de încredere sau a expirat.
- Un fișier cheie șters, ceea ce nu mai lasă nicio cale de montare fără cheia de disc.
- Un Rediaccfile defect, de exemplu cu o eroare de sintaxă sau cu un `up()` care eșuează mereu.

## Verificarea recuperării

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Fiecare fișier marcaj poartă numele GUID-ului unui depozit. Găsiți numele corespunzător cu `rdc repo list`. După ce cauza este remediată, următoarea încercare are loc în cel mult 60 de minute. Ca să se încerce din nou chiar la următoarea declanșare a temporizatorului, ștergeți marcajul și așteptarea salvată:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Pagini conexe

- [Servicii: pornire automată la boot](/ro/docs/services-autostart)
- [Backup și restaurare](/ro/docs/backup-restore)
