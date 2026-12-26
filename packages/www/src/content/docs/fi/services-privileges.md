---
title: "Oikeudet ja capabilityt"
description: "Mitä Rediaccfile-funktiot saavat tehdä, miten ylläpitäjä antaa lisää oikeuksia ja mitä capability-labeleita kontit voivat pyytää."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: fi
sourceHash: "cdaecf96720e54a1"
---

# Oikeudet ja capabilityt

`up()` ja `down()` ajetaan yleiskäyttäjänä (`rediacc`), ei roottina, hiekkalaatikossa, joka rajoittaa, mistä ne voivat lukea ja mihin kirjoittaa. Ympäristö rakennetaan funktiota varten: sivulla [Palvelut](/fi/docs/services) luetellut muuttujat, säilön `REDIACC_SECRET_*`-arvot ja minimaalinen `PATH`. `sudo` ei ole käytettävissä missään tapauksessa. Kone, jonka ytimestä hiekkalaatikko puuttuu, kieltäytyy ajamasta `up()`- ja `down()`-funktioita eikä aja niitä ilman rajoituksia.

## Mikä epäonnistuu ja miten se korjataan

Kun rivi tarvitsee enemmän oikeuksia kuin oletus antaa, se epäonnistuu hiekkalaatikon virheeseen. Järjestelmäloki ja CLI tulostavat vastaavan Rediaccfile-rivin ja oikeuden myöntävän komennon.

| Rediaccfile tekee | Tulos | Korjaus |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Poista `sudo`. Vaihe joko ei tarvitse rootia tai tarvitsee erikseen myönnetyn oikeuden |
| `chown` tai `rm -rf` hakemistoon, jonka omistaa kontti | `Operation not permitted` | Aja vaihe kertakäyttöisessä kontissa roottina: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Kirjoittaa `.env`-tiedoston tai muita tiedostoja liitoskohtaan | Toimii, tiedostot kuuluvat yleiskäyttäjälle | Ei tarvita |
| Lukee suojattua järjestelmäpolkua tai lohkolaitetta | `Permission denied` | Pyydä ylläpitäjältä polkuoikeus |
| Lukee tiedostosalaisuuden suoraan | `Permission denied` | Käytä composen `secrets:`-lohkoa tai env-tilan salaisuutta |
| `nvidia-smi` ilman laiteoikeutta | Laite puuttuu | Myönnä oikeus laitteeseen, katso [Näytönohjaimet (GPU)](/fi/docs/gpu) |
| `sysctl -w` | `Permission denied` | Aseta arvo kerran koneella ylläpitäjänä |

## Anna lisää oikeuksia

Vain ylläpitäjä antaa oikeuksia, säilön ulkopuolelta:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` lisää yhden polun, vain luku -oikeudella, ellei `:rw` ole annettu. Kone hylkää polun, joka ulottuu toiseen säilöön, tietovarastoon tai Rediaccin omaan konfiguraatioon.
- `--root` ajaa funktiot roottina ilman oikeuksien vähentämistä. Kylmävarmuuskopio hylkää tällaisen säilön.
- Agentti ei voi antaa `--root`-oikeutta, ellei ylläpitäjä ole asettanut `REDIACC_ALLOW_GRAND_REPO`-muuttujaa ennen agentin käynnistymistä.
- Haarauma alkaa ilman oikeuksia.

## Ilmoita, mitä Rediaccfile tarvitsee

Kommenttirivi ilmoittaa vaatimuksen. Se on vain pyyntö eikä myönnä mitään:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` vertaa ilmoitusta myönnettyihin oikeuksiin. Jos jokin puuttuu, `up()` hylätään ennen yhdenkään rivin ajamista, ja viesti tulostaa tarkan komennon, jolla oikeus myönnetään. `down()` ei koskaan tarkista tätä, joten muokattu kommentti ei voi estää ylläpitäjän `repo down` -komentoa. `machine converge` ohittaa tällaisen säilön merkinnällä `needs_lifecycle_grant`.

## Capability-labelit

Kontit käynnistyvät pienimmällä joukolla Linux-capabilityja. Palvelu pyytää lisää compose-labelilla:

| Label | Myöntää | Käyttötarkoitus |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU-tarkistuspiste ja palautus. Valitsinta `--checkpoint` ei hyväksytä tässä versiossa. Katso [Live-migraation säännöt](/fi/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` ja `/dev/net/tun` | WireGuard-asiakas kontin sisällä |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Kaikki palvelut käyttävät isäntäverkkoa, joten rajaa WireGuard-tunneli kontin sisäiseen verkkonimiavaruuteen, jotta se ei muuta isäntäkoneen reititystä. Valinnat, kuten `privileged: true`, `pid: host` ja `ipc: host`, hylätään labeleista riippumatta, ja säilön Docker-daemon vastaa niihin koodilla `403`.

## Aiheeseen liittyvää

- [Palvelut](/fi/docs/services)
- [Näytönohjaimet (GPU)](/fi/docs/gpu)
- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
