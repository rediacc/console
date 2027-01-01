---
title: "Automatinis paleidimas ir atsigavimas"
description: "Kaip automatinis paleidimas įjungia saugyklas įrenginiui pasileidžiant, kaip periodinė suderinimo užduotis atgaivina vėliau sustojusias saugyklas ir kaip patikrinti atsigavimo būseną."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: lt
sourceHash: "03b14ffb143cdc05"
---

# Automatinis paleidimas ir atsigavimas

Saugyklos, kurioms įjungtas automatinis paleidimas, įrenginiui pasileidžiant įsijungia pačios. Jei kuri nors vėliau sustoja, periodinė suderinimo užduotis ją vėl paleidžia, nieko neklausdama ir be rankinio paleidimo iš naujo. Kaip automatinį paleidimą įjungti ir išjungti, aprašyta puslapyje [Automatinis paleidimas įjungus įrenginį](/lt/docs/services-autostart).

## Kaip veikia automatinis paleidimas

Įjungus automatinį paleidimą, šifruotam saugyklos tomui pridedamas atsitiktinis rakto failas kaip antras atrakinimo būdas, todėl įrenginys jį prijungia be disko rakto. Disko raktas veikia kaip anksčiau. Įrenginiui pasileidžiant, tarnyba `rediacc-autostart.service` prijungia kiekvieną automatiškai paleidžiamą saugyklą, paleidžia jos Docker demoną ir įvykdo Rediaccfile funkciją `up()`. Išjungiant ji įvykdo `down()`, sustabdo Docker ir uždaro tomus.

> **Saugumo pastaba:** rakto failas atveria saugyklą be disko rakto. Kiekvienas, turintis root teises įrenginyje, gali prijungti automatiškai paleidžiamas saugyklas. Prieš įjungdami automatinį paleidimą jautrioms saugykloms, įvertinkite tai pagal savo grėsmių modelį.

Saugyklos, sukurtos prieš atsirandant greitam atrakinimui rakto failu, kiekvieną kartą prijungiamos kelias sekundes ilgiau, nes iš naujo išvedamas raktas. Jas konvertuoja operatorius pačiame įrenginyje, kai saugykla atjungta.

## Periodinė suderinimo užduotis

Automatinis paleidimas vykdomas tik vieną kartą, įrenginiui pasileidžiant, o maršrutizatoriaus prižiūrėtojas (watchdog) iš naujo paleidžia tik konteinerius prijungtoje saugykloje, kurios Docker demonas veikia. Visu kitu pasirūpina suderinimo užduotis. Laikmatis `rediacc-autostart-reconcile.timer` suveikia maždaug kas 3 minutes ir patikrina kiekvieną automatiškai paleidžiamą saugyklą:

1. Ar tomas prijungtas?
2. Ar veikia saugyklos Docker demonas?
3. Ar veikia jos paslaugos?

Jei patikra nepavyksta, suderinimo užduotis rakto failu prijungia tomą, paleidžia Docker demoną ir įvykdo `up()`. Sveikos saugyklos, saugyklos, kurias užėmusi vykdoma [šaltoji atsarginė kopija](/lt/docs/backup-restore-cold), ir saugyklos, kurioms dar galioja atidėjimo laikas, praleidžiamos.

| Lygmuo | Kuo rūpinasi |
|-------|---------|
| Maršrutizatoriaus prižiūrėtojas | Konteineriu, kuris sustojo dėl klaidos sveikoje saugykloje |
| Suderinimo užduotis | Saugykla, kurios tomo ar Docker demono nebėra |

## Atidėjimas ir nesėkmės žymos

Jei saugyklos atgaivinti nepavyksta, bandoma vėl, kaskart po ilgesnės pertraukos.

| Nesėkmių skaičius | Laukimas iki kito bandymo |
|---------------|------------------------------|
| 1 | 1 minutė |
| 2 | 2 minutės |
| 3 | 5 minutės |
| 4 | 15 minučių |
| 5 | 30 minučių |
| 6 ir daugiau | 60 minučių |

Po 5 nesėkmių iš eilės suderinimo užduotis įrašo žymos failą ir užfiksuoja klaidą žurnale. Žyma išlieka ir po žurnalų rotavimo ir reiškia, kad saugyklai reikia operatoriaus dėmesio. Automatinis atgaivinimas tęsiamas: bandoma kas 60 minučių. Pavykus atgaivinti, žyma pašalinama.

Dažnos priežastys:

- Nepatikima arba nebegaliojanti saugyklos licencija.
- Ištrintas rakto failas, todėl be disko rakto prijungti nebėra kaip.
- Sugedęs Rediaccfile, pavyzdžiui, sintaksės klaida arba visada nepavykstanti `up()`.

## Atsigavimo patikrinimas

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Kiekvieno žymos failo pavadinimas yra saugyklos GUID. Saugyklos pavadinimą raskite su `rdc repo list`. Pašalinus priežastį, kitas bandymas įvyks per 60 minučių. Jei norite, kad būtų bandoma jau per kitą laikmačio suveikimą, ištrinkite žymą ir įrašytą laukimo laiką:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Susiję puslapiai

- [Automatinis paleidimas įjungus įrenginį](/lt/docs/services-autostart)
- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
