---
title: "Teenuste võrgundus"
description: "Kuidas teenused saavad loopback-IP-d, kuidas konteinerid üksteist nime järgi leiavad ja kuidas taaskäivituspoliitikad käituvad."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: et
sourceHash: "3e717c7f0501abc7"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Teenuste võrgundus

Iga hoidla saab oma alamvõrgu 64 loopback-aadressiga vahemikus `127.x.x.x` ja iga teenus seob selles unikaalse aadressi. Erinevate hoidlate teenused võivad kasutada samu porte konfliktideta. Teenuste pöördproksi kaudu avamise kohta vaata [Võrgundus](/et/docs/networking).

## Teenuste kaart

Hoidla juurkataloogi `.rediacc.json` vastendab iga teenuse nime **pesaga** ja iga pesa on üks aadress alamvõrgus:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Faili ei pea käsitsi kirjutama. `rdc repo up` skannib iga kataloogi, kus on Rediaccfile, compose-faili (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` või `compose.yaml`) järele, lisab uued teenused järgmisse vabasse pessa ja salvestab tulemuse.

Teenuse aadress on `slot + 2` hoidla alamvõrgus. Kaks esimest aadressi ja viimane on reserveeritud, seega mahub ühte hoidlasse kuni 61 teenust (pesad 0 kuni 60). Võrgu ID `2816` puhul on baas `127.0.11.0`:

| Teenus | Pesa | Aadress |
|---|---|---|
| api | 0 | `127.0.11.2` |
| postgres | 1 | `127.0.11.3` |
| redis | 2 | `127.0.11.4` |

Iga aadress eksporditakse Rediaccfile'ile kui `{SERVICE}_IP`, nimi suurtähtedega ja sidekriipsud alakriipsudeks: `listmonk-app` saab `LISTMONK_APP_IP`.

## Teenuste kasutamine compose'is

`renet compose` seab igale teenusele hostivõrgu. Ära lisa `network_mode: host` käsitsi. Teenus võib siduda `0.0.0.0` või `localhost` ja jõuab ikkagi oma aadressile. Teise teenusega ühendumiseks kasuta selle **teenuse nime**, mis lahendub õigele aadressile, hargnemised kaasa arvatud.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Ära pane `${POSTGRES_IP}` andmebaasidesse ega konfiguratsioonifailidesse salvestatud ühendusstringidesse. See põletab sisse toore IP, rikub hargnemise eraldatuse ja ebaõnnestub valideerimisel.

Hargnemised saavad marsruudid lähtehoidla alamdomeeni all, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Kohandatud domeenid jäetakse hargnemiste puhul vahele.

## Taaskäivituspoliitikad

`restart: always`, `unless-stopped` ja `on-failure` on ohutu compose'is alles jätta. Rediacc asendab need töötavatel konteineritel väärtusega `restart: no`, et Dockeri enda taaskäivitus ei saaks konteinerit kontrollpunkti ja taastamise ajal aegunud olekust jätkata. Algne väärtus salvestatakse faili `.rediacc.json` võtme `services.<name>.restart_policy` alla ja masinataseme valvur käivitab peatatud konteinerid selle järgi uuesti.

- Valvur ootab pärast peatamist 30 sekundit, et mitte võidelda operaatoriga, kes just käivitas `docker stop`.
- `on-failure` käivitab uuesti ainult nullist erineva väljumise järel. Puhas peatamine (väljumine 0) pole tõrge ja jääb peatatuks.
- Külma varukoopia jaoks tahtlikult peatatud konteinerid käivitatakse pärast uuesti, olenemata nende poliitikast.
- `docker inspect` näitab alati `no`. Salvestatud poliitika failis `.rediacc.json` on tegelik kavatsus.
- Aegunud salvestatud poliitika parandatakse käsuga `rdc repo up` uuesti, mis loob konteineri uuesti.

## Sillavõrk on väljas

Hoidla Dockeri deemonil pole sillavõrku. Lihtne `docker run <image>` hoidla kestas käivitub, kuid konteineril on ainult loopback-liides, DNS-i ja väljuvat ligipääsu pole, sest muidu läheks hoidlatevaheline loopback-eraldatus mööda. Kasuta teenuste jaoks käsku `renet compose`. Ad hoc silumiseks anna `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Seotud

- [Teenused](/et/docs/services)
- [Võrgundus](/et/docs/networking)
- [Varundamine ja taastamine](/et/docs/backup-restore)
