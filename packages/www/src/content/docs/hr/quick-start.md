---
title: "Brzi početak"
description: "Instalirajte rdc, dodajte poslužitelj i pokrenite uslugu u spremniku u šifriranom repozitoriju."
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: hr
sourceHash: "221846a8e7bff970"
---

# Brzi početak

Rediacc pokreće šifrirana, izolirana okruženja sa spremnicima na poslužiteljima u vlasništvu kupca. Repozitorij je jedna šifrirana datoteka na disku; kad se montira, postaje mapa s vlastitim Docker daemonom i podacima aplikacije. Ova stranica vodi od nove radne stanice do pokrenute usluge i njezina forka.

Koriste se dva alata. `rdc` je CLI na radnoj stanici. Rediacc agent radi na poslužitelju i instalira ga `rdc machine setup`, pa se na poslužitelj ništa ne instalira ručno.

## Instalacija CLI-ja

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` provjerava alate i SSH ključ. Windows, upravitelji paketa i Docker opisani su na stranici [Instalacija](/hr/docs/installation), a zahtjevi za poslužitelj na stranici [Zahtjevi](/hr/docs/requirements).

## SSH ključ za rdc

Poslužitelj mora vjerovati javnom ključu radne stanice.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Dodavanje i postavljanje poslužitelja

Ako imate račun, prije dodavanja poslužitelja pokrenite `rdc auth login`, a zatim [`rdc vault enable`](/hr/docs/config-storage-sync). Portal računa tada prikazuje poslužitelje i aplikacije ovog računala.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Postavljanje skenira ključeve poslužitelja, instalira Rediacc agent i stvara šifrirano spremište podataka. Mogućnosti su opisane na stranici [Postavljanje stroja](/hr/docs/setup).

## Stvaranje i pokretanje repozitorija

1. Stvorite repozitorij od 2 GB. Odmah se montira, a njegov se Docker daemon pokreće:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Ispišite predloške i primijenite jedan. Prije nego što se išta može pokrenuti, repozitoriju su potrebni `docker-compose.yml` i `Rediaccfile`:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Pokrenite usluge, a zatim provjerite stanje:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` po potrebi montira repozitorij.

## Rad unutar repozitorija

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code i terminal otvaraju se unutar sandboxa repozitorija, gdje `docker ps` prikazuje samo spremnike tog repozitorija. Tunel prosljeđuje port spremnika na `localhost`. Prijenos datoteka i druge mogućnosti opisani su na stranici [Alati](/hr/docs/tools).

## Fork repozitorija

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Fork je izolirana kopija koja s izvornikom dijeli nepromijenjene podatke, pa je spreman za nekoliko sekundi bez obzira na veličinu repozitorija. To je sigurno mjesto za isprobavanje migracije ili nadogradnje. Brisanje forka ne dira izvornik.

## Sigurnosno kopiranje i premještanje

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Snimke stanja spremaju se u spremište blokova, a za njih su potrebni poslužitelj korisničkih računa i licencirani repozitorij. `repo push` kopira repozitorij na drugi stroj. Rasporedi, čuvanje i obnova opisani su na stranici [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore).

## Povezano

- [Repozitoriji](/hr/docs/repositories) za promjenu veličine, fork i promicanje forka
- [Usluge](/hr/docs/services) za Rediaccfile
- [Umrežavanje](/hr/docs/networking) za domene i TLS
- [Arhitektura](/hr/docs/architecture) za model izolacije
- [Vodič za migraciju](/hr/docs/migration) za prijenos postojećeg projekta
- [Pravila za Rediacc](/hr/docs/rules-of-rediacc) prije prvog postavljanja u produkciju
- [Rješavanje problema](/hr/docs/troubleshooting)
