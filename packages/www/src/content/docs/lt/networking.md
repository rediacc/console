---
title: "Tinklas"
description: "Kaip izoliuotų saugyklų paslaugos tampa pasiekiamos: branduolio tinklo izoliavimas, atvirkštinis tarpinis serveris, automatiniai maršrutai ir išsamus diegimo pavyzdys."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: lt
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Tinklas

Kiekviena saugykla veikia savo izoliuotame Docker demone su savo privačiu adresų rėžiu. Įrenginio atvirkštinis tarpinis serveris pagal žymas aptinka veikiančius konteinerius ir nukreipia į juos interneto srautą, įskaitant TLS ir TCP/UDP persiuntimą. Šiame puslapyje aprašytas modelis ir išsamus diegimas. Detalės pateiktos susijusiuose puslapiuose.

Kaip paslaugos gauna adresus ir apie `.rediacc.json` lizdų sistemą žr. [Paslaugų tinklas](/lt/docs/services-networking).

## Tinklo izoliavimas

Izoliavimas yra automatinis, jam reikia Linux branduolio 6.1 arba naujesnio.

- Paslaugos, kaip įprasta, klauso adresu `0.0.0.0` arba `127.0.0.1`. Vis tiek kiekviena veikia savo priskirtu adresu.
- Saugykla negali pasiekti kitos saugyklos paslaugų. Su atšakomis elgiamasi taip pat: atšakos jungtis į pirminės saugyklos adresus pasiekia pačios atšakos paslaugas, todėl atšaka niekada nepaliečia pirminės saugyklos (žr. [Ribos ir kvotos](/lt/docs/limits)).

## Kaip veikia maršrutizavimas

Kiekviename įrenginyje veikiantis Traefik atvirkštinis tarpinis serveris per kelias sekundes aptinka veikiančius visų saugyklų konteinerius, perskaito jų žymas ir pritaiko rezultatą: HTTP/HTTPS maršrutizavimą, TLS užbaigimą ir TCP/UDP persiuntimą.

Su `renet compose` paleistas konteineris, turintis žymą `rediacc.service_port`, tampa pasiekiamas be rankinio tarpinio serverio konfigūravimo. Atnaujinant Rediacc agentą įrenginyje srautas nenutrūksta: tarpinis serveris toliau aptarnauja pagal paskutinę žinomą konfigūraciją, o programų konteineriai lieka nepaliesti.

Maršrutizavimą valdo dviejų lygių žymos:

- **`rediacc.*` žymos** įterpiamos automatiškai. Paslauga, kuriai nustatyta ir `rediacc.service_port`, gauna automatinį maršrutą `{service}.{repo}.{machine}.{baseDomain}`. Atšaka gauna `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Su Cloudflare žetonu ji naudoja pirminės saugyklos pakaitos (wildcard) sertifikatą. Be jo kiekvienas adresas gauna [atskirą sertifikatą](/lt/docs/networking-tls).
- **`traefik.*` žymos** rašomos compose faile nuosaviems domenams, TLS ir įėjimo taškams.

Apie abu lygius žr. [Maršrutizavimo žymos](/lt/docs/networking-labels).

## Žiniatinklio programos diegimas

Šiame pavyzdyje programa įdiegiama adresu `app.example.com` su TLS. Duomenų bazė neturi Traefik žymų ir lieka vidinė.

1. Vieną kartą sukonfigūruokite įrenginį ([Įrenginio sąranka](/lt/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Nukreipkite `app.example.com` A įrašą į viešą įrenginio IP ([DNS ir prievadai](/lt/docs/networking-dns-ports)).
3. Pridėkite žymas paslaugai faile `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Paleiskite saugyklą iš Rediaccfile, kurio `up()` vykdo `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Per kelias sekundes maršrutas aptinkamas ir paprašoma sertifikato, o `https://app.example.com` pradeda veikti.

## Trikčių šalinimas

Įrenginyje veikiantis Rediacc agentas praneša tarpinio serverio būseną, jo maršrutus ir jų būklę. Iš darbo kompiuterio:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problema | Priežastis | Sprendimas |
|---|---|---|
| Paslaugos nėra tarp maršrutų | Konteineris sustabdytas arba trūksta žymų | Patikrinkite konteinerį saugyklos demone ir jo žymas |
| Sertifikatas neišduotas | DNS nerodo į įrenginį arba Cloudflare žetonas netinkamas | Patikrinkite DNS vardų keitimą į adresus ir žetono teises |
| 502 Bad Gateway | Programa neklauso `loadbalancer.server.port` prievado | Suderinkite prievadą su programa |
| TCP prievadas nepasiekiamas | Prievadas neužregistruotas | Įvykdykite `rdc machine infra set <machine> --tcp-ports ...`, tada `rdc machine infra push` |
| Retransliavimo serveris (STUN/TURN) nepasiekiamas | Adresai įrašyti į podėlį paleidimo metu | Po DNS ar IP pakeitimų paslaugą sukurkite iš naujo |

## Susiję puslapiai

- [Maršrutizavimo žymos](/lt/docs/networking-labels)
- [TLS sertifikatai](/lt/docs/networking-tls)
- [DNS ir prievadai](/lt/docs/networking-dns-ports)
- [Paslaugos](/lt/docs/services)
- [Įrenginio sąranka](/lt/docs/setup)
