---
title: "Umrežavanje usluga"
description: "Kako usluge dobivaju vlastite IP adrese, kako se spremnici međusobno pronalaze po nazivu i kako se ponašaju pravila ponovnog pokretanja."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: hr
sourceHash: "3cc17f5ccb1ce400"
---

# Umrežavanje usluga

Svaki repozitorij dobiva vlastiti privatni raspon adresa, a svaka usluga vlastitu adresu u njemu. Usluge u različitim repozitorijima mogu koristiti iste portove bez sukoba, a jedna drugoj ne mogu pristupiti. Kako se usluge izlažu putem obrnutog proxyja, opisuje stranica [Umrežavanje](/hr/docs/networking).

## Karta usluga

`.rediacc.json` u korijenu repozitorija svakom nazivu usluge pridružuje **utor**, a svaki je utor jedna adresa u rasponu repozitorija:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Datoteku ne morate pisati ručno. `rdc repo up` pretražuje svaki direktorij s datotekom Rediaccfile u potrazi za compose datotekom (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` ili `compose.yaml`), dodaje nove usluge u sljedeći slobodan utor i sprema rezultat.

Jedan repozitorij sadrži najviše 61 uslugu (utori od 0 do 60). Utor zadržava adresu dok repozitorij postoji, zato nakon postavljanja ne mijenjajte dodjele utora.

Svaka se adresa izvozi u datoteku Rediaccfile kao `{SERVICE}_IP`, s nazivom velikim slovima i spojnicama pretvorenima u podvlake: `listmonk-app` postaje `LISTMONK_APP_IP`.

## Korištenje usluga u compose datoteci

`renet compose`, naredba kojom datoteka Rediaccfile pokreće usluge, svakoj usluzi postavlja mrežu domaćina. Nemojte ručno dodavati `network_mode: host`. Usluga se može vezati na `0.0.0.0` ili `localhost` i svejedno završi na vlastitoj adresi. Za povezivanje s drugom uslugom upotrijebite njezin **naziv usluge**, koji se razrješava u pravu adresu, uključujući forkove.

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

Nemojte stavljati `${POSTGRES_IP}` u nizove za povezivanje spremljene u bazama podataka ili konfiguracijskim datotekama. Time se trajno upisuje IP adresa, narušava se izolacija forkova, a provjera ne prolazi.

Forkovi dobivaju rute pod poddomenom izvornika, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Prilagođene domene za forkove se preskaču.

## Pravila ponovnog pokretanja

`restart: always`, `unless-stopped` i `on-failure` možete bez brige ostaviti u compose datoteci. Rediacc ih na pokrenutim spremnicima zamjenjuje s `restart: no`, pa ponovno pokretanje koje izvodi sam Docker ne može nastaviti spremnik iz zastarjelog stanja tijekom izrade i vraćanja kontrolne točke. Izvorna vrijednost sprema se u `.rediacc.json` pod `services.<name>.restart_policy`, a nadzorni proces na razini stroja prema njoj ponovno pokreće zaustavljene spremnike.

- Nadzorni proces čeka 30 sekundi nakon zaustavljanja kako se ne bi sukobio s operaterom koji je upravo pokrenuo `docker stop`.
- `on-failure` ponovno pokreće samo nakon izlaza s kodom različitim od nule. Uredno zaustavljanje (izlaz 0) nije neuspjeh i spremnik ostaje zaustavljen.
- Spremnici namjerno zaustavljeni radi hladne sigurnosne kopije nakon toga se ponovno pokreću, bez obzira na pravilo.
- `docker inspect` uvijek prikazuje `no`. Stvarna namjera je pravilo spremljeno u `.rediacc.json`.
- Zastarjelo spremljeno pravilo ispravlja se ponovnim pokretanjem `rdc repo up`, koji iznova stvara spremnik.

## Premoštena mreža je isključena

Docker daemon repozitorija nema premoštenu (bridge) mrežu. Obična naredba `docker run <image>` u ljusci repozitorija pokreće spremnik, ali on nema DNS ni odlazni pristup jer bi inače zaobišao izolaciju među repozitorijima. Za usluge upotrijebite `renet compose`. Za povremeno otklanjanje pogrešaka dodajte `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Povezano

- [Usluge](/hr/docs/services)
- [Umrežavanje](/hr/docs/networking)
- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
