---
title: "Kritinio lygio atsarginės kopijos"
description: "Nustatykite apsaugos tikslą saugyklai, kuri gali prarasti tik kelių minučių, o ne dienos duomenis, kabliu pristabdykite programą ir suderinkite langelio dydį."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: lt
sourceHash: "ee55e3ed023ec27a"
---

# Kritinio lygio atsarginės kopijos

Saugyklai, kuri gali prarasti tik kelių minučių, o ne dienos duomenis, nustatomas apsaugos tikslas. Tada momentinės kopijos daromos dažnai, įkeliami tik pasikeitę langeliai, o paskyra stebi, ar tikslo laikomasi.

## Tikslo nustatymas

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Komanda `rdc backup churn` išmatuokite, kiek saugykla keičiasi. Rezultate pateikiama prognozė ir rekomenduojamas langelio dydis.
2. Nustatykite tikslą vienai saugyklai su `--repo-rpo <repo>=<duration>` arba visoms saugykloms, kurias apima strategija, su `--rpo <duration>` (ne mažiau kaip `5m`, `none` jį pašalina).
3. Perskaitykite komandos parodytą mėnesinių išlaidų įvertį. Saugykla be matavimo atmetama, kol neįvykdyta `churn` arba nenurodyta `--no-estimate`. `--dry-run` parodo pakeitimą jo neįrašydama.

Tikslas yra galimo praradimo langas: laikas nuo paskutinio pakeitimo, kurį dar galima atkurti, iki gedimo, įskaitant įkėlimo laiką. Vykdymas, pasibaigęs vėliau nei numato tikslas, yra tikslo neįvykdymas, net jei momentinė kopija pavyksta. `rdc machine health` šalia tikslo rodo pasiektą reikšmę.

Nepasikeitusiai saugyklai vietoj naujos momentinės kopijos įrašomas vykdymas `unchanged`. Kiekvienas vykdymas turi terminą, todėl užstrigęs vykdymas nutraukiamas ir laikomas tikslo neįvykdymu. Vieno įrenginio saugyklos dalijasi viena vykdymo vieta.

## Įspėjimai apie neįvykdytą tikslą

Srautas, turintis tikslą, siunčia atskirą įspėjimą, kai vėluoja kitas jo vykdymas arba trys paskutiniai vykdymai tikslo neįvykdė, daugiausia kartą per 6 valandas vienam srautui. Įspėjime nurodomas tikslas, pasiekta reikšmė ir priežastis. Tikrinama kas valandą, todėl įspėjimas nuo neįvykdymo gali atsilikti iki valandos. Srautas be tikslo lieka kasdienėje santraukoje.

## Kablys prieš atsarginę kopiją

Saugykla gali pristabdyti savo programą, kol užfiksuojama failų sistema. Tam skirtos dvi neprivalomos Rediaccfile funkcijos.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Karštojo vykdymo metu įvykdoma `backup_prepare`, failų sistema užfiksuojama, o `backup_finish` po to įvykdoma visada, net jei paruošimas nepavyko. Įkėlimas prasideda tik `backup_finish` baigus darbą, todėl įkėlimo metu programa nelaikoma pristabdyta. Kiekvienai funkcijai pagal numatytuosius nustatymus skiriama 30 sekundžių (daugiausia 300), o jas viršijus ji nutraukiama. Momentinė kopija, padaryta naudojant kablį, įrašoma kaip `app-quiesced`, o be jo kaip `crash-consistent`. Šaltasis vykdymas kablio niekada nenaudoja.

Kablys yra saugyklos kodas ir vykdomas be atsarginės kopijos prisijungimo duomenų. Jei kablys nepavyksta arba viršija laiką, tai įrašoma ir apie tai pranešama, o viršijus `backup_finish` laiką įspėjama iš karto, nes programa gali būti likusi pristabdyta.

## Langelio dydis

Numatytasis langelis yra 4 MiB. Saugykla su daugybe smulkių išsklaidytų įrašymų, pavyzdžiui, su pašto serverio duomenimis, esant 1 MiB įkelia daug mažiau baitų, o dideliems susitelkusiems įrašymams mažesnis langelis nieko neduoda. `rdc backup churn` rekomenduoja dydį, o `--repo-cell-size mail=1M` pritaiko jį vykdant `strategy set`.

Pakeitus langelio dydį, saugykla įkeliama iš naujo: kiekvienas langelis įkeliamas dar kartą ir priskaičiuojamas kaip aktyvūs duomenys, kol saugojimo politika pašalina senąją grandinę, o atšakos, likusios prie senojo tinklelio, nebesidalija bendrais langeliais. Suplanuotas vykdymas tinklelio pats niekada nekeičia. Dydis, dėl kurio atvaizdas būtų padalytas į daugiau kaip 262 144 langelius, atmetamas.

## Susiję puslapiai

- [Atsarginių kopijų saugojimo trukmė ir vieta](/lt/docs/backup-restore-retention)
- [Atsarginės kopijos pagal tvarkaraštį](/lt/docs/backup-restore-schedules)
- [Atsarginių kopijų patikra ir taisymas](/lt/docs/backup-restore-verify)
