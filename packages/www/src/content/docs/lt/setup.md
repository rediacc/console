---
title: "Įrenginio sąranka"
description: "Sukurkite konfigūraciją, užregistruokite serverį ir paruoškite jį šifruotoms saugykloms."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: lt
sourceHash: "af09c2e52c2868a8"
---

# Įrenginio sąranka

Įrenginys yra serveris, kuriame laikomos saugyklos. Jam paruošti reikia trijų komandų: sukurti konfigūraciją, užregistruoti serverį ir jį paruošti. Viešas srautas, duomenų saugyklų posistemės ir serverių kūrimas debesijoje neprivalomi ir aprašyti atskiruose puslapiuose.

## Konfigūracijos sukūrimas

Konfigūracija yra pavadintas failas, kuriame laikomi SSH nustatymai, įrenginiai ir saugyklų susiejimai. Jis saugomas `~/.config/rediacc/<name>.json`; numatytoji konfigūracija yra `rediacc.json`, ji sukuriama automatiškai naudojant pirmą kartą.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Vėliau raktą pakeisite komanda `rdc config ssh set --key <path>`.

## Įrenginio pridėjimas

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Parinktis | Aprašymas |
|--------|-------------|
| `--ip <address>` | Serverio IP adresas arba vardas (hostname) |
| `--user <username>` | SSH naudotojas, kuriam reikia `sudo` teisių |
| `--port <port>` | SSH prievadas, pagal numatytuosius nustatymus `22` |

Komanda paima serverio SSH raktus (host key). Iš naujo įdiegus serverį, atnaujinkite juos komanda `rdc machine scan-keys server-1`. Užregistruotus įrenginius išvardija `rdc machine list`.

## Įrenginio paruošimas

```bash
rdc machine setup server-1
```

Komanda įdiegia atitinkamą Rediacc agentą, Docker, containerd ir disko šifravimo įrankius, sukuria sistemos naudotoją `rediacc` ir paruošia šifruotas saugyklas laikančią duomenų talpyklą. Ją saugu paleisti dar kartą.

| Parinktis | Aprašymas |
|--------|-------------|
| `--datastore-path <path>` | Duomenų talpyklos katalogas serveryje, pagal numatytuosius nustatymus `/mnt/rediacc` |
| `--datastore-size <size>` | Skiriama disko dalis, pagal numatytuosius nustatymus `95%`; priima `50G` arba `1T` |
| `--offline` | Sąranka atjungtame tinkle: paketų tvarkytuvė nekviečiama, todėl Docker ir jo įrankiai jau turi būti įdiegti |
| `--no-converge` | Nepaleisti iš naujo saugyklų demonų, veikiančių su senesne vykdymo aplinkos sandara |
| `--debug` | Išsami išvestis |

Apie duomenų talpyklų posistemes ir dydžio keitimą skaitykite puslapyje [Duomenų talpyklos](/lt/docs/setup-datastore).

## Ryšio patikrinimas

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Pirmoji komanda per SSH įvykdo vieną komandą. `rdc doctor` patikrina vietinį įrankių rinkinį, SSH raktą ir konfigūraciją. Klaidos paaiškintos puslapyje [Trikčių šalinimas](/lt/docs/troubleshooting).

## Infrastruktūros konfigūracija

Įrenginiui, aptarnaujančiam viešą srautą, reikia bazinio domeno, viešų adresų ir TLS kontakto. Jie nustatomi komanda `rdc machine infra set` ir nusiunčiami komanda `rdc machine infra push`. Parinktys ir DNS elgsena aprašytos puslapyje [Viešojo srauto sąranka](/lt/docs/setup-infrastructure).

## Kelios konfigūracijos

Kiekvienai aplinkai laikykite po vieną konfigūraciją ir bet kurioje komandoje pasirinkite ją su `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` išveda aktyvią konfigūraciją. Aplinkos kintamasis `REDIACC_CONFIG` parenka ją visam apvalkalui.

## Susiję puslapiai

- [Duomenų talpyklos](/lt/docs/setup-datastore): vietinė ir Ceph duomenų saugykla
- [Viešojo srauto sąranka](/lt/docs/setup-infrastructure): domenai, TLS ir DNS
- [Serverių kūrimas debesijoje](/lt/docs/setup-cloud-provisioning): serveriai pas pasirinktą teikėją
- [Reikalavimai](/lt/docs/requirements): palaikomos serverių operacinės sistemos
- [Saugyklos](/lt/docs/repositories): kitas žingsnis
