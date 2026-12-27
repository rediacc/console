---
title: "Ko reikia kiekvienai operacijai"
description: "Kurioms saugyklų operacijoms reikia galiojančios licencijos, kas veikia pasibaigus prenumeratai ir kaip atsikuriama po licencijavimo klaidų."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: lt
sourceHash: "2aae94fb62c6febe"
---

# Ko reikia kiekvienai operacijai

Saugyklos licencija susieja vieną saugyklą su vienu įrenginiu ir viena prenumerata. Operacijos tikrinamos vienu iš keturių lygių, ir nuo lygio priklauso, ką sustabdo pasibaigusi licencija ar nutrūkusi prenumerata.

| Lygis | Operacijos | Ar tikrinamas galiojimas |
|---|---|---|
| Parengimo | `repo create`, `repo fork`, `repo commit` | Taip, ir pirmiausia išduodama licencija |
| Visas | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, suplanuotos atsarginės kopijos | Taip |
| Eksploatavimo | `repo up`, `repo up --all`, `repo exec`, automatinis paleidimas įjungus įrenginį | Ne |
| Nėra | `repo down`, `repo delete`, sąrašų ir tik skaitymo komandos | Licencijos nereikia |

Parašai, susiejimas su įrenginiu ir susiejimas su saugykla tikrinami visuose lygiuose. Eksploatavimo lygyje sušvelninami tik laiko langai, todėl pasibaigusi licencija niekada negali sutrukdyti saugyklai veikti ar išsijungti.

Plano ribą viršijantis įrenginys nepriima naujų darbų; tai, kas veikia, veikia toliau. Žr. [Įrenginiai ir klasteriai](/lt/docs/subscription-licensing-slots).

## Pasibaigus prenumeratai

Veikiančios saugyklos veikia toliau. Visam kitam galioja dvi taisyklės:

- **Operacijos, kurioms reikia paskyrų serverio,** sustoja iškart, nes serveris atsisako pasirašyti: `create`, `fork` ir bet koks licencijos atnaujinimas ar pratęsimas.
- **Operacijos, kurioms reikia tik galiojančios įdiegtos licencijos,** veikia, kol ji galutinai nustoja galioti: `resize`, `expand` ir atsarginių kopijų perdavimas. Saugyklos licencija galutinai nustoja galioti praėjus 60 dienų nuo prenumeratos pabaigos. Atšakos licencija galioja daugiausia 7 dienas, todėl įrenginiai su daug atšakų remiasi [savarankišku pratęsimu](/lt/docs/subscription-licensing-renewal).

Taigi nutrūkusi prenumerata parko augimą sustabdo iškart, o esamų saugyklų augimą po 60 dienų.

## Įrenginiai be ryšio

Licencija tikrinama įrenginyje, todėl vykdant komandas ryšio su paskyrų serveriu nereikia. Parašo tikrinimo išjungti negalima. Pasibaigusią licenciją reikia pakeisti prieš `resize` ar `expand`: iš darbo kompiuterio arba įrenginiui ją prasitęsiant pačiam.

## Virtualiosios mašinos perkėlimas

Įrenginio ID sudaromas iš aparatinės įrangos identifikatorių ir pasikeičia, kai tiekėjas perkelia virtualiąją mašiną. Licencija priimama 40 dienų nuo jos išdavimo dienos, net ir tada, kai įrenginio ID nebesutampa. Per šį laiką atlikus atnaujinimą, ji susiejama su nauju ID. Plano, nemokamai suteikto niekada nemokėjusiai organizacijai, atveju šis lengvatinis laikotarpis yra 72 valandos. Per šį laiką saugyklos veikia toliau be jokių rankinių veiksmų, o po atnaujinimo perkeltas įrenginys skaičiuojant [įrenginių skaičių](/lt/docs/subscription-licensing-slots) laikomas tuo pačiu įrenginiu. Patikrinkite komanda `rdc machine status <machine> --system --licenses`.

## Atsikūrimas po klaidų

| Rezultatas | Elgsena |
|---|---|
| `missing` | `rdc` prireikus autorizuojasi, atnaujina licencijas ir pakartoja vieną kartą. Įprasta naudojant pirmą kartą ką tik atšakotoje duomenų talpykloje |
| `expired` | `rdc` atnaujina licencijas ir pakartoja vieną kartą |
| `machine_mismatch` | Nepavyksta; išduokite licenciją iš naujo dabartiniam įrenginiui |
| `repository_mismatch` | Nepavyksta; atnaujinkite licencijas rankiniu būdu komanda `rdc plan refresh` |
| `identity_mismatch` | Nepavyksta; saugykla neatitinka įdiegtos licencijos, pavyzdžiui, failas nukopijuotas iš kitos duomenų talpyklos |
| `invalid_signature`, `sequence_regression` | Nepavyksta: tai vientisumo problema |
| `cert_expired` | Nepavyksta visos Parengimo ir Viso lygių operacijos, o `repo up` ir automatinis paleidimas veikia toliau. Pratęskite delegavimo sertifikatą |
| `cert_invalid` | Nepavyksta; pirmiausia ištaisykite ribos viršijimą, tada išduokite sertifikatą iš naujo |

Nepavykstantys atvejai nenaudoja paskyros atnaujinimo ar išdavimo iškvietimų.

## Susiję puslapiai

- [Prenumerata ir licencijavimas](/lt/docs/subscription-licensing)
- [Licencijų grandinė ir delegavimas](/lt/docs/license-chain)
- [Saugyklos](/lt/docs/repositories)
