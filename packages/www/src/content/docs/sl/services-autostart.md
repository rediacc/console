---
title: "Samodejni zagon ob zagonu stroja"
description: "Ob zagonu stroja samodejno priklopite repozitorije in zaženite njihove storitve."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: sl
sourceHash: "9bc1fad33a3b86cb"
---

# Samodejni zagon ob zagonu stroja

Brez samodejnega zagona je treba repozitorije po ponovnem zagonu stroja priklopiti in zagnati ročno. Z omogočenim samodejnim zagonom stroj ob zagonu priklopi repozitorij, zažene njegov demon Docker in izvede `up()`. Ob zaustavitvi izvede `down()`, ustavi demone in zapre šifrirane nosilce.

Omogočanje samodejnega zagona na disk stroja shrani datoteko s ključem za repozitorij. Kdor ima dostop root do stroja, lahko nato repozitorij priklopi brez ključa diska. Najprej pretehtajte, ali je to sprejemljivo za vaš model groženj.

## Vklop in izklop

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Ključ diska deluje tudi, ko je samodejni zagon vklopljen. Onemogočanje odstrani shranjeni ključ.

## Po prenosu med stroji

Po `repo push`, `repo pull` ali selitvi se datoteka s ključem na novem stroju ne ujema več. Ko je samodejni zagon omogočen, `rdc repo up` to zazna, datoteko s ključem ustvari znova in izpiše `Refreshing keyfile credential for <guid>`. Ključ diska se nikoli ne spremeni. Ko je samodejni zagon izklopljen, se preverjanje preskoči, morebitna napaka pa uvedbe ne blokira.

## Obnovitev po zagonu

Periodični usklajevalnik obnovi repozitorije, ki po zagonu prenehajo delovati. Glejte [Samodejni zagon in obnovitev](/sl/docs/autostart-recovery).

## Povezane strani

- [Storitve](/sl/docs/services)
- [Samodejni zagon in obnovitev](/sl/docs/autostart-recovery)
- [Repozitoriji](/sl/docs/repositories)
