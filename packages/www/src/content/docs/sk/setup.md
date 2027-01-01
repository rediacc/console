---
title: "Nastavenie stroja"
description: "Vytvorte konfiguráciu, zaregistrujte server a pripravte ho na šifrované repozitáre."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: sk
sourceHash: "af09c2e52c2868a8"
---

# Nastavenie stroja

Stroj je server, ktorý hosťuje repozitáre. Nastavenie tvoria tri príkazy: vytvoriť konfiguráciu, zaregistrovať server a pripraviť ho. Verejná prevádzka, backendy úložiska a zriaďovanie serverov v cloude sú voliteľné a opisujú ich samostatné stránky.

## Vytvorenie konfigurácie

Konfigurácia je pomenovaný súbor s nastaveniami SSH, strojmi a priradeniami repozitárov. Ukladá sa do `~/.config/rediacc/<name>.json`. Predvolená konfigurácia je `rediacc.json` a vytvorí sa automaticky pri prvom použití.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Ak chcete kľúč neskôr zmeniť, spustite `rdc config ssh set --key <path>`.

## Pridanie stroja

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Voľba | Popis |
|--------|-------------|
| `--ip <address>` | IP adresa alebo názov hostiteľa servera |
| `--user <username>` | Používateľ SSH, ktorý potrebuje práva `sudo` |
| `--port <port>` | Port SSH, predvolene `22` |

Príkaz načíta hostiteľské kľúče SSH servera. Po preinštalovaní servera ich obnovte príkazom `rdc machine scan-keys server-1`. Zaregistrované stroje vypíše `rdc machine list`.

## Príprava stroja

```bash
rdc machine setup server-1
```

Príkaz nainštaluje zodpovedajúceho agenta Rediacc, Docker, containerd a nástroje na šifrovanie disku, vytvorí systémového používateľa `rediacc` a pripraví dátové úložisko pre šifrované repozitáre. Dá sa bezpečne spustiť znova.

| Voľba | Popis |
|--------|-------------|
| `--datastore-path <path>` | Priečinok dátového úložiska na serveri, predvolene `/mnt/rediacc` |
| `--datastore-size <size>` | Pridelený podiel disku, predvolene `95%`; prijíma aj `50G` alebo `1T` |
| `--offline` | Nastavenie v izolovanej sieti: bez volaní správcu balíčkov, takže Docker a jeho nástroje už musia byť nainštalované |
| `--no-converge` | Preskočí reštart démonov repozitárov, ktoré bežia so starším rozložením runtime |
| `--debug` | Podrobný výstup |

Backendy dátového úložiska a zmenu veľkosti opisujú [Dátové úložiská](/sk/docs/setup-datastore).

## Overenie pripojenia

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Prvý príkaz spustí jeden príkaz cez SSH. `rdc doctor` skontroluje lokálne nástroje, kľúč SSH a konfiguráciu. Chyby vysvetľuje [Riešenie problémov](/sk/docs/troubleshooting).

## Konfigurácia infraštruktúry

Stroj, ktorý obsluhuje verejnú prevádzku, potrebuje základnú doménu, verejné adresy a kontakt pre TLS. Nastavujú sa príkazom `rdc machine infra set` a odosielajú príkazom `rdc machine infra push`. Voľby a správanie DNS opisuje [Nastavenie verejnej prevádzky](/sk/docs/setup-infrastructure).

## Viac konfigurácií

Pre každé prostredie majte jednu konfiguráciu a vyberajte ju pri ľubovoľnom príkaze prepínačom `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` vypíše aktívnu konfiguráciu. Premenná prostredia `REDIACC_CONFIG` ju vyberie pre celý shell.

## Súvisiace

- [Dátové úložiská](/sk/docs/setup-datastore): lokálne úložisko a Ceph
- [Nastavenie verejnej prevádzky](/sk/docs/setup-infrastructure): domény, TLS a DNS
- [Zriaďovanie serverov v cloude](/sk/docs/setup-cloud-provisioning): servery od poskytovateľa
- [Požiadavky](/sk/docs/requirements): podporované serverové operačné systémy
- [Repozitáre](/sk/docs/repositories): ďalší krok
