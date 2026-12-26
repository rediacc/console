---
title: Konfigūracijų duomenų saugyklos raktai ir atkūrimas
description: Atrakinimo raktai, tvirtinimo raktai, atkūrimo rinkinys, nariai ir organizacijos rakto keitimas
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: lt
sourceHash: "4b0fbbc67679a59f"
---

# Raktai ir atkūrimas

Kiekvienas narys atveria konfigūraciją savo atrakinimo raktais, o pavojingas komandas tvirtina tvirtinimo raktu. Šiame puslapyje aprašyti raktų tipai, atkūrimo rinkinys, narių valdymas ir organizacijos rakto keitimas. Apie sąranką skaitykite puslapyje [Konfigūracijų duomenų saugykla](/lt/docs/config-storage).

## Raktų tipai

| Paskirtis | Kokie prieigos raktai | Ką jis daro |
|---|---|---|
| **Atrakinimo raktas** | Prieigos raktas, kuris sukuria PRF paslaptį | Atveria konfigūraciją |
| **Tvirtinimo raktas** | Bet kuris prieigos raktas | Pasirašo pavojingų komandų patvirtinimus |
| **Atkūrimo kodas** | `RC1-` kodas iš atkūrimo rinkinio | Atveria konfigūraciją, kai po ranka nėra atrakinimo rakto |

Organizacija puslapyje „Seifas“ gali įjungti **Reikalauti prieigos raktų**. Tada nariai atrakina prieigos raktu, o vienintelis kitas būdas yra atkūrimo kodas. Atrakinimo raktai pridedami ir šalinami puslapyje „Seifas“, nieko nešifruojant iš naujo.

## Prieigos raktų suderinamumas

| Teikėjas | Atrakinimo raktas | Tvirtinimo raktas |
|---|:---:|:---:|
| YubiKey ir kiti FIDO2 saugos raktai | Taip | Taip |
| iCloud Keychain (macOS 15+, iOS 18+) | Taip | Taip |
| Google Password Manager | Taip | Taip |
| 1Password, Dashlane | Taip | Taip |
| Bitwarden plėtinys | Ne | Taip |
| Windows Hello | Ne | Taip |

Kompiuteris be vietinio PRF autentifikatoriaus gali pasitelkti telefoną: naršyklė parodo QR kodą, o telefonas patvirtina užklausą. Hibridiniam PRF reikia iOS 18.4+ arba naujos Android versijos.

## Atkūrimo rinkinys

Registruojant kiekvienam nariui duodamas rinkinys su šiais duomenimis: duomenų saugyklos pavadinimas, paskyros el. pašto adresas, kodas, to kodo QR ir atkūrimo žingsniai. Prieš tęsiant registraciją patikrinama, ar rinkinys įrašytas: reikia įvesti paskutinius 4 kodo simbolius arba nuskaityti jo QR. Panaudojus atkūrimo kodą, pranešama visiems duomenų saugyklos nariams, o kodo savininkas tada kodą pasilieka arba pakeičia.

## Apsauga nuo užsirakinimo

Serveris neleidžia ištrinti atrakinimo rakto, pašalinti nario ar priimti nario pasitraukimo, jei po to liktų mažiau nei du raktų turėtojai ir nebūtų atkūrimo kodo. Įrenginių paslaptys ir agentų leidimai nelaikomi raktų turėtojais. Jei paskutinis raktų turėtojas praranda visus atrakinimo raktus ir rinkinį, duomenų saugyklos atkurti neįmanoma.

## Nariai

Narius tvarkykite portalo puslapyje **Seifo nariai**.

1. **Pridėjimas.** Naujas narys naršyklėje sukuria raktų porą, o administratoriaus atrakinta naršyklė jai užšifruoja organizacijos raktą.
2. **Patikra.** Prieš bendrinant raktą, narys telefonu arba gyvai perskaito kodą iš savo ekrano, o administratorius jį įveda. Tada administratorius perskaito seifo kodą, o narys jį įveda prieš atverdamas raktą. Portalas rodo abu kodus atrakinimo būdų puslapyje.
3. **Pašalinimas.** Nario raktai ir žetonai ištrinami iškart. Reikia dviejų veiksnių autentifikavimo ir pakartotinio autentifikavimo.

## Organizacijos rakto keitimas

Naudokite puslapį „Seifas“ arba paleiskite:

```bash
rdc vault rotate-key
```

- Naują raktą gauna kiekvienas narys, kurio kodą administratorius įvedė. Kiekvienas iš jų kitą kartą atrakindamas įveda seifo kodą, kurį perskaito administratorius. Visi kiti kviečiami iš naujo.
- Administratorius, kuris atrakina prieigos raktu, pirmiausia išsaugo naują atkūrimo rinkinį. Senasis veikia, kol keitimas bus baigtas.
- Visos konfigūracijos, jų istorija ir politika užšifruojamos iš naujo.
- Pašalinti nariai nieko negauna.
- Įrenginių paslaptys ir agentų leidimai nustoja galioti, juos reikia išduoti iš naujo.

Vietoj to organizacija gali pasirinkti **Pakviesti iš naujo pakeitus raktą**: naują raktą gauna tik administratorius, o visi kiti nariai prisijungia iš naujo pagal pakvietimą.

## Susiję puslapiai

- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
- [Saugumas](/lt/docs/config-storage-security)
- [Saugumo modelis](/lt/docs/security-model)
