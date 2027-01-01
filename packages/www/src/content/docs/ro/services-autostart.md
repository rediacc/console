---
title: "Pornire automată la boot"
description: "Montați depozitele și porniți automat serviciile lor atunci când un sistem pornește."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: ro
sourceHash: "9bc1fad33a3b86cb"
---

# Pornire automată la boot

Fără pornire automată, după repornirea unui sistem depozitele trebuie montate și pornite manual. Cu pornirea automată activată, sistemul montează depozitul la boot, pornește daemonul Docker al acestuia și rulează `up()`. La oprire rulează `down()`, oprește daemonii și închide volumele criptate.

Activarea pornirii automate salvează pe discul sistemului un fișier cu cheia depozitului. Oricine are acces root la sistem poate apoi monta depozitul fără cheia de disc. Cântăriți mai întâi acest lucru în raport cu modelul de amenințări.

## Activare și dezactivare

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Cheia de disc funcționează în continuare cât timp pornirea automată este activă. Dezactivarea elimină cheia salvată.

## După un transfer între sisteme

După `repo push`, `repo pull` sau o migrare, fișierul cu cheia de pe noul sistem nu mai corespunde. Când pornirea automată este activată, `rdc repo up` detectează acest lucru și generează din nou fișierul cu cheia, afișând `Refreshing keyfile credential for <guid>`. Cheia de disc nu se schimbă niciodată. Când pornirea automată este dezactivată, verificarea este omisă, iar un eșec nu blochează implementarea.

## Recuperarea după boot

Un proces periodic de reconciliere recuperează depozitele care se opresc după boot. Consultați [Pornire automată și recuperare](/ro/docs/autostart-recovery).

## Pagini conexe

- [Servicii](/ro/docs/services)
- [Pornire automată și recuperare](/ro/docs/autostart-recovery)
- [Depozite](/ro/docs/repositories)
