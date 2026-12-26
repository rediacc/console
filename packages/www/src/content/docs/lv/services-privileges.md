---
title: "Privilēģijas un spējas"
description: "Ko drīkst darīt Rediaccfile funkcijas, kā operators piešķir vairāk un kuras spēju etiķetes konteineri var pieprasīt."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: lv
sourceHash: "cdaecf96720e54a1"
---

# Privilēģijas un spējas

`up()` un `down()` izpildās ar universālo lietotāju (`rediacc`), nevis root, smilškastē, kas ierobežo, kur tās var lasīt un rakstīt. Vide tiek izveidota funkcijai: mainīgie, kas uzskaitīti lapā [Pakalpojumi](/lv/docs/services), repozitorija `REDIACC_SECRET_*` vērtības un minimāls `PATH`. `sudo` nav pieejams nevienā gadījumā. Ierīce, kuras kodolam nav smilškastes, atsakās izpildīt `up()` un `down()`, nevis palaiž tās bez ierobežojumiem.

## Kas neizdodas un kā to salabot

Ja rindai vajag vairāk tiesību, nekā ir pēc noklusējuma, tā beidzas ar smilškastes kļūdu. Žurnāls un CLI parāda atbilstošo Rediaccfile rindu kopā ar atļaujas piešķiršanas komandu.

| Ko dara Rediaccfile | Ko redz | Risinājums |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Izņemiet `sudo`. Šim solim vai nu root nevajag, vai vajag atļauju |
| `chown` vai `rm -rf` direktorijam, kas pieder konteineram | `Operation not permitted` | Izpildiet soli vienreizējā konteinerā kā root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Ieraksta `.env` vai citus failus montējumā | Izdodas, faili pieder universālajam lietotājam | Nav vajadzīgs |
| Lasa aizsargātu sistēmas ceļu vai blokierīci | `Permission denied` | Palūdziet operatoram ceļa atļauju |
| Tieši lasa faila noslēpumu | `Permission denied` | Izmantojiet compose `secrets:` vai noslēpumu env režīmā |
| `nvidia-smi` bez ierīces atļaujas | Ierīce nav redzama | Piešķiriet ierīces atļauju, skatiet [GPU](/lv/docs/gpu) |
| `sysctl -w` | `Permission denied` | Iestatiet to vienu reizi ierīcē kā administrators |

## Lielākas piekļuves piešķiršana

Piekļuvi piešķir tikai operators un tikai ārpus repozitorija:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` pievieno vienu ceļu, tikai lasīšanai, ja vien nav norādīts `:rw`. Ierīce noraida ceļu, kas sasniedz citu repozitoriju, datu krātuvi vai Rediacc pašas konfigurāciju.
- `--root` funkcijas izpilda kā root, nesamazinot privilēģijas. Aukstā rezerves kopēšana šādu repozitoriju noraida.
- Aģents nevar piešķirt `--root`, ja vien operators pirms aģenta palaišanas nav iestatījis `REDIACC_ALLOW_GRAND_REPO`.
- Atzarojumam sākumā nav nevienas atļaujas.

## Norādiet, kas vajadzīgs Rediaccfile

Prasību norāda komentāra rinda. Tā ir tikai pieprasījums un neko nepiešķir:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` salīdzina deklarāciju ar atļaujām. Ja kādas trūkst, `up()` tiek noraidīta, pirms izpildās kāda rinda, un ziņojumā ir precīza piešķiršanas komanda. `down()` to nekad nepārbauda, tāpēc rediģēts komentārs nevar liegt operatoram izpildīt `repo down`. `machine converge` šādu repozitoriju izlaiž kā `needs_lifecycle_grant`.

## Spēju etiķetes

Konteineri sāk darbu ar minimālu Linux spēju (capabilities) kopu. Pakalpojums vairāk pieprasa ar compose etiķeti:

| Etiķete | Piešķir | Lietojums |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU kontrolpunkts un atjaunošana. Opcija `--checkpoint` šajā versijā netiek pieņemta. Skatiet [Noteikumi migrācijai darbības laikā](/lv/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` un `/dev/net/tun` | WireGuard klients konteinerā |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Visi pakalpojumi izmanto resursdatora tīklu, tāpēc WireGuard tuneli ierobežojiet konteinera iekšējā tīkla nosaukumvietā, lai tas nemainītu resursdatora maršrutēšanu. Opcijas, piemēram, `privileged: true`, `pid: host` un `ipc: host`, tiek noraidītas neatkarīgi no etiķetēm, un repozitorija Docker dēmons uz tām atbild ar `403`.

## Saistītās lapas

- [Pakalpojumi](/lv/docs/services)
- [GPU](/lv/docs/gpu)
- [MI aģentu drošība](/lv/docs/ai-agents-safety)
