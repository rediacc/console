---
title: "Pažeidžiamumų atskleidimo politika"
description: "Kaip pranešti apie Rediacc saugumo pažeidžiamumą: taikymo sritis, pranešėjo teisinė apsauga, kaip pranešti ir kokių atsakymo terminų tikėtis."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: lt
sourceHash: "4ffe6edec047bdfd"
---

Rediacc laukia pranešimų apie savo produktų ir paslaugų saugumo pažeidžiamumus. Šioje politikoje nurodyta, kam ji taikoma, kaip pranešti ir ko gali tikėtis pranešėjas. Mašininiu būdu skaitomas kontaktų failas yra adresu `/.well-known/security.txt` (RFC 9116).

## Taikymo sritis

Politika taikoma, kai pranešimas susijęs su šiais dalykais:

- `rdc` CLI ir serveryje veikiantis Rediacc agentas.
- Paskyrų serveris, jo žiniatinklio portalas ir API.
- Rediacc svetainės domenuose `rediacc.com` ir `rediacc.cloud`.
- Laidų failai: vykdomieji failai, konteinerių atvaizdai ir diegimo programos.

Politika netaikoma, kai pranešama apie tai:

- Radiniai, kuriems reikia fizinės prieigos prie įrenginio arba jau pranešėjo valdomo galinio įrenginio.
- Paslaugos trikdymas srauto kiekiu, brukalas ir darbuotojų socialinė inžinerija.
- Automatinių skaitytuvų ataskaitos be įrodyto poveikio.
- Trečiųjų šalių programinės įrangos, kurią Rediacc platina nepakeistą, pažeidžiamumai. Apie juos praneškite pirminiam projektui, o kopiją mielai priimsime.

## Kaip pranešti

Pranešimą siųskite adresu [security@rediacc.com](mailto:security@rediacc.com), jei įmanoma, anglų kalba, ir nurodykite:

1. Paveiktą produktą ir versiją arba URL.
2. Veiksmus problemai atkurti arba veikiantį pavyzdį (proof of concept).
3. Numatomą poveikį.
4. Ar problema jau vieša arba išnaudojama.
5. Kontaktinį adresą ir ar norite būti paminėti.

Tikrų klientų duomenų į pranešimą neįtraukite: pakanka minimalaus prieigos įrodymo.

## Pranešėjo teisinė apsauga (safe harbour)

Rediacc nesiims ir nepalaikys teisinių veiksmų prieš sąžiningai veikiantį pranešėją, t. y. pranešėją, kuris:

- Testuoja tik savo paskyras, įrenginius ir duomenis arba Rediacc priklausančius išteklius.
- Sustoja įrodęs problemą, neskaitydamas, nekeisdamas, nekopijuodamas ir netrindamas kitų asmenų duomenų.
- Nepablogina paslaugos kitiems naudotojams.
- Praneša nedelsdamas ir laiko detales paslaptyje iki atskleidimo datos.

Šių ribų neperžengiantis darbas laikomas leistu, ir Rediacc tai patvirtins paklaususiai trečiajai šaliai.

## Atsakymo terminai

| Veiksmas | Tikslas |
|---|---|
| Gavimo patvirtinimas | 2 darbo dienos |
| Pirmasis įvertinimas su rimtumo lygiu | 5 darbo dienos |
| Naujienos apie eigą, kol pranešimas nagrinėjamas | Bent kas 14 dienų |
| Pataisymas ar poveikio sumažinimas, kritinė problema | 14 dienų nuo įvertinimo |
| Pataisymas ar poveikio sumažinimas, kitos patvirtintos problemos | 90 dienų nuo įvertinimo |

Jei pranešimui reikia daugiau laiko, paaiškinama kodėl ir nurodoma nauja data.

## Suderintas atskleidimas

Detalės paskelbiamos kartu su pataisymu, paprastai per 90 dienų nuo pirmojo įvertinimo. Pranešėjas, norintis skelbti anksčiau ar vėliau, nurodo datą, ir abi pusės susitaria. Jau realiai išnaudojamas pažeidžiamumas tvarkomas kaip incidentas ([Reagavimas į saugumo incidentus](/lt/docs/security-incident-response)).

## Padėka

Patvirtintas pranešimas paminimas laidos pastabose ar saugumo pranešime pranešėjo pasirinktu vardu ar slapyvardžiu. Rediacc neturi programos, pagal kurią už rastus pažeidžiamumus mokama.

## Susiję puslapiai

- [Reagavimas į saugumo incidentus](/lt/docs/security-incident-response)
- [Paskyros saugumas ir API](/lt/docs/account-security)
