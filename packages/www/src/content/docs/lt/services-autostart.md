---
title: "Automatinis paleidimas įjungus įrenginį"
description: "Įsijungiant įrenginiui automatiškai prijunkite saugyklas ir paleiskite jų paslaugas."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: lt
sourceHash: "9bc1fad33a3b86cb"
---

# Automatinis paleidimas įjungus įrenginį

Be automatinio paleidimo po įrenginio paleidimo iš naujo saugyklas reikia prijungti ir paleisti rankiniu būdu. Įjungus automatinį paleidimą, įrenginys įsijungdamas prijungia saugyklą, paleidžia jos Docker demoną ir vykdo `up()`. Išjungiant jis vykdo `down()`, sustabdo demonus ir uždaro šifruotus tomus.

Įjungus automatinį paleidimą, įrenginio diske įrašomas saugyklos rakto failas. Tada kiekvienas, turintis root prieigą prie įrenginio, gali prijungti saugyklą be disko rakto. Pirmiausia įvertinkite tai pagal savo grėsmių modelį.

## Įjungimas ir išjungimas

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Kol automatinis paleidimas įjungtas, disko raktas veikia toliau. Išjungus įrašytas raktas pašalinamas.

## Po perkėlimo tarp įrenginių

Po `repo push`, `repo pull` ar perkėlimo rakto failas naujame įrenginyje nebetinka. Kai automatinis paleidimas įjungtas, `rdc repo up` tai aptinka ir sugeneruoja rakto failą iš naujo, išvesdama `Refreshing keyfile credential for <guid>`. Disko raktas niekada nekeičiamas. Kai automatinis paleidimas išjungtas, patikra praleidžiama, o nesėkmė diegimo neblokuoja.

## Atsigavimas po paleidimo

Periodinė suderinimo užduotis atkuria saugyklas, kurios sustoja po paleidimo. Žr. [Automatinis paleidimas ir atsigavimas](/lt/docs/autostart-recovery).

## Susiję puslapiai

- [Paslaugos](/lt/docs/services)
- [Automatinis paleidimas ir atsigavimas](/lt/docs/autostart-recovery)
- [Saugyklos](/lt/docs/repositories)
