---
title: "Automātiska palaišana pēc ierīces ieslēgšanas"
description: "Automātiski piemontējiet repozitorijus un palaidiet to pakalpojumus, kad ierīce startē."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: lv
sourceHash: "9bc1fad33a3b86cb"
---

# Automātiska palaišana pēc ierīces ieslēgšanas

Bez automātiskās palaišanas repozitoriji pēc ierīces pārstartēšanas jāpiemontē un jāpalaiž ar roku. Ja automātiskā palaišana ir ieslēgta, ierīce startējot piemontē repozitoriju, palaiž tā Docker dēmonu un izpilda `up()`. Izslēdzoties tā izpilda `down()`, aptur dēmonus un aizver šifrētos sējumus.

Ieslēdzot automātisko palaišanu, ierīces diskā tiek saglabāts repozitorija atslēgas fails. Pēc tam ikviens, kam ierīcē ir root piekļuve, var piemontēt repozitoriju bez diska atslēgas. Vispirms izvērtējiet, vai tas atbilst jūsu apdraudējumu modelim.

## Ieslēgšana un izslēgšana

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Kamēr automātiskā palaišana ir ieslēgta, diska atslēga turpina darboties. Izslēgšana noņem saglabāto atslēgu.

## Pēc pārsūtīšanas starp ierīcēm

Pēc `repo push`, `repo pull` vai pārcelšanas atslēgas fails jaunajā ierīcē vairs neatbilst. Ja automātiskā palaišana ir ieslēgta, `rdc repo up` to konstatē un izveido atslēgas failu no jauna, izdrukājot `Refreshing keyfile credential for <guid>`. Diska atslēga nekad netiek mainīta. Ja automātiskā palaišana ir izslēgta, pārbaude tiek izlaista, un kļūme neaptur izvietošanu.

## Atkopšana pēc startēšanas

Periodisks saskaņotājs atkal iedarbina repozitorijus, kas pēc startēšanas pārstāj darboties. Skatiet [Automātiskā palaišana un atkopšana](/lv/docs/autostart-recovery).

## Saistītās lapas

- [Pakalpojumi](/lv/docs/services)
- [Automātiskā palaišana un atkopšana](/lv/docs/autostart-recovery)
- [Repozitoriji](/lv/docs/repositories)
