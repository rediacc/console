---
title: Hitri začetek
description: Namestite rdc, dodajte strežnik in zaženite storitev v vsebniku znotraj šifriranega repozitorija.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: sl
sourceHash: "221846a8e7bff970"
---

# Hitri začetek

Rediacc poganja šifrirana, izolirana vsebniška okolja na strežnikih, ki so v lasti stranke. Repozitorij je ena šifrirana datoteka na disku; ko je priklopljen, postane mapa z lastnim demonom Docker in podatki aplikacije. Ta stran vas vodi od nove delovne postaje do delujoče storitve in njenega forka.

Uporabljata se dve orodji. `rdc` je CLI na delovni postaji. Agent Rediacc teče na strežniku in ga namesti `rdc machine setup`, zato na strežniku ničesar ne namestite ročno.

## Namestite CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` preveri orodja in ključ SSH. Windows, upravljalnike paketov in Docker opisuje stran [Namestitev](/sl/docs/installation); zahteve za strežnik so na strani [Zahteve](/sl/docs/requirements).

## Nastavite ključ SSH za rdc

Strežnik mora zaupati javnemu ključu delovne postaje.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Dodajte in nastavite strežnik

Če imate račun, pred dodajanjem strežnika zaženite `rdc auth login` in nato [`rdc vault enable`](/sl/docs/config-storage-sync). Portal računa bo potem prikazoval strežnike in aplikacije tega računalnika.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Nastavitev prebere ključe gostitelja, namesti agenta Rediacc in ustvari šifrirano shrambo podatkov. Možnosti opisuje stran [Nastavitev stroja](/sl/docs/setup).

## Ustvarite in zaženite repozitorij

1. Ustvarite repozitorij velikosti 2 GB. Priklopi se in njegov demon Docker se zažene:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Izpišite predloge in eno uporabite. Repozitorij potrebuje `docker-compose.yml` in `Rediaccfile`, preden lahko v njem kaj zaženete:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Zaženite storitve in preverite stanje:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` po potrebi priklopi repozitorij.

## Delajte znotraj repozitorija

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code in terminal se odpreta v peskovniku repozitorija, kjer `docker ps` našteje samo vsebnike tega repozitorija. Tunel posreduje vrata vsebnika na `localhost`. Prenos datotek in druge možnosti opisuje stran [Orodja](/sl/docs/tools).

## Forkajte repozitorij

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Fork je izolirana kopija, ki si z izvirnikom deli nespremenjene podatke, zato je pripravljen v nekaj sekundah, ne glede na velikost repozitorija. Na njem lahko varno preizkusite selitev ali nadgradnjo. Brisanje forka pusti izvirnik nedotaknjen.

## Naredite varnostno kopijo in prenesite repozitorij

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Posnetki stanja se shranijo v shrambo kosov in potrebujejo strežnik uporabniških računov ter licenciran repozitorij. `repo push` kopira repozitorij na drug stroj. Urnike, hrambo in obnovitve opisuje stran [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore).

## Povezane strani

- [Repozitoriji](/sl/docs/repositories) za spreminjanje velikosti, forkanje in povišanje forka
- [Storitve](/sl/docs/services) za datoteko Rediaccfile
- [Omrežje](/sl/docs/networking) za domene in TLS
- [Arhitektura](/sl/docs/architecture) za model izolacije
- [Vodnik za selitev](/sl/docs/migration), če želite prenesti obstoječi projekt
- [Pravila Rediacc](/sl/docs/rules-of-rediacc) pred prvo produkcijsko uvedbo
- [Odpravljanje težav](/sl/docs/troubleshooting)
