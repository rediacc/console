---
title: "Potrdila o prenosu pooblastil"
description: "Pravila veljavnosti, omejitev na eno aktivno potrdilo in postopek v portalu za potrdila o prenosu pooblastil pri namestitvah na lastni infrastrukturi."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: sl
sourceHash: "a3d1a527c6db0f6e"
---

# Potrdila o prenosu pooblastil

Potrdilo o prenosu pooblastil pooblasti namestitev na lastni infrastrukturi, da v mejah naročnine podpisuje licence s svojim ključem. Organizacije, katerih stroji dosežejo strežnik uporabniških računov Rediacc, ga ne potrebujejo. Stran portala **/account/delegation-certs** vidi vsaka stranka, po paketih se razlikujejo samo omejitve veljavnosti.

## Kaj vsebuje potrdilo

Potrdilo navaja naročnino in vsebuje omejitve njenega paketa: stroji, velikost repozitorija in mesečne izdaje. Določa tudi zgornjo mejo vseh izdaj, javni ključ strežnika na lastni infrastrukturi, začetno točko verige in obdobje veljavnosti. Podpiše ga Rediacc, zato ga ni mogoče urejati.

## Veljavnost

| Paket | Privzeta veljavnost | Zgornja meja |
|---|---|---|
| Free | 15 dni | 30 dni |
| Professional | 60 dni | 120 dni |
| Business | 90 dni | 180 dni |
| Enterprise | 120 dni | 365 dni |

Privzeta vrednost velja, če ne zahtevate dolžine, zgornja meja pa je najdaljša dolžina, ki jo lahko zahtevate. Podpora lahko za naročnino nastavi vrednost po meri od 1 do 365 dni, ki nadomesti privzeto vrednost in zgornjo mejo. Vsako potrdilo je omejeno tudi na datum konca naročnine z dodatnimi 3 dnevi odloga, zato mesečne naročnine dobijo potrdila, usklajena z obračunskim ciklom.

Okno za ustvarjanje vnaprej prikaže dejansko dolžino in navede, zakaj je bila skrajšana: zgornja meja paketa, vrednost po meri pri naročnini ali konec naročnine.

Namestitve s samodejnim podaljšanjem podaljšajo potrdilo, ko ostane približno tretjina veljavnosti, vendar nikoli prej kot nastavljeno število dni pred potekom (privzeto 14).

## Eno aktivno potrdilo

Naročnina ima največ eno aktivno potrdilo. Vsaka namestitev svoje kvote uveljavlja po svoji lokalni evidenci, zato bi več potrdil kvoto pomnožilo brez možnosti uskladitve. Okolja, kot so produkcija, testno okolje in obnovitev po katastrofi, potrebujejo vsako svojo naročnino.

Če ustvarite drugo potrdilo, se odpre okno z dvema izbirama:

- **Podaljšaj (priporočeno).** Podaljša obstoječo verigo. Že izdane licence delujejo naprej.
- **Prekliči in ustvari novo.** Začne novo verigo. Licence, izdane po starem potrdilu, po koncu njegove veljavnosti ne prestanejo več preverjanja. To uporabite samo po prehodu na novo namestitev z drugim ključem ali če je bil ključ ogrožen.

Ustvarjanje je omejeno na 10 poskusov v tekočih 24 urah na naročnino, vključno z neuspelimi. Portal pokaže, kdaj lahko poskusite znova.

## Kdo lahko kaj

| Dejanje | Lastnik | Skrbnik | Član |
|---|---|---|---|
| Seznam, ogled, prenos | Da | Da | Da |
| Ustvarjanje, preklic, izdaja žetona za samodejno podaljšanje, obdelava podaljšanja brez povezave | Da | Da | Ne |

## Vklop samodejnega podaljšanja

Samodejno podaljšanje vklopi `rdc server install`, kadar potrdilo izda prijavljeni uporabniški račun. Ukaz ustvari žeton in vrednosti `UPSTREAM_URL` in `UPSTREAM_API_KEY` zapiše v nastavitve strežnika. Portal za ta žeton nima gumba.

Žeton nikoli ne poteče in ne daje dostopa do uporabniškega računa: z njim je mogoče podaljšati potrdilo, pošiljati potisna sporočila pa samo, če je posredovanje zanje vklopljeno. Nastavitve okolja so opisane v [Namestitev na lastni infrastrukturi](/sl/docs/on-premise).

## Povezane strani

- [Veriga licenc in prenos pooblastil](/sl/docs/license-chain)
- [Podaljšanje in revizija brez povezave](/sl/docs/license-chain-air-gapped)
- [Namestitev na lastni infrastrukturi](/sl/docs/on-premise)
