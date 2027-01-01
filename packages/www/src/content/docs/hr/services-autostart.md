---
title: "Automatsko pokretanje pri podizanju sustava"
description: "Automatski montirajte repozitorije i pokrećite njihove usluge kada se stroj pokrene."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: hr
sourceHash: "9bc1fad33a3b86cb"
---

# Automatsko pokretanje pri podizanju sustava

Bez automatskog pokretanja repozitorije nakon ponovnog pokretanja stroja treba ručno montirati i pokrenuti. S uključenim automatskim pokretanjem stroj pri podizanju sustava montira repozitorij, pokreće njegov Docker daemon i izvršava `up()`. Pri gašenju izvršava `down()`, zaustavlja daemone i zatvara šifrirane volumene.

Uključivanje automatskog pokretanja sprema datoteku s ključem repozitorija na disk stroja. Svatko s root pristupom stroju tada može montirati repozitorij bez ključa diska. Najprije to odvagnite prema svom modelu prijetnji.

## Uključivanje i isključivanje

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Ključ diska i dalje radi dok je automatsko pokretanje uključeno. Isključivanje uklanja pohranjeni ključ.

## Nakon prijenosa među strojevima

Nakon `repo push`, `repo pull` ili migracije datoteka s ključem na novom stroju više ne odgovara. Kada je automatsko pokretanje uključeno, `rdc repo up` to otkriva i ponovno generira datoteku s ključem, uz ispis `Refreshing keyfile credential for <guid>`. Ključ diska nikada se ne mijenja. Kada je automatsko pokretanje isključeno, provjera se preskače, a neuspjeh ne blokira postavljanje.

## Oporavak nakon podizanja sustava

Periodični usklađivač oporavlja repozitorije koji prestanu raditi nakon podizanja sustava. Pogledajte [Automatsko pokretanje i oporavak](/hr/docs/autostart-recovery).

## Povezano

- [Usluge](/hr/docs/services)
- [Automatsko pokretanje i oporavak](/hr/docs/autostart-recovery)
- [Repozitoriji](/hr/docs/repositories)
