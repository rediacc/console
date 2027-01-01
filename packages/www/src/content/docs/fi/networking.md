---
title: "Verkko"
description: "Miten eristettyjen säilöjen palveluihin saadaan yhteys: ytimen verkkoeristys, käänteinen välityspalvelin, automaattiset reitit ja esimerkkikäyttöönotto."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: fi
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Verkko

Jokainen säilö toimii omassa eristetyssä Docker-daemonissaan, jolla on oma yksityinen osoitealue. Koneen käänteinen välityspalvelin löytää käynnissä olevat kontit niiden labelien perusteella ja reitittää niille internetliikenteen, myös TLS:n sekä TCP/UDP-edelleenohjauksen. Tämä sivu käsittelee mallin ja yhden kokonaisen käyttöönoton. Yksityiskohdat ovat alisivuilla.

Siitä, miten palvelut saavat osoitteensa, ja `.rediacc.json`-paikkajärjestelmästä kerrotaan sivulla [Palvelujen verkko](/fi/docs/services-networking).

## Verkkoeristys

Eristys on automaattinen ja vaatii Linux-ytimen version 6.1 tai uudemman.

- Palvelut sitoutuvat tavalliseen tapaan osoitteeseen `0.0.0.0` tai `127.0.0.1`. Jokainen päätyy silti omaan määrättyyn osoitteeseensa.
- Säilö ei saa yhteyttä toisen säilön palveluihin. Haaraumia kohdellaan samoin: haarauman yhteys emonsa osoitteisiin päätyy haarauman omiin palveluihin, joten haarauma ei koskaan koske emoon (katso [Rajat ja kiintiöt](/fi/docs/limits)).

## Miten reititys toimii

Jokaisen koneen Traefik-välityspalvelin havaitsee kaikkien säilöjen käynnissä olevat kontit sekunneissa, lukee niiden labelit ja soveltaa tuloksen: HTTP/HTTPS-reitityksen, TLS-yhteyksien purkamisen ja TCP/UDP-edelleenohjauksen.

Kontti, jolla on label `rediacc.service_port` ja joka käynnistetään komennolla `renet compose`, on reititettävissä ilman välityspalvelimen käsin tehtävää määritystä. Koneen Rediacc-agentin päivittäminen ei katkaise liikennettä: välityspalvelin jatkaa viimeksi tunnetulla konfiguraatiollaan, eikä sovelluskontteihin kosketa.

Reititystä ohjaa kaksi labelien tasoa:

- **`rediacc.*`-labelit** lisätään automaattisesti. Palvelu, jolla on lisäksi label `rediacc.service_port`, saa automaattisen reitin `{service}.{repo}.{machine}.{baseDomain}`. Haarauma saa reitin `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Cloudflare-tunnuksen kanssa se käyttää emon jokerimerkkivarmennetta. Ilman tunnusta jokainen osoite saa [oman varmenteen](/fi/docs/networking-tls).
- **`traefik.*`-labelit** kirjoitetaan compose-tiedostoon omia verkkotunnuksia, TLS:ää ja sisääntulopisteitä (entrypoints) varten.

Molemmat tasot kuvataan sivulla [Reitityslabelit](/fi/docs/networking-labels).

## Ota verkkosovellus käyttöön

Tässä sovellus otetaan käyttöön osoitteessa `app.example.com` TLS:llä. Tietokannassa ei ole Traefik-labeleita, joten se pysyy sisäisenä.

1. Määritä kone kerran ([Koneen käyttöönotto](/fi/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Osoita `app.example.com`-nimen A-tietue koneen julkiseen IP-osoitteeseen ([DNS ja portit](/fi/docs/networking-dns-ports)).
3. Lisää palvelulle labelit tiedostoon `docker-compose.yml`:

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

4. Käynnistä säilö. Sen Rediaccfile-tiedoston `up()` ajaa komennon `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Muutamassa sekunnissa reitti löytyy ja varmennetta pyydetään, ja `https://app.example.com` on käytössä.

## Vianmääritys

Koneen Rediacc-agentti raportoi välityspalvelimen tilan, sen reitit ja niiden kunnon. Työasemalta:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Ongelma | Syy | Korjaus |
|---|---|---|
| Palvelu puuttuu reiteistä | Kontti on pysäytetty tai labelit puuttuvat | Tarkista kontti säilön daemonissa ja sen labelit |
| Varmennetta ei myönnetty | DNS ei osoita koneeseen tai Cloudflaren tunnus on virheellinen | Tarkista DNS-nimenselvitys ja tunnuksen oikeudet |
| 502 Bad Gateway | Sovellus ei kuuntele porttia `loadbalancer.server.port` | Aseta portti sovelluksen mukaiseksi |
| TCP-porttiin ei saa yhteyttä | Porttia ei ole rekisteröity | Aja `rdc machine infra set <machine> --tcp-ports ...` ja sitten `rdc machine infra push` |
| Välityspalveluun (STUN/TURN) ei saa yhteyttä | Osoitteet jäivät välimuistiin käynnistyksessä | Luo palvelu uudelleen DNS- tai IP-muutosten jälkeen |

## Aiheeseen liittyvää

- [Reitityslabelit](/fi/docs/networking-labels)
- [TLS-varmenteet](/fi/docs/networking-tls)
- [DNS ja portit](/fi/docs/networking-dns-ports)
- [Palvelut](/fi/docs/services)
- [Koneen käyttöönotto](/fi/docs/setup)
