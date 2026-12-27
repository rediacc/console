---
title: "Upravljanje Hub"
description: "Spremljajte okolja Hub z nadzorno ploščo in revizijskim dnevnikom ter počistite zapuščene uporabniške podatke."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: sl
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Upravljanje Hub

Ta stran opisuje vsakodnevna opravila za delujoč Hub: nadzorno ploščo, revizijski dnevnik in čiščenje zapuščenih uporabniških podatkov. Za namestitev glejte [Hub](/sl/docs/hub).

## Nadzorna plošča

Vsak uporabnik ima nadzorno ploščo na `/_hub/dashboard` na domeni Hub. Prikazuje delujoča okolja z njihovim stanjem in predlogo, povezave z enim klikom na vsako pot, časovnike nedejavnosti ter porabo diska, število vsebnikov in slik za vsakega uporabnika. Statistika se osveži približno vsakih 30 sekund.

## Revizijski dnevnik

Vsak dogodek vsebnika ali slike, ki ga sproži uporabnik na demonu posameznega uporabnika (ustvarjanje, zagon, ustavitev, uničenje, prisilna zaustavitev, prenos s strežnika, prenos na strežnik), se doda kot ena vrstica JSON v `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Dnevnik se nadaljuje, ko se vsebnik odstrani in ustvari nov. Njegovo velikost omejite z `logrotate`:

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

## Čiščenje zapuščenih podatkov

Na gostiteljih, ki dolgo tečejo, se kopičijo podatkovni koreni posameznih uporabnikov. Najprej si oglejte in nato odstranite tiste, katerih demona ni več in so starejši od praga (privzeto 30 dni). Odstranijo se tudi slike v njih:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Za vsakodnevno izvajanje drugi ukaz dodajte v razporejevalnik gostitelja, na primer cron. `--max-age` sprejme ure, dneve ali tedne, na primer `12h`, `30d` ali `2w`, ne pa `0`.

## Ustavitev uporabnikovega okolja

Na [nadzorni plošči](#dashboard) je pri vsakem okolju gumb **Stop**. Uporabniki ustavljajo svoja okolja. Skrbnik vidi vsa okolja in lahko ustavi vsako od njih. Ustavitev konča tekoče procese. Delovni prostor in domača mapa ostaneta, razen v [efemernem načinu](/sl/docs/hub-configuration#ephemeral-mode).

Če želite določiti skrbnike, v `hub/.env` nastavite `HUB_ADMIN_USERS` na njihova uporabniška imena, ločena z vejicami, in na stroju znova zaženite Hub:

```bash
sudo systemctl restart rediacc-hub
```

Ponovni zagon okolij ne ustavi in uporabniki ostanejo prijavljeni.

Uporabnik root lahko dela tudi na stroju, na katerem teče Hub, brez prijave. Kadar Hub posluša na drugih vratih kot 7112, dodajte `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Odstranitev uporabnika pri ponudniku začne veljati ob naslednji prijavi. `signout` dostop konča takoj in zapre odprte terminale, okolje pa teče naprej do ukaza `stop` ali do izteka časa nedejavnosti. Uporabnika pred ustavitvijo odjavite, ker naslednja zahteva prijavljenega uporabnika okolje znova zažene.

Za `HUB_ADMIN_USERS`, tri ukaze in `--max-age` v dnevih ali tednih je potreben agent Rediacc, novejši od 4.0.1. Posodobi ga `rdc machine setup <machine>`.

## Povezane strani

- [Hub](/sl/docs/hub)
- [Konfiguracija Hub](/sl/docs/hub-configuration)
- [Hub OAuth](/sl/docs/hub-oauth)
- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
