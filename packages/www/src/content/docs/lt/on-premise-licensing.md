---
title: "Licencijavimas savo serveriuose"
description: "Kaip savo infrastruktūroje įdiegtas serveris licencijuojamas delegavimo sertifikatu ir kaip jį pritaikyti, pratęsti bei šalinti triktis."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: lt
sourceHash: "1b2e28f4417b433d"
---

# Licencijavimas savo serveriuose

Savo infrastruktūroje įdiegtas serveris licencijas išduoda vietoje pagal pagrindinio serverio pasirašytą delegavimo sertifikatą. Sertifikatas įgalioja paties serverio pasirašymo raktą ir neleidžia jam viršyti prenumeratos plano ribų. Kriptografinė sandara aprašyta puslapyje [Licencijų grandinė ir delegavimas](/lt/docs/license-chain). Šiame puslapyje aprašytos operacijos.

## Viena prenumerata, vienas diegimas

Prenumerata turi daugiausia vieną aktyvų delegavimo sertifikatą. Kiekvienas diegimas savo ribas taiko pagal savo vietinį registrą, todėl antras sertifikatas padaugintų kvotą ir jos nebūtų kaip suderinti. Atskiroms aplinkoms, pavyzdžiui, bandomajai, atkūrimo po avarijos ar kito regiono, reikia po atskirą prenumeratą. Bandymas sukurti antrą aktyvų sertifikatą atmetamas: nurodomas esamas sertifikatas ir pasiūloma jį pratęsti (grandinė išlaikoma) arba atšaukti ir sukurti iš naujo (grandinė pradedama iš naujo).

## Kaip sertifikatas pasiekia serverį

Diegiant pasirašymo raktai sugeneruojami įrenginyje, o prisijungusi paskyra išduoda sertifikatą būtent tam raktui. Diegimui reikia prisijungimo, galinčio išduoti delegavimo sertifikatus. Esant senesniam prisijungimui ar šios apimties neturinčiam nariui, nurodoma dar kartą įvykdyti `rdc auth login` kaip savininkui ar administratoriui su 2FA. Sertifikatus galima sukurti ir portalo puslapyje **Sertifikatai**. Apie įrenginius, neturinčius ryšio su paskyrų serveriu, skaitykite puslapyje [Diegimas savo serveriuose: be interneto ir CLI](/lt/docs/on-premise-offline).

## Sertifikato pakeitimas ar pratęsimas

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Komanda perduoda sertifikatą veikiančiam serveriui, kuris jį patikrina ir atsako. Serveris, turintis išeinančią HTTPS prieigą prie paskyrų serverio, artėjant galiojimo pabaigai pratęsia automatiškai, naudodamas tik pratęsimui skirtą žetoną, sukurtą diegiant. Nepavykus pratęsti, dabartinis sertifikatas paliekamas iki galiojimo pabaigos, o vėliau bandoma vėl.

## Kai sertifikatas atmetamas
Paleidimo metu serveris atmeta sertifikatą, jei jo formatas netinkamas, jis išduotas kitam raktui arba nėra pasirašytas Rediacc. Tada serveris jį atideda į šalį, veikia toliau ir nepasirašo jokių licencijų: į prašymą atsakoma 503 `DELEGATION_CERT_REFUSED`, o `rdc server status` rodo `cert REFUSED (reason)`. Būsenoje taip pat rodomas nemokamas lygis, bet tokios būsenos serveris nemokamų licencijų prašymus gali tik perduoti Rediacc, o tam reikia interneto ryšio. Norėdami tai sutvarkyti, įvykdykite `rdc server cert apply` su galiojančiu sertifikatu.

Nebegaliojantis sertifikatas lieka įkeltas, bet serveris juo licencijų nepasirašo. Į prašymą išduoti licenciją atsakoma 503 `DELEGATION_CERT_EXPIRED`. Įrenginiai taip pat atmeta anksčiau pagal tą patį sertifikatą išduotas licencijas. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` ir suplanuotos atsarginės kopijos sustoja, kol nepritaikomas galiojantis sertifikatas ir nepratęsiamos licencijos. `repo up`, `repo exec`, `repo down` ir automatinis paleidimas po įrenginio paleidimo iš naujo vis dar veikia, o jau paleistos paslaugos veikia toliau.

| Priežastis | Kodėl |
|---|---|
| `malformed` | Failas nėra tinkamas sertifikatas |
| `bad-signature` | Nepasirašytas sukonfigūruotu pagrindinio serverio raktu |
| `wrong-key` | Išduotas kitam raktui nei šio serverio |
| `expired` | Galiojimas jau pasibaigęs |
| `not-newer` | Ne naujesnis už galiojantį sertifikatą |
| `other-subscription` | Priklauso kitai prenumeratai |
| `chain-ahead`, `chain-fork` | Nesutampa su vietiniu serverio išdavimų registru |
| `no-upstream-key` | Serveris neturi pagrindinio serverio rakto patikrai |

## Saugumo savybės

Delegavimo modelis apsaugo nuo suklastotų licencijų (serveris pasirašo tik neviršydamas plano ribų), nuo dalijimosi sertifikatu tarp diegimų (pratęstas sertifikatas tinka tik jo prašiusio serverio grandinei), nuo kvotos apėjimo keliais diegimais (vienas sertifikatas vienai prenumeratai) ir nuo grandinės grąžinimo atgal. Pratęsimo žetonas leidžia tik pratęsti.

Jis neapsaugo nuo nutekėjusio vietinio serverio privačiojo rakto, kuriuo galima pasirašyti licencijas, kol sertifikatas galioja. Atšaukite sertifikatą, išduokite naują naujam raktui, o senuoju raktu pasirašytas licencijas laikykite įtartinomis. Pasitikėjimo šaknis yra pagrindinio serverio pirminis raktas (master key).

## Susiję puslapiai

- [Diegimas savo serveriuose](/lt/docs/on-premise)
- [Diegimas savo serveriuose: be interneto ir CLI](/lt/docs/on-premise-offline)
- [Licencijų grandinė ir delegavimas](/lt/docs/license-chain)
- [Prenumerata ir licencijavimas](/lt/docs/subscription-licensing)
