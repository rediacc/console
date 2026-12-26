---
title: "Nastavitev stroja"
description: "Ustvarite konfiguracijo, registrirajte strežnik in ga pripravite za šifrirane repozitorije."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: sl
sourceHash: "af09c2e52c2868a8"
---

# Nastavitev stroja

Stroj je strežnik, ki gosti repozitorije. Nastavite ga s tremi ukazi: ustvarite konfiguracijo, registrirajte strežnik in ga pripravite. Javni promet, zaledja shrambe in ustvarjanje strežnikov v oblaku so neobvezni in opisani na svojih straneh.

## Ustvarjanje konfiguracije

Konfiguracija je poimenovana datoteka, ki hrani nastavitve SSH, stroje in preslikave repozitorijev. Shranjena je v `~/.config/rediacc/<name>.json`; privzeta konfiguracija je `rediacc.json` in se samodejno ustvari ob prvi uporabi.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Če želite ključ pozneje zamenjati, zaženite `rdc config ssh set --key <path>`.

## Dodajanje stroja

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Možnost | Opis |
|--------|-------------|
| `--ip <address>` | Naslov IP ali ime gostitelja strežnika |
| `--user <username>` | Uporabnik SSH, ki potrebuje pravice `sudo` |
| `--port <port>` | Vrata SSH, privzeto `22` |

Ukaz pridobi gostiteljske ključe SSH strežnika. Po ponovni namestitvi strežnika jih osvežite z `rdc machine scan-keys server-1`. Registrirane stroje izpišete z `rdc machine list`.

## Priprava stroja

```bash
rdc machine setup server-1
```

Ukaz namesti ustrezno različico agenta Rediacc, Docker, containerd in orodja za šifriranje diskov, ustvari sistemskega uporabnika `rediacc` in pripravi shrambo podatkov, ki hrani šifrirane repozitorije. Brez skrbi ga lahko zaženete znova.

| Možnost | Opis |
|--------|-------------|
| `--datastore-path <path>` | Mapa shrambe podatkov na strežniku, privzeto `/mnt/rediacc` |
| `--datastore-size <size>` | Delež diska za dodelitev, privzeto `95%`; sprejme `50G` ali `1T` |
| `--offline` | Nastavitev brez povezave z omrežjem: brez klicev upravljalnika paketov, zato morajo biti Docker in njegova orodja že nameščeni |
| `--no-converge` | Preskoči ponovni zagon demonov repozitorijev, ki delujejo s starejšo postavitvijo izvajalnega okolja |
| `--debug` | Podroben izpis |

Zaledja shrambe podatkov in spreminjanje velikosti so opisani na strani [Shrambe podatkov](/sl/docs/setup-datastore).

## Preverjanje povezave

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Prvi ukaz prek SSH izvede en ukaz na stroju. `rdc doctor` preveri lokalna orodja, ključ SSH in konfiguracijo. Napake so pojasnjene na strani [Odpravljanje težav](/sl/docs/troubleshooting).

## Konfiguracija infrastrukture

Stroj, ki streže javni promet, potrebuje osnovno domeno, javne naslove in kontakt za TLS. Nastavite jih z `rdc machine infra set` in prenesete z `rdc machine infra push`. Možnosti in obnašanje DNS so opisani na strani [Nastavitev javnega prometa](/sl/docs/setup-infrastructure).

## Več konfiguracij

Za vsako okolje imejte svojo konfiguracijo in jo pri katerem koli ukazu izberite z `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` izpiše aktivno konfiguracijo. Spremenljivka okolja `REDIACC_CONFIG` izbere konfiguracijo za celotno lupino.

## Povezane strani

- [Shrambe podatkov](/sl/docs/setup-datastore) za lokalno shrambo in shrambo Ceph
- [Nastavitev javnega prometa](/sl/docs/setup-infrastructure) za domene, TLS in DNS
- [Ustvarjanje strežnikov v oblaku](/sl/docs/setup-cloud-provisioning) za ustvarjanje strežnikov pri ponudniku
- [Zahteve](/sl/docs/requirements) za podprte strežniške operacijske sisteme
- [Repozitoriji](/sl/docs/repositories) za naslednji korak
