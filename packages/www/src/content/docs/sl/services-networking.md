---
title: "Omrežje storitev"
description: "Kako storitve dobijo lastne naslove IP, kako se vsebniki dosežejo po imenu in kako se obnašajo pravila ponovnega zagona."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: sl
sourceHash: "3cc17f5ccb1ce400"
---

# Omrežje storitev

Vsak repozitorij dobi svoj zasebni obseg naslovov, vsaka storitev pa v njem svoj naslov. Storitve v različnih repozitorijih lahko brez sporov uporabljajo ista vrata vendar ne morejo doseči druga druge. Kako so storitve dosegljive prek povratnega posredniškega strežnika, je opisano na strani [Omrežje](/sl/docs/networking).

## Preslikava storitev

`.rediacc.json` v korenski mapi repozitorija vsakemu imenu storitve določi **režo**, vsaka reža pa je en naslov v obsegu repozitorija:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Datoteke ni treba pisati ročno. `rdc repo up` v vsaki mapi z datoteko Rediaccfile poišče datoteko compose (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` ali `compose.yaml`), nove storitve doda v naslednjo prosto režo in shrani rezultat.

En repozitorij ima do 61 storitev (reže od 0 do 60). Reža obdrži svoj naslov ves čas obstoja repozitorija, zato po uvedbi ne spreminjajte dodelitev rež.

Vsak naslov je v datoteki Rediaccfile na voljo kot `{SERVICE}_IP`. Ime je zapisano z velikimi črkami, vezaji pa so spremenjeni v podčrtaje: `listmonk-app` postane `LISTMONK_APP_IP`.

## Uporaba storitev v Compose

`renet compose`, ukaz, s katerim Rediaccfile zaganja storitve, vsaki storitvi nastavi omrežje gostitelja. `network_mode: host` ne dodajajte ročno. Storitev lahko posluša na `0.0.0.0` ali `localhost` in kljub temu dobi svoj naslov. Za povezavo z drugo storitvijo uporabite njeno **ime storitve**, ki se razreši v pravi naslov, tudi v forkih.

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

`${POSTGRES_IP}` ne vstavljajte v povezovalne nize, shranjene v podatkovnih zbirkah ali konfiguracijskih datotekah. S tem vanje trajno zapišete naslov IP, porušite izolacijo forka in preverjanje ne uspe.

Forki dobijo poti pod poddomeno izvirnika, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Lastne domene se pri forkih preskočijo.

## Pravila ponovnega zagona

`restart: always`, `unless-stopped` in `on-failure` lahko varno ostanejo v Compose. Rediacc jih na delujočih vsebnikih nadomesti z `restart: no`, da Docker med ustvarjanjem kontrolne točke in obnovitvijo iz nje vsebnika ne more sam znova zagnati iz zastarelega stanja. Prvotna vrednost je shranjena v `.rediacc.json` pod `services.<name>.restart_policy`, nadzornik na ravni stroja pa ustavljene vsebnike znova zažene po njej.

- Nadzornik po zaustavitvi počaka 30 sekund, da ne bi oviral skrbnika, ki je pravkar zagnal `docker stop`.
- `on-failure` znova zažene samo po izhodu, različnem od nič. Čista zaustavitev (izhod 0) ni napaka in ostane ustavljena.
- Vsebniki, namerno ustavljeni za hladno varnostno kopijo, se po njej znova zaženejo ne glede na pravilo.
- `docker inspect` vedno pokaže `no`. Dejanski namen je shranjeno pravilo v `.rediacc.json`.
- Zastarelo shranjeno pravilo popravite tako, da znova zaženete `rdc repo up`, ki vsebnik ustvari na novo.

## Premostitveno omrežje je izklopljeno

Demon Docker repozitorija nima premostitvenega omrežja. Običajen `docker run <image>` v lupini repozitorija se zažene, vendar vsebnik nima DNS in odhodnega dostopa, ker bi sicer obšel izolacijo med repozitoriji. Za storitve uporabite `renet compose`. Za občasno razhroščevanje dodajte `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Povezane strani

- [Storitve](/sl/docs/services)
- [Omrežje](/sl/docs/networking)
- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
