---
title: Atsarginių kopijų ribos ir kvota
description: Rediacc atsarginių kopijų lygiagretumo, saugojimo trukmės ir duomenų saugyklos kvotos ribos.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: lt
sourceHash: "d244d01bbed443e3"
---

# Atsarginių kopijų ribos ir kvota

Atsargines kopijas riboja lygiagretumo taisyklės, saugojimo politika ir kiekvienos prenumeratos duomenų saugyklos kvota.

## Ribos

| Riba | Reikšmė |
|---|---|
| Saugyklos momentinių kopijų skaičius | Jokios ribos, išskyrus duomenų saugyklos kvotą. Kiekviena momentinė kopija atkuriama atskirai |
| Vienu metu daromos vienos saugyklos momentinės kopijos | 1. Antras paleidimas praleidžiamas, o ne įrašomas į eilę. Paskui paleiskite jį dar kartą |
| Vienu metu daromos šaltosios momentinės kopijos | 1 kiekvienai duomenų talpyklai. Antra `rdc backup snapshot --cold` iškart atmetama ir nieko nesustabdo |
| Atsarginių kopijų dažnis | Mažiausio intervalo nėra. Įkėlimo greitį apribokite komanda `rdc backup strategy set <name> --bwlimit "6M"` |
| Atsarginė kopija į kitą įrenginį | Palaikoma. Paskirties vietoje duomenų talpykloje turi pakakti vietos |

## Saugojimo trukmė

Saugojimo trukmę nurodykite komanda `rdc backup retention set` su parinktimis `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` arba `--keep-within`. Saugojimo politika taikoma serverio pusėje. Politikos poveikį iš anksto peržiūrėkite komanda `rdc backup retention preview`. `rdc backup retention clear` pašalina politiką, ir vėl galioja plano arba serverio numatytoji. Kiekviename plane šioms reikšmėms taikoma sava viršutinė riba.

## Duomenų saugyklos kvota

Momentinės kopijos keliauja į Rediacc debesijos fragmentų duomenų saugyklą, kurios naudojimas kiekvienai prenumeratai skaičiuojamas **fiziškai saugomais unikaliais baitais**: tuo, kas laikoma po deduplikacijos. Momentinės kopijos, turinčios bendrų duomenų, ir vienos atšakų šeimos saugyklos tuos duomenis skaičiuoja vieną kartą. Kiekvieno plano kvota nurodyta [kainų puslapyje](/lt/pricing). Prenumerata gali turėti savo atskirą reikšmę, todėl patikrinkite tikrąjį skaičių:

```bash
rdc backup usage
```

Registruotos (nemokamos) paskyros neturi Rediacc debesijos duomenų saugyklos ir atsargines kopijas daro į savo S3 duomenų saugyklą.

Kvota tikrinama prieš perkeliant duomenis. Momentinė kopija, kuri ją viršytų, atmetama, kai įrenginys prašo įkelti. Pasiekti lygiai kvotą leidžiama, o vienu baitu daugiau jau atmetama. Dar vykstantys įkėlimai laikomi sunaudotais. Viršijus kvotą niekas neištrinama: nauji įkėlimai sustoja, o esamos momentinės kopijos lieka.

## Kai prenumerata baigiasi

Atsarginių kopijų duomenų saugykla tampa tik skaitoma. Esamas momentines kopijas vis dar galima skaityti, o naujos neįkeliamos. Kai mokamas planas baigiasi ir paskyra pereina į Free planą, duomenys saugomi bent **30 dienų**, o tada ištrinami. Kai prenumeratos galiojimas baigiasi be tokio perėjimo, duomenys saugomi **60 dienų**. Vien sustabdymas nieko neištrina. Pinigų grąžinimas už prenumeratą trynimą laikinai sustabdo.

Kopijos iš įrenginio į įrenginį, daromos komanda `rdc repo push`, šios kvotos nenaudoja. Jos patenka į paskirties duomenų talpyklą, ir jas riboja jos laisva vieta.

## Susiję puslapiai

- [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations)
- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Ribos ir kvotos](/lt/docs/limits)
