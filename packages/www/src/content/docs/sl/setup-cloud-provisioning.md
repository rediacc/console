---
title: "Ustvarjanje strežnikov v oblaku"
description: "Iz CLI rdc ustvarjajte in uničujte strežnike pri ponudniku oblaka, vključno s pripravo in nastavitvijo posredniškega strežnika."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: sl
sourceHash: "c11ae943b94e8040"
---

# Ustvarjanje strežnikov v oblaku

Namesto da strežnik ustvarite ročno, enkrat registrirajte ponudnika oblaka in prepustite ukazu `rdc machine provision`, da ustvari virtualni stroj, ga registrira in pripravi. Ustvarjanje poteka prek orodja [OpenTofu](https://opentofu.org/), ki mora biti nameščeno na delovni postaji.

## Priprava

1. Namestite OpenTofu z [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. V konfiguraciji registrirajte ključ SSH, da mu novi strežniki zaupajo:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Žeton API ponudnika izvozite v okoljsko spremenljivko. Žeton se nikoli ne podaja v ukazni vrstici.

## Dodajte ponudnika

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Možnost | Opis |
|--------|-------------|
| `--provider <source>` | Znani ponudnik, na primer `linode/linode` ali `hetznercloud/hcloud`. Preizkušenih je le nekaj. Nastavitve za AWS, Azure in Google Cloud še niso preizkušene |
| `--source <source>` | Izvor OpenTofu za ponudnika po meri, z `--resource`, `--ipv4-output` in `--ssh-key-attr` za preslikavo |
| `--token-env <var>` | Okoljska spremenljivka, ki vsebuje žeton API |
| `--region <region>`, `--type <type>`, `--image <image>` | Privzete vrednosti za nove stroje |
| `--ssh-user <user>` | Uporabnik SSH, privzeto `root` |

Obvezna je ena od možnosti `--provider` ali `--source`. `rdc provider list` pokaže registrirane ponudnike, `rdc provider remove <name>` pa enega izbriše.

## Ustvarite stroj

```bash
rdc machine provision prod-2 --provider my-linode
```

Ukaz:

1. Ustvari virtualni stroj.
2. Počaka na SSH.
3. Registrira stroj v konfiguraciji.
4. Namesti agenta Rediacc in njegove odvisnosti.
5. Nastavi posredniški strežnik in DNS, pri čemer osnovno domeno prevzame od drugih strojev v konfiguraciji, razen če je podana `--base-domain`.

`--region`, `--type` in `--image` preglasijo privzete vrednosti ponudnika za en stroj. `--no-infra` preskoči korak posredniškega strežnika in DNS, `--debug` pa izpiše podroben izhod.

## Uničite stroj

```bash
rdc machine deprovision prod-2
```

Ukaz uniči virtualni stroj in ga odstrani iz konfiguracije. Zahteva potrditev, razen če je podana `--force`, in deluje samo za stroje, ustvarjene z `machine provision`. `--archive-repos` arhivira vnose konfiguracije za repozitorije na stroju, pri čemer se poverilnice ohranijo in jih je mogoče obnoviti.

Ukaz najprej izpiše repozitorije na stroju. Zavrnjen je, tudi z `--force`, če katerega od njih trenutna konfiguracija ne navaja ali če seznama ni mogoče prebrati, ker bi se repozitorij druge konfiguracije izgubil. Stroj, ki ga ni več ali se ne odziva več, odstranite iz konfiguracije z `rdc machine remove prod-2`, ki ničesar ne uniči. Strežnik, ki še obstaja, nato izbrišete pri ponudniku.

## Povezane strani

- [Nastavitev stroja](/sl/docs/setup) za ročno ustvarjene strežnike
- [Nastavitev javnega prometa](/sl/docs/setup-infrastructure) za korak posredniškega strežnika in DNS
- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore) za zaščito repozitorijev pred uničenjem stroja
