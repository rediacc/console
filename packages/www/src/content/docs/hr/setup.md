---
title: "Postavljanje stroja"
description: "Stvorite konfiguraciju, registrirajte poslužitelj i pripremite ga za šifrirane repozitorije."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: hr
sourceHash: "af09c2e52c2868a8"
---

# Postavljanje stroja

Stroj je poslužitelj koji sadrži repozitorije. Postavljate ga trima naredbama: stvorite konfiguraciju, registrirajte poslužitelj i pripremite ga. Javni promet, pozadine za pohranu i pripremanje u oblaku nisu obavezni i opisani su na vlastitim stranicama.

## Stvaranje konfiguracije

Konfiguracija je imenovana datoteka koja sadrži SSH postavke, strojeve i mapiranja repozitorija. Sprema se u `~/.config/rediacc/<name>.json`. Zadana konfiguracija je `rediacc.json` i automatski se stvara pri prvoj upotrebi.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Ključ kasnije zamijenite naredbom `rdc config ssh set --key <path>`.

## Dodavanje stroja

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Opcija | Opis |
|--------|-------------|
| `--ip <address>` | IP adresa ili naziv poslužitelja |
| `--user <username>` | SSH korisnik, kojem su potrebna prava `sudo` |
| `--port <port>` | SSH port, zadano `22` |

Naredba dohvaća SSH ključeve poslužitelja. Nakon ponovne instalacije poslužitelja osvježite ih naredbom `rdc machine scan-keys server-1`. Registrirane strojeve ispisuje `rdc machine list`.

## Priprema stroja

```bash
rdc machine setup server-1
```

Naredba instalira odgovarajućeg Rediacc agenta, Docker, containerd i alate za šifriranje diska, stvara sustavskog korisnika `rediacc` i priprema spremište podataka za šifrirane repozitorije. Možete je sigurno ponovno pokrenuti.

| Opcija | Opis |
|--------|-------------|
| `--datastore-path <path>` | Direktorij spremišta podataka na poslužitelju, zadano `/mnt/rediacc` |
| `--datastore-size <size>` | Dio diska koji se dodjeljuje, zadano `95%`; prihvaća `50G` ili `1T` |
| `--offline` | Postavljanje bez pristupa mreži: nema poziva upravitelju paketa, pa Docker i njegovi alati već moraju biti instalirani |
| `--no-converge` | Preskače ponovno pokretanje daemona repozitorija koji koriste stariji raspored izvršnog okruženja |
| `--debug` | Opširan ispis |

Pozadine spremišta podataka i promjena veličine opisane su na stranici [Spremišta podataka](/hr/docs/setup-datastore).

## Provjera veze

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Prva naredba izvršava jednu naredbu preko SSH-a. `rdc doctor` provjerava lokalne alate, SSH ključ i konfiguraciju. Pogreške su objašnjene na stranici [Rješavanje problema](/hr/docs/troubleshooting).

## Konfiguracija infrastrukture

Stroju koji poslužuje javni promet potrebni su osnovna domena, javne adrese i TLS kontakt. Postavljaju se naredbom `rdc machine infra set` i šalju naredbom `rdc machine infra push`. Opcije i ponašanje DNS-a opisani su na stranici [Postavljanje javnog prometa](/hr/docs/setup-infrastructure).

## Više konfiguracija

Držite po jednu konfiguraciju za svako okruženje i odaberite je u bilo kojoj naredbi s `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` ispisuje aktivnu konfiguraciju. Varijabla okruženja `REDIACC_CONFIG` odabire konfiguraciju za cijelu ljusku.

## Povezano

- [Spremišta podataka](/hr/docs/setup-datastore) za lokalnu i Ceph pohranu
- [Postavljanje javnog prometa](/hr/docs/setup-infrastructure) za domene, TLS i DNS
- [Stvaranje strojeva u oblaku](/hr/docs/setup-cloud-provisioning) za stvaranje poslužitelja kod pružatelja usluga
- [Zahtjevi](/hr/docs/requirements) za podržane operacijske sustave poslužitelja
- [Repozitoriji](/hr/docs/repositories) za sljedeći korak
