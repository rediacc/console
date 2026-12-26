---
title: "Õigused ja võimekused"
description: "Mida Rediaccfile'i funktsioonid tohivad teha, kuidas operaator annab rohkem ja milliseid võimekussilte konteinerid saavad taotleda."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: et
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Õigused ja võimekused

`up()` ja `down()` töötavad universaalkasutajana (`rediacc`), mitte juurena, liivakastis, mis piirab, kus nad lugeda ja kirjutada tohivad. Keskkond ehitatakse funktsiooni jaoks: lehel [Teenused](/et/docs/services) loetletud muutujad, hoidla `REDIACC_SECRET_*` väärtused ja minimaalne `PATH`. `sudo` pole kunagi saadaval. Masin, mille tuumas liivakasti pole, keeldub `up()` ja `down()` käitamisest, selle asemel et neid piiranguteta käivitada.

## Mis ebaõnnestub ja kuidas parandada

Kui rida vajab rohkem kui vaikimisi, ebaõnnestub see liivakasti veaga. Päevik ja CLI prindivad vastava Rediaccfile'i rea koos loakäsuga.

| Rediaccfile teeb | See näeb | Parandus |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Jäta `sudo` ära. Samm kas ei vaja juurõigusi või vajab luba |
| `chown` või `rm -rf` kataloogile, mida konteiner omab | `Operation not permitted` | Käivita samm ühekordses konteineris juurena: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Kirjutab `.env` või muid faile haakepunkti | Töötab, failid kuuluvad universaalkasutajale | Pole vaja |
| Loeb kaitstud süsteemiteed või plokkseadet | `Permission denied` | Küsi operaatorilt teeluba |
| Loeb failisaladust otse | `Permission denied` | Kasuta compose'i `secrets:` või env-režiimi saladust |
| `nvidia-smi` ilma seadmeloata | Seade puudub | Anna seadmeluba, vaata [GPU-d](/et/docs/gpu) |
| `sysctl -w` | `Permission denied` | Sea see üks kord masinas administraatorina |

## Rohkem ligipääsu andmine

Ligipääsu annab ainult operaator, hoidlast väljastpoolt:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` lisab ühe tee, kirjutuskaitstuna kui pole antud `:rw`. Masin lükkab tagasi tee, mis jõuab teise hoidlani, andmehoidlani või Rediacci enda konfiguratsioonini.
- `--root` käivitab funktsioonid juurena ilma õiguste langetamiseta. Külm varukoopia keeldub sellisest hoidlast.
- Agent ei saa anda `--root`, kui operaator pole enne agendi käivitamist seadnud `REDIACC_ALLOW_GRAND_REPO`.
- Hargnemine algab ilma loata.

## Deklareeri, mida Rediaccfile vajab

Kommentaarirea väidab nõude. See on ainult taotlus ega anna midagi:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` võrdleb deklaratsiooni lubadega. Kui üks puudub, lükatakse `up()` tagasi enne ühegi rea käivitamist ja teade prindib täpse loakäsu. `down()` ei kontrolli seda kunagi, seega ei saa muudetud kommentaar operaatori `repo down` blokeerida. `machine converge` jätab sellise hoidla vahele kui `needs_lifecycle_grant`.

## Võimekussildid

Konteinerid käivituvad minimaalse Linuxi võimekuste hulgaga. Teenus küsib rohkem compose'i sildiga:

| Silt | Annab | Kasuta |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU kontrollpunkt ja taastamine. Selles versioonis valikut `--checkpoint` vastu ei võeta. Vaata [Reaalajas migratsiooni reeglid](/et/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` ja `/dev/net/tun` | WireGuardi klient konteineri sees |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Iga teenus kasutab hostivõrku, seega piira WireGuardi tunnel konteineri-sisese võrgunimeruumiga, et see ei muudaks hosti marsruutimist. Valikud nagu `privileged: true`, `pid: host` ja `ipc: host` lükatakse tagasi olenemata siltidest ning hoidla Dockeri deemon vastab neile koodiga `403`.

## Seotud

- [Teenused](/et/docs/services)
- [GPU-d](/et/docs/gpu)
- [AI agendi ohutus](/et/docs/ai-agents-safety)
