---
title: "Oprávnění a capabilities"
description: "Co smějí funkce v Rediaccfile, jak jim provozovatel přidělí víc a o které štítky capabilities mohou kontejnery požádat."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: cs
sourceHash: "cdaecf96720e54a1"
---

# Oprávnění a capabilities

`up()` a `down()` běží pod univerzálním uživatelem (`rediacc`), ne jako root, v sandboxu, který omezuje, kde mohou číst a zapisovat. Prostředí se pro funkci sestaví: proměnné uvedené v části [Služby](/cs/docs/services), hodnoty `REDIACC_SECRET_*` daného repozitáře a minimální `PATH`. `sudo` není k dispozici v žádném případě. Stroj, jehož jádro sandbox nepodporuje, `up()` a `down()` odmítne, místo aby je spustil bez omezení.

## Co selže a jak to opravit

Když řádek potřebuje víc než výchozí nastavení, skončí chybou sandboxu. Journal a CLI vypíšou odpovídající řádek z Rediaccfile spolu s příkazem, který oprávnění udělí.

| Co Rediaccfile dělá | Co uvidíte | Řešení |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Odstraňte `sudo`. Krok buď root nepotřebuje, nebo potřebuje udělené oprávnění |
| `chown` nebo `rm -rf` adresáře, který vlastní kontejner | `Operation not permitted` | Spusťte krok v jednorázovém kontejneru jako root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Zapisuje `.env` nebo jiné soubory do připojeného svazku | Funguje, soubory patří univerzálnímu uživateli | Není potřeba |
| Čte chráněnou systémovou cestu nebo blokové zařízení | `Permission denied` | Požádejte provozovatele o udělení přístupu k cestě |
| Čte přímo tajný údaj typu soubor | `Permission denied` | Použijte compose `secrets:` nebo tajný údaj v režimu env |
| `nvidia-smi` bez uděleného zařízení | Zařízení chybí | Udělte přístup k zařízení, viz [GPU](/cs/docs/gpu) |
| `sysctl -w` | `Permission denied` | Nastavte jednou na stroji jako správce |

## Udělení dalšího přístupu

Přístup uděluje jen provozovatel, mimo repozitář:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` přidá jednu cestu, jen pro čtení, pokud neuvedete `:rw`. Stroj odmítne cestu, která zasahuje do jiného repozitáře, do datového úložiště nebo do vlastní konfigurace Rediacc.
- `--root` spouští funkce jako root bez snížení oprávnění. Studená záloha takový repozitář odmítne.
- Agent nemůže udělit `--root`, pokud provozovatel nenastavil `REDIACC_ALLOW_GRAND_REPO` před spuštěním agenta.
- Fork začíná bez udělených oprávnění.

## Deklarace toho, co Rediaccfile potřebuje

Požadavek uvádí řádek s komentářem. Je to jen žádost a sám nic neuděluje:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` porovná deklaraci s udělenými oprávněními. Pokud některé chybí, `up()` se odmítne dřív, než se spustí jakýkoli řádek, a zpráva vypíše přesný příkaz k udělení. `down()` deklaraci nikdy nekontroluje, takže upravený komentář nemůže provozovateli zablokovat `repo down`. `machine converge` takový repozitář přeskočí jako `needs_lifecycle_grant`.

## Štítky capabilities

Kontejnery začínají s minimální sadou linuxových capabilities. Služba si o další řekne štítkem v compose:

| Štítek | Uděluje | K čemu slouží |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Checkpoint a obnovení pomocí CRIU. `--checkpoint` se v této verzi nepřijímá. Viz [Pravidla živé migrace](/cs/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` a `/dev/net/tun` | Klient WireGuard uvnitř kontejneru |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Každá služba používá síť hostitele, proto tunel WireGuard uzavřete do síťového jmenného prostoru uvnitř kontejneru, aby neměnil směrování hostitele. Volby jako `privileged: true`, `pid: host` a `ipc: host` jsou odmítnuty bez ohledu na štítky a démon Dockeru repozitáře na ně odpoví `403`.

## Související

- [Služby](/cs/docs/services)
- [GPU](/cs/docs/gpu)
- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
