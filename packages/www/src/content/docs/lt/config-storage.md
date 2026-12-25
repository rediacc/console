---
title: Konfigūracijų duomenų saugykla
description: Šifruotas CLI konfigūracijų sinchronizavimas tarp įrenginių ir komandos narių su atrakinimo raktais, patvirtinimais ir atskiromis komandų konfigūracijomis
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: lt
sourceHash: "1ee5ff3f323743c4"
---

# Konfigūracijų duomenų saugykla

Konfigūracijų duomenų saugykla sinchronizuoja organizacijos CLI konfigūracijas tarp įrenginių ir komandos narių. Konfigūracijos šifruojamos įrenginyje prieš įkeliant, todėl serveris saugo tik šifruotą tekstą ir niekada neturi rakto, kuris jį atvertų. Nuo ko tai apsaugo ir nuo ko ne, aprašyta puslapyje [Saugumas](/lt/docs/config-storage-security).

## Kaip tai veikia

- **Organizacijos raktas.** Pagal numatytuosius nustatymus vienas raktas šifruoja visų komandų konfigūracijas. Kiekvienas narys turi užšifruotą jo kopiją.
- **Atrakinimo būdai.** Atrakinimo raktas, t. y. prieigos raktas, atveriantis seifą, arba atkūrimo kodas. Bet kuris iš jų atveria konfigūraciją.
- **Tvirtinimo raktai.** Bet koks prieigos raktas. Juo pasirašomos pavojingos komandos, bet konfigūracijos jis niekada neatveria.

Atrakinama kiekviename įrenginyje atskirai. Atrakinus vieną kartą, kasdieniam darbui su CLI prieigos rakto liesti nebereikia.

## Sąranka

Ko reikia: įjungto paskyros dviejų veiksnių autentifikavimo, prieigos raktų teikėjo, palaikančio PRF (arba telefono per QR) ir Chrome 133+, Edge 133+, Firefox 130+ arba Safari 17+.

1. Portalo nustatymuose atverkite **Seifas** ir spustelėkite **Nustatyti seifą**.
2. Užregistruokite atrakinimo raktą ir spustelėkite **Sukurti duomenų saugyklą**.
3. Išsaugokite **atkūrimo rinkinį**. Be to sąranka neužbaigiama.
4. Pridėkite antrą atrakinimo raktą, kad praradus vieną įrenginį prieiga nedingtų.
5. Prijunkite CLI:

```bash
rdc vault enable
```

Komanda išveda nuorodą ir susiejimo kodą. Atverkite nuorodą naršyklėje, kurioje prisijungta prie tos pačios paskyros, patvirtinkite kodą ir atrakinkite. Išsamiau puslapyje [Registravimas ir sinchronizavimas](/lt/docs/config-storage-sync).

## Atrakinimo ir tvirtinimo raktai

Pagal numatytuosius nustatymus vienas prieigos raktas atlieka abu darbus, jei juo galima atrakinti. Narys arba visa organizacija gali reikalauti atskiro tvirtinimo rakto. Apie prieigos raktų suderinamumą ir atkūrimo rinkinį skaitykite puslapyje [Raktai ir atkūrimas](/lt/docs/config-storage-keys).

## Patvirtinimai

Pavojinga komanda pakeičia arba ištrina duomenis įrenginyje ar saugykloje.

- **Saugus režimas (numatytasis).** Kiekvienai pavojingai komandai reikia vieno tvirtinimo rakto palietimo, galiojančio tai komandai vieną kartą.
- **Leisti rizikingai.** Pagal numatytuosius nustatymus išjungta. Savininkas ar administratorius tai leidžia organizacijai, o tada narys įsijungia laikotarpiui nuo 15 minučių iki 8 valandų. Kol jis nesibaigia, rodoma juosta.
- **Netaikoma.** Pagrindinėms (grand) saugykloms ir visos saugyklos ištrynimui patvirtinimo prašoma ir tada, kai įjungta „Leisti rizikingai“, o DI siūlomoms komandoms „Leisti rizikingai“ netaikoma. Prieš kai kuriuos veiksmus DI paklausia nario, o kiti veiksmai gali būti atliekami neklausiant.

## Komandų konfigūracijos

Organizacijos nustatymas lemia, kiek konfigūracijų gali turėti komanda. Savininkas ar administratorius jį keičia puslapyje „Seifas“, patvirtinęs savo tapatybę.

| Nustatymas | Elgsena |
|---|---|
| **Viena** (numatytasis) | Kiekviena komanda turi vieną konfigūraciją. |
| **Kelios** | Komanda gali turėti daugiau nei vieną. |

- Organizacijoms, kurios jau turėjo kelias komandos konfigūracijas, nustatyta **Kelios**. Grįžti prie **Viena** neleidžiama, kol kuri nors komanda turi daugiau nei vieną.
- Pirmoji komandos konfigūracija yra **numatytoji**, ir konsolė atveria būtent ją. Ištrynus numatytąją, ja tampa seniausia likusi komandos konfigūracija.
- Kai nustatyta **Viena** ir naudotojų komanda jau turi konfigūraciją, `rdc vault enable` pasiūlo prie jos prisijungti. Be terminalo `rdc vault enable` baigiasi klaida, kurioje nurodytas konfigūracijos ID. Norėdami prisijungti, paleiskite ją iš naujo su `--config-id <id>`.

## Konfigūracijų pavadinimai

Konfigūracija gali turėti pavadinimą, pavyzdžiui, `prod-eu`. Pavadinimas šifruojamas naršyklėje arba CLI prieš įkeliant, todėl serveris saugo tik šifruotą tekstą ir niekada jo neperskaito. Pavadinimai komandoje yra unikalūs, lyginami nepaisant raidžių dydžio ir papildomų tarpų, o jų ilgis yra nuo 1 iki 64 simbolių. Konfigūracija be pavadinimo rodoma trumpu ID.

```bash
rdc vault enable --name prod-eu
```

- **Esamas pavadinimas.** CLI neklausdama prisijungia prie komandos konfigūracijos su tuo pavadinimu.
- **Naujas pavadinimas.** CLI sukuria konfigūraciją tuo pavadinimu.
- **Užimtas pavadinimas.** Komanda baigiasi ir nurodo esamos konfigūracijos ID. Pasirinkite kitą pavadinimą arba nurodykite `--config-id <id>`, kad prisijungtumėte.
- **Numatytasis.** Be `--name` naudojamas vietinės konfigūracijos pavadinimas.

Portale **Suteikti pavadinimą** priskiria pavadinimą jo neturinčiai konfigūracijai, o pervadinimas jį pakeičia. Keičiant raktą visi pavadinimai užšifruojami iš naujo.

## Kitų narių pakeitimai
Kai kitas narys išsiunčia pakeitimus (push), portalas apie naują versiją sužino per penkias minutes arba iš karto, kai jo langas suaktyvinamas, ir kiekvienas skaitantis mato, kas ją įrašė.

- **Iškylantis pranešimas.** Atrakintas portalas pats įkelia naujesnę versiją ir parodo pranešimą, pavyzdžiui, `v43 by <name>, 2 min ago: machines/x changed`, su dviem pirmais pakeistais keliais ir likusiųjų skaičiumi.
- **Užrakinta.** Užrakintas portalas nieko neįkelia ir kiekvienai versijai vieną kartą parodo `Config changed (v43 by <name>). Unlock to load.`.
- **Suliejimas redaktoriuje.** Konfigūracijos redaktorius niekada neperrašo neįrašytų pakeitimų. Jis parodo juostą, kad yra naujesnė versija, ir sulieja įrašant: skirtingų laukų pakeitimai sujungiami, o abiejose pusėse pakeistas laukas įtraukiamas į sąrašą, kad kiekvienoje eilutėje galėtumėte palikti savo pakeitimą arba imti kitą versiją. Įrašyti negalima, kol nepasirinktos visos eilutės ir rezultatas neatitinka schemos.
- **CLI.** `rdc vault status` rodo podėlyje laikomą versiją ir serverio versiją, taip pat kas ir kada ją įrašė. Be ryšio išvedama `serverVersion: unknown`. Jei išsiuntimas po trijų bandymų vis dar konfliktuoja, nurodoma serverio versija bei autorius ir patariama įvykdyti `rdc vault refresh`.

## Komandų atskyrimas

Perėjimas prie atskiro seifo kiekvienai komandai šioje versijoje negalimas.
Organizacijos savininkas gali suteikti kiekvienai komandai atskirą konfigūracijų duomenų saugyklą ir raktą. Savininkas patvirtina prieigos raktu ir palieka puslapį atvertą, kol naršyklė perkelia visas įrašytas kiekvienos komandos konfigūracijų versijas po nauju tos komandos raktu. Pabaigoje vieną kartą parodomas atkūrimo rinkinys, atveriantis visas naujas duomenų saugyklas. Kas iki pakeitimo turėjo organizacijos raktą, tas jį išsaugo, todėl tai, ką jau buvo gavęs, lieka perskaitoma. Atskyrimas apsaugo tai, kas įrašoma vėliau.

## Ko dar nėra

Kol kas portale negalima pasirinkti kitos numatytosios konfigūracijos. Kol komandų atskyrimas neįjungtas, visų komandų konfigūracijos turi vieną bendrą organizacijos raktą, o komandų apribojimas yra serverio pusės prieigos kontrolė, o ne kriptografinis atskyrimas.

## Susiję puslapiai

- [Raktai ir atkūrimas](/lt/docs/config-storage-keys): prieigos raktai, atkūrimo rinkinys, nariai ir rakto keitimas
- [Registravimas ir sinchronizavimas](/lt/docs/config-storage-sync): registravimas be grafinės aplinkos, skaitymas be ryšio, versijos
- [Saugumas](/lt/docs/config-storage-security): apsauga, ribos ir trikčių šalinimas
- [Saugumo modelis](/lt/docs/security-model): kas ką mato
- [Žiniatinklio konsolė](/lt/docs/web-console): atrakinimas naršyklėje
