---
title: "Rad s uslugom Hub"
description: "Nadzirite okruženja usluge Hub pomoću nadzorne ploče i revizijskog dnevnika te očistite napuštene podatke korisnika."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: hr
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Rad s uslugom Hub

Ova stranica obuhvaća svakodnevne zadatke za Hub koji radi: nadzornu ploču, revizijski dnevnik i čišćenje napuštenih korisničkih podataka. Za instalaciju pogledajte [Hub](/hr/docs/hub).

## Nadzorna ploča

Svaki korisnik ima nadzornu ploču na `/_hub/dashboard` na domeni usluge Hub. Ona prikazuje pokrenuta okruženja s njihovim stanjem i predloškom, poveznice jednim klikom na svaku rutu, mjerače neaktivnosti te zauzeće diska, broj spremnika i slika po korisniku. Statistika se osvježava otprilike svakih 30 sekundi.

## Revizijski dnevnik

Svaki događaj spremnika ili slike koji korisnik pokrene na svom daemonu (create, start, stop, destroy, kill, pull, push) dodaje se kao jedan JSON redak u `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Dnevnik se nastavlja i kada se spremnik ukloni i stvori novi. Ograničite mu veličinu pomoću `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Čišćenje napuštenih podataka

Na poslužiteljima koji dugo rade gomilaju se korijenski direktoriji podataka po korisniku. Najprije pregledajte, a zatim uklonite one čiji daemon više ne postoji i koji su stariji od praga (zadano 30 dana). Uklanjaju se i slike u njima:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Za svakodnevno pokretanje zakažite drugu naredbu raspoređivačem poslužitelja, na primjer cronom. `--max-age` prima sate, dane ili tjedne, na primjer `12h`, `30d` ili `2w`, ali ne `0`.

## Zaustavljanje korisnikova okruženja

Na [nadzornoj ploči](#dashboard) svako okruženje ima gumb **Stop**. Korisnici zaustavljaju svoja. Administrator vidi sva okruženja i može zaustaviti svako od njih. Zaustavljanje prekida pokrenute procese. Radni prostor i početna mapa ostaju, osim u [efemernom načinu rada](/hr/docs/hub-configuration#ephemeral-mode).

Da biste odredili administratore, upišite njihova korisnička imena, odvojena zarezima, u `HUB_ADMIN_USERS` u datoteci `hub/.env` i ponovno pokrenite Hub na stroju:

```bash
sudo systemctl restart rediacc-hub
```

Ponovno pokretanje ne zaustavlja okruženja, a korisnici ostaju prijavljeni.

Korisnik root može raditi i na stroju na kojem je Hub, bez prijave. Kad Hub sluša na nekom drugom portu, a ne na 7112, dodajte `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Uklanjanje korisnika kod pružatelja počinje vrijediti pri sljedećoj prijavi. `signout` odmah prekida pristup i zatvara otvorene terminale, ali okruženje radi i dalje do naredbe `stop` ili do isteka vremena neaktivnosti. Odjavite korisnika prije zaustavljanja, jer sljedeći zahtjev prijavljenog korisnika ponovno pokreće okruženje.

Za `HUB_ADMIN_USERS`, tri naredbe i `--max-age` u danima ili tjednima potreban je Rediacc agent noviji od 4.0.1. Ažurira ga `rdc machine setup <machine>`.

## Povezano

- [Hub](/hr/docs/hub)
- [Konfiguracija usluge Hub](/hr/docs/hub-configuration)
- [Hub OAuth](/hr/docs/hub-oauth)
- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
