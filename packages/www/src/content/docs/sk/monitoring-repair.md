---
title: "Monitorovanie: oprava"
description: "Použite bezpečné opravy nálezov o stave stroja a repozitárov, nastavte okno údržby a vyriešte kolízie pri overovaní ACME."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: sk
sourceHash: "c839e2225723c3cc"
---

# Monitorovanie: oprava

`rdc machine health` iba hlási. `rdc machine repair` koná pri nálezoch, ktoré majú bezpečnú opravu, a potom stroj znova skontroluje. Každá oprava najprv overí, že jej nález stále existuje, takže druhý beh hlási, že nie je čo robiť.

## Spustenie opravy

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Spustite s `--dry-run`, aby sa vypísalo, čo by sa vykonalo.
2. Spustite bez tohto prepínača, aby sa použili predvolene povolené opravy.
3. Prečítajte si opakovanú kontrolu na konci. Návratový kód je `0`, keď nič nezostalo, `1`, keď zostávajú varovania alebo položky iba pre prevádzkovateľa, a `2`, keď zostáva chyba alebo kritický nález alebo oprava zlyhala. Repair nikdy neskončí s kódom `3`.

Každá akcia sa zapíše do žurnálu stroja so značkou `rediacc-repair` a uvedie sa v poli `actions` výstupu `--output json`.

## Triedy opráv

| Trieda | Správanie |
|---|---|
| `auto-safe` | Spúšťa sa predvolene |
| `auto-with-backup` | Spúšťa sa iba s `--with-backup` po úspešnej snímke, neúspešná snímka opravu zruší |
| `operator-only` | Nespúšťa sa nikdy. Príkaz vypíše, čo spustiť ručne |

Všetko, čo odstraňuje pomenované údaje alebo stojí peniaze, je `operator-only`.

| Nález | Oprava |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim a potom odstránenie zastavených kontajnerov, osirelých zväzkov a nepoužívaných obrazov |
| `container.unhealthy`, `container.restart-loop` | Reštart kontajnera |
| Niektorá služba Rediacc stále beží v nahradenej verzii (kód sa končí na `.binary.replaced`) | Reštart dotknutých služieb repozitára (iba v okne údržby) |
| `cert.expiry.near` | Reštart proxy, aby znova skúsil predĺženie certifikátu |
| `acme.challenge.cname-shared` | Pridanie kotviaceho záznamu ACME (nižšie) |
| `repo.health.warning`, `repo.health.error` | Spustenie `repair()` repozitára |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Vypíše sa ako príkaz na spustenie |

Nálezy bez opravy, napríklad chyby SMART, teplota, pamäť a neúspešné overenie zálohy, sa iba hlásia. Čistenie sa nikdy nedotkne domovských priečinkov používateľov Hubu.

## Okno údržby

Niektoré opravy sa spúšťajú iba v okne údržby stroja, zapísanom ako `HH:MM-HH:MM` v UTC (môže prechádzať cez polnoc). Stroj bez okna ich sám nikdy nespustí.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` spustí ručne opravy určené iba pre okno.

## Oprava repozitára

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Príkaz spustí funkcie `repair()`, ktoré deklaruje Rediaccfile ([Služby](/sk/docs/services)), s rovnakými triedami. `repair()` bez deklarácie je `operator-only` a spustí sa iba po potvrdení alebo s `--yes`. Potom sa stav znova skontroluje a návratový kód zodpovedá výslednej úrovni: `0` v poriadku alebo bez kontroly, `1` varovanie, `2` chyba alebo neúspešná oprava.

## Kolízie pri overovaní ACME

Zástupný záznam DNS typu CNAME spôsobí, že ho nasledujú všetky názvy `_acme-challenge.<host>`, takže predlžovanie certifikátov koliduje. Oprava pridá pri každom kolidujúcom názve záznam TXT s hodnotou `rediacc-acme-anchor` pomocou tokenu Cloudflare, ktorý používa proxy, a potom proxy reštartuje. Existujúce záznamy sa nikdy nemenia. Spúšťa sa aj počas `rdc machine infra push`.

Pri zámernom delegovaní, napríklad keď `_acme-challenge.mail.example.com` ukazuje do inej zóny, uveďte názov certifikátu v `ACME_DELEGATED_NAMES` v súbore `config.env` proxy. Uvedené názvy sa nikdy nekotvia ani nehlásia. Bez použiteľného tokenu Cloudflare delegovanie ponechá nález ako `operator-only`. Keď kontrola nedokáže názov preložiť, nahlási `acme.challenge.unknown` ako varovanie.

## Súvisiace

- [Monitorovanie](/sk/docs/monitoring)
- [Služby](/sk/docs/services)
- [Repozitáre](/sk/docs/repositories)
