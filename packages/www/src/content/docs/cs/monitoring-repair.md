---
title: "Monitoring: opravy"
description: "Použijte bezpečné opravy na zjištění o stavu strojů a repozitářů, nastavte okno údržby a vyřešte kolize u výzev ACME."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: cs
sourceHash: "c839e2225723c3cc"
---

# Monitoring: opravy

`rdc machine health` jen hlásí. `rdc machine repair` zasáhne u zjištění, která mají bezpečnou opravu, a pak stroj znovu zkontroluje. Každá oprava nejprve ověří, že zjištění stále trvá, takže druhý běh ohlásí, že není co dělat.

## Spuštění opravy

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Spusťte s `--dry-run`, abyste viděli, co by se provedlo.
2. Spusťte bez něj, a tím použijte opravy povolené ve výchozím stavu.
3. Na konci si přečtěte opětovnou kontrolu. Návratový kód je `0`, když nic nezbývá, `1`, když zbývají varování nebo položky jen pro obsluhu, a `2`, když zbývá chyba či kritické zjištění nebo některá oprava selhala. Repair nikdy nekončí kódem `3`.

Každá akce se zapíše do žurnálu stroje pod značkou `rediacc-repair` a uvede se v poli `actions` výstupu `--output json`.

## Třídy oprav

| Třída | Chování |
|---|---|
| `auto-safe` | Spouští se ve výchozím stavu |
| `auto-with-backup` | Spouští se jen s `--with-backup`, po úspěšném snímku; neúspěšný snímek opravu zruší |
| `operator-only` | Nikdy se nespustí. Příkaz vypíše, co spustit ručně |

Vše, co odstraňuje pojmenovaná data nebo stojí peníze, je `operator-only`.

| Zjištění | Oprava |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim a poté pročištění zastavených kontejnerů, osamocených svazků a nepoužívaných obrazů |
| `container.unhealthy`, `container.restart-loop` | Restart kontejneru |
| Služba Rediacc stále běží v nahrazené verzi (kód končí na `.binary.replaced`) | Restart dotčených služeb repozitářů (jen v okně údržby) |
| `cert.expiry.near` | Restart proxy, aby znovu zkusila prodloužení |
| `acme.challenge.cname-shared` | Přidání kotevního záznamu ACME (níže) |
| `repo.health.warning`, `repo.health.error` | Spuštění funkce `repair()` repozitáře |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Vypíše se příkaz ke spuštění |

Zjištění, pro která oprava není, například selhání SMART, teplota, paměť a neúspěšné ověření zálohy, se jen hlásí. Pročištění se nikdy nedotýká domovských adresářů uživatelů Hubu.

## Okno údržby

Některé opravy se spouštějí jen v okně údržby stroje, zapsaném jako `HH:MM-HH:MM` v UTC (může přesahovat půlnoc). Stroj bez okna je sám nikdy nespustí.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` spustí ručně opravy vyhrazené pro okno.

## Oprava repozitáře

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Příkaz spustí funkce `repair()`, které deklaruje Rediaccfile ([Služby](/cs/docs/services)), se stejnými třídami. Funkce `repair()` bez deklarace je `operator-only` a spustí se jen po potvrzení nebo s `--yes`. Poté se stav znovu zkontroluje a návratový kód odpovídá výsledné úrovni: `0` v pořádku nebo bez kontroly, `1` varování, `2` chyba nebo neúspěšná oprava.

## Kolize výzev ACME

Zástupný (wildcard) záznam DNS typu CNAME způsobí, že ho následuje každý název `_acme-challenge.<host>`, takže si prodlužování certifikátů navzájem překáží. Oprava přidá ke každému kolidujícímu názvu záznam TXT s hodnotou `rediacc-acme-anchor` pomocí tokenu Cloudflare z proxy a pak proxy restartuje. Existující záznamy se nikdy nemění. Oprava se spouští také během `rdc machine infra push`.

U záměrné delegace, například když `_acme-challenge.mail.example.com` ukazuje do jiné zóny, uveďte název certifikátu v `ACME_DELEGATED_NAMES` v souboru `config.env` proxy. Uvedené názvy se nikdy nekotví ani nehlásí. Bez použitelného tokenu Cloudflare zůstane při delegaci zjištění `operator-only`. Když kontrola nedokáže název přeložit, ohlásí `acme.challenge.unknown` jako varování.

## Související

- [Monitoring](/cs/docs/monitoring)
- [Služby](/cs/docs/services)
- [Repozitáře](/cs/docs/repositories)
