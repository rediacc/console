---
title: "Stebėjimas: taisymas"
description: "Pritaikykite saugius įrenginių ir saugyklų būklės radinių pataisymus, nustatykite priežiūros laikotarpį ir ištaisykite ACME iššūkių susidūrimus."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: lt
sourceHash: "c839e2225723c3cc"
---

# Stebėjimas: taisymas

`rdc machine health` tik praneša. `rdc machine repair` sutvarko radinius, kuriuos galima saugiai pataisyti, ir tada iš naujo patikrina įrenginį. Kiekvienas pataisymas pirmiausia įsitikina, kad jo radinys tebėra, todėl antras vykdymas praneša, kad nėra ką daryti.

## Taisymo paleidimas

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Paleiskite su `--dry-run`, kad pamatytumėte, kas būtų vykdoma.
2. Paleiskite be jos, kad būtų pritaikyti pagal numatytuosius nustatymus leidžiami pataisymai.
3. Pabaigoje perskaitykite pakartotinio patikrinimo rezultatą. Išėjimo kodas yra `0`, kai nieko neliko, `1`, kai liko įspėjimų ar tik operatoriui skirtų punktų, ir `2`, kai liko klaida ar kritinis radinys arba pataisymas nepavyko. Ši komanda niekada nebaigia darbo kodu `3`.

Kiekvienas veiksmas įrašomas į įrenginio žurnalą su žyma `rediacc-repair` ir išvardijamas `--output json` masyve `actions`.

## Pataisymų klasės

| Klasė | Elgsena |
|---|---|
| `auto-safe` | Vykdomas pagal numatytuosius nustatymus |
| `auto-with-backup` | Vykdomas tik su `--with-backup`, sėkmingai padarius momentinę kopiją; jei ji nepavyksta, pataisymas atšaukiamas |
| `operator-only` | Niekada nevykdomas. Komanda išveda, ką paleisti rankiniu būdu |

Viskas, kas ištrina pavadintus duomenis ar išleidžia pinigus, yra `operator-only`.

| Radinys | Pataisymas |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Atliekamas trim, tada pašalinami sustabdyti konteineriai, nepririšti tomai ir nenaudojami atvaizdai |
| `container.unhealthy`, `container.restart-loop` | Iš naujo paleidžiamas konteineris |
| Kuri nors Rediacc paslauga vis dar vykdo seną, jau pakeistą versiją (kodas baigiasi `.binary.replaced`) | Iš naujo paleidžiamos paveiktų saugyklų paslaugos (tik priežiūros laikotarpiu) |
| `cert.expiry.near` | Iš naujo paleidžiamas tarpinis serveris, kad pakartotų pratęsimą |
| `acme.challenge.cname-shared` | Pridedamas ACME inkaro įrašas (žemiau) |
| `repo.health.warning`, `repo.health.error` | Vykdoma saugyklos `repair()` |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Išvedama kaip komanda, kurią reikia paleisti |

Apie radinius be pataisymo, pavyzdžiui, SMART gedimus, temperatūrą, atmintį ir nepavykusį atsarginės kopijos patikrinimą, tik pranešama. Valymas niekada neliečia Hub naudotojų namų katalogų.

## Priežiūros laikotarpis

Kai kurie pataisymai vykdomi tik įrenginio priežiūros laikotarpiu, užrašomu `HH:MM-HH:MM` UTC laiku (jis gali apimti vidurnaktį). Įrenginys be tokio laikotarpio niekada jų nevykdo savarankiškai.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

Su `--window-override` pataisymus, leidžiamus tik priežiūros laikotarpiu, galima paleisti rankiniu būdu ir kitu metu.

## Saugyklos taisymas

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Komanda vykdo Rediaccfile deklaruotas `repair()` funkcijas ([Paslaugos](/lt/docs/services)) su tomis pačiomis klasėmis. `repair()` be deklaracijos yra `operator-only` ir vykdoma tik patvirtinus užklausą arba su `--yes`. Po to būklė patikrinama dar kartą, o išėjimo kodas atitinka galutinį lygį: `0` gerai arba patikros nėra, `1` įspėjimas, `2` klaida arba nepavykęs taisymas.

## ACME iššūkių susidūrimai

Jei DNS pakaitinis (wildcard) įrašas yra CNAME, kiekvienas `_acme-challenge.<host>` vardas seka paskui jį, todėl sertifikatų pratęsimai susiduria. Pataisymas prie kiekvieno susiduriančio vardo, naudodamas tarpinio serverio Cloudflare žetoną, prideda TXT įrašą su reikšme `rediacc-acme-anchor`, tada iš naujo paleidžia tarpinį serverį. Esami įrašai niekada nekeičiami. Šis pataisymas vykdomas ir per `rdc machine infra push`.

Jei delegavimas tyčinis, pavyzdžiui, `_acme-challenge.mail.example.com` rodo į kitą zoną, įrašykite sertifikato vardą į `ACME_DELEGATED_NAMES` tarpinio serverio faile `config.env`. Išvardytiems vardams inkarai niekada nepridedami ir apie juos nepranešama. Be tinkamo Cloudflare žetono delegavimo atveju radinys lieka `operator-only`. Kai patikrai nepavyksta rasti vardo per DNS, pranešama `acme.challenge.unknown` kaip įspėjimas.

## Susiję puslapiai

- [Stebėjimas](/lt/docs/monitoring)
- [Paslaugos](/lt/docs/services)
- [Saugyklos](/lt/docs/repositories)
