---
title: "Šaltosios momentinės kopijos"
description: "Sustabdykite saugyklą momentinės kopijos metu, kad išsaugotas atvaizdas būtų nuoseklus programos požiūriu. Taip pat sužinokite, ką šaltasis vykdymas atmeta."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: lt
sourceHash: "2836918c2216fdac"
---

# Šaltosios momentinės kopijos

Karštoji momentinė kopija atitinka būseną po elektros dingimo (crash-consistent) ir daroma be prastovos. Dauguma duomenų bazių ir eilių iš jos atsikuria. Šaltoji momentinė kopija prieš fiksavimą sustabdo saugyklos konteinerius, todėl programa atveria atvaizdą be išankstinio atkūrimo. Už šią garantiją sumokate trumpa prastova.

```bash
rdc backup snapshot my-app --cold
```

## Ką daro šaltasis vykdymas

Su kiekviena pasirinkta saugykla:

1. Sustabdomi jos konteineriai per Rediaccfile funkciją `down()`.
2. Saugyklos duomenys įrašomi į diską.
3. Patikrinama, ar konteineriai sustojo.
4. Akimirksniu padaroma to momento saugyklos kopija.
5. Konteineriai vėl paleidžiami.

Įkėlimas prasideda tik tada, kai visos saugyklos vėl veikia. Prastova yra tik sustabdymas ir paleidimas, ir ji nedidėja su saugyklos dydžiu, nes kopijavimas trunka vienodai, nesvarbu, koks dydis. Saugyklos be veikiančių konteinerių momentinė kopija daroma be prastovos.

Įprasta vienos saugyklos sustabdymo ir paleidimo trukmė: 5-15 s mažai saugyklai, 20-45 s žiniatinklio programai su podėliu, 60-120 s duomenų bazei su eilėmis ir paštu. Saugyklos paleidžiamos lygiagrečiai, todėl bendra vykdymo trukmė priklauso nuo serverio.

## Ką šaltasis vykdymas atmeta

Šaltasis vykdymas niekada tyliai nepakeičiamas karštuoju.

- **Nesustoję konteineriai.** Saugykla atmetama. Jei sustojimo patvirtinti nepavyksta, laikoma, kad konteineriai nesustojo.
- **Neperskaitoma licencija.** Tokia saugykla praleidžiama jos nesustabdant. Jei neperskaitoma nė viena, vykdymas atmetamas dar nieko nesustabdžius.
- **Antras šaltasis vykdymas toje pačioje duomenų talpykloje.** Užimtas užraktas jį iškart atmeta.

Jei vykdymas nutraukiamas, kol konteineriai sustabdyti, prieš baigiantis jie vėl paleidžiami, o jei vykdymo proceso nebėra, juos paleidžia įrenginio atkūrimas.

## Rezultato patikra

Jei po momentinės kopijos `up()` nepavyksta, konteineriai paleidžiami tiesiogiai, o stebėjimo procesas kartoja bandymus, kol jie ims veikti, neatsižvelgiant į jų paleidimo iš naujo politiką.

1. Įvykdykite `rdc machine status <machine> --containers` ir palyginkite su laukiamu rinkiniu.
2. Perskaitykite paskutinę vykdymo žurnalo eilutę `Cold backup: post-snapshot restart summary`. Netuščias `failed_repos` nurodo, kurias saugyklas patikrinti.

## Persidengiantys tvarkaraščiai

Vykdymas, trunkantis ilgiau nei tvarkaraščio intervalas, neįtraukia į eilę kito. Vykdymo metu suveikę laikmačiai praleidžiami be įspėjimo ir vėliau neatliekami, o `Persistent=true` jų nepakartoja. Komanda `systemctl show <unit> -p ActiveEnterTimestamp` patikrinkite, ar tarnyba neaktyvinama ilgiau, nei tikėtasi. Kad būtų įvykdytas kiekvienas ciklas, vietoj `OnCalendar` naudokite `OnUnitInactiveSec`: tada kiekvienas vykdymas prasideda pasibaigus ankstesniam, o paleidimo laikas paros metu pamažu slenka.

## Karštoji ar šaltoji

| | Karštoji | Šaltoji |
|---|-----|------|
| Nuoseklumas | Kaip po gedimo | Programos lygmeniu |
| Prastova | Nėra | Sustabdymas ir paleidimas kiekvienai saugyklai |
| Dažnumas | Kas valandą ar dažniau | Kasdien ar kas savaitę |

Abi rašo į tą pačią fragmentų duomenų saugyklą (chunk store), o duomenys, esantys abiejose, saugomi vieną kartą. Saugykla gali turėti karštąją strategiją kas valandą ir šaltąją kas savaitę. Strategijos aprašytos puslapyje [Atsarginės kopijos pagal tvarkaraštį](/lt/docs/backup-restore-schedules).

## Susiję puslapiai

- [Atsarginių kopijų momentinės kopijos](/lt/docs/backup-restore-snapshots)
- [Automatinis paleidimas ir atsigavimas](/lt/docs/autostart-recovery)
