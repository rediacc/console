---
title: "Oprávnenia a capabilities"
description: "Čo smú robiť funkcie v Rediaccfile, ako prevádzkovateľ povolí viac a o ktoré capabilities môžu kontajnery požiadať štítkom."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: sk
sourceHash: "cdaecf96720e54a1"
---

# Oprávnenia a capabilities

`up()` a `down()` bežia ako univerzálny používateľ (`rediacc`), nie ako root, v sandboxe, ktorý obmedzuje, odkiaľ môžu čítať a kam zapisovať. Prostredie sa zostavuje pre danú funkciu: premenné uvedené na stránke [Služby](/sk/docs/services), hodnoty `REDIACC_SECRET_*` daného repozitára a minimálna premenná `PATH`. `sudo` nie je dostupné v žiadnom prípade. Stroj, ktorého jadru chýba sandbox, `up()` a `down()` odmietne, nespustí ich bez obmedzenia.

## Čo zlyhá a ako to opraviť

Keď riadok potrebuje viac, než je predvolené, zlyhá s chybou sandboxu. Žurnál aj CLI vypíšu príslušný riadok z Rediaccfile spolu s príkazom na udelenie oprávnenia.

| Čo robí Rediaccfile | Čo vidí | Riešenie |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Vynechajte `sudo`. Krok buď nepotrebuje root, alebo potrebuje udelené oprávnenie |
| `chown` alebo `rm -rf` priečinka, ktorý vlastní kontajner | `Operation not permitted` | Spustite krok v jednorazovom kontajneri ako root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Zapisuje `.env` alebo iné súbory v pripojenom zväzku | Funguje, súbory patria univerzálnemu používateľovi | Žiadne |
| Číta chránenú systémovú cestu alebo blokové zariadenie | `Permission denied` | Požiadajte prevádzkovateľa o udelenie prístupu k ceste |
| Číta priamo súbor s tajomstvom | `Permission denied` | Použite `secrets:` v compose alebo tajomstvo v režime env |
| `nvidia-smi` bez udeleného zariadenia | Zariadenie chýba | Udeľte zariadenie, pozrite si [GPU](/sk/docs/gpu) |
| `sysctl -w` | `Permission denied` | Nastavte hodnotu jedenkrát na stroji ako správca |

## Udelenie širšieho prístupu

Prístup udeľuje iba prevádzkovateľ, a to mimo repozitára:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` pridá jednu cestu, iba na čítanie, ak neuvediete `:rw`. Stroj odmietne cestu, ktorá zasahuje do iného repozitára, dátového úložiska alebo vlastnej konfigurácie Rediacc.
- `--root` spúšťa funkcie ako root bez zníženia oprávnení. Studená záloha takýto repozitár odmietne.
- Agent nemôže udeliť `--root`, pokiaľ prevádzkovateľ nenastavil `REDIACC_ALLOW_GRAND_REPO` ešte pred spustením agenta.
- Fork začína bez akýchkoľvek udelených oprávnení.

## Deklarovanie potrieb Rediaccfile

Riadok s komentárom uvádza požiadavku. Je to iba žiadosť a nič neudeľuje:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` porovná deklaráciu s udelenými oprávneniami. Ak niektoré chýba, `up()` sa odmietne ešte pred spustením akéhokoľvek riadka a správa vypíše presný príkaz na udelenie. `down()` deklaráciu nikdy nekontroluje, takže upravený komentár nemôže prevádzkovateľovi zablokovať `repo down`. `machine converge` takýto repozitár preskočí ako `needs_lifecycle_grant`.

## Štítky pre capabilities

Kontajnery sa spúšťajú s minimálnou sadou capabilities Linuxu. Služba si o ďalšie žiada štítkom v compose:

| Štítok | Udeľuje | Na čo slúži |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Kontrolné body a obnovenie cez CRIU. `--checkpoint` sa v tejto verzii neprijíma. Pozrite [Pravidlá migrácie za behu](/sk/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` a `/dev/net/tun` | Klient WireGuard vo vnútri kontajnera |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Všetky služby používajú sieť hostiteľa, preto tunel WireGuard uzavrite do sieťového menného priestoru vo vnútri kontajnera, aby nemenil smerovanie hostiteľa. Voľby ako `privileged: true`, `pid: host` a `ipc: host` sa odmietajú bez ohľadu na štítky a démon Docker repozitára na ne odpovedá kódom `403`.

## Súvisiace

- [Služby](/sk/docs/services)
- [Grafické karty (GPU)](/sk/docs/gpu)
- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
