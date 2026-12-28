---
title: "TLS-varmenteet"
description: "Automaattiset Let's Encrypt -varmenteet, jokerimerkkivarmenteet, varmenteiden vienti säilöön ja asiakaspään välimuistin synkronointi."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: fi
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS-varmenteet

Varmenteet myönnetään automaattisesti Let's Encryptin kautta. Cloudflare-tunnuksen kanssa ne ovat jokerimerkkivarmenteita, jotka myönnetään DNS-01-haasteella. Ilman tunnusta jokainen osoite saa oman varmenteen. Tunnistetiedot asetetaan kerran konfiguraatiota kohti, ja kaikki koneet käyttävät niitä. Uusiminen tapahtuu koneella noin 30 päivää ennen vanhenemista ilman toimenpiteitä.

## Määritä varmenteiden myöntäminen

1. Luo Cloudflaren API-tunnus, jolla on oikeudet `Zone:Zone:Read` ja `Zone:DNS:Edit` suojattaviin verkkotunnuksiin.
2. Tallenna se ja vie konfiguraatio koneelle:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Ilman tunnusta HTTPS toimii jokaisessa osoitteessa, joka osoittaa koneeseen, kunhan Let's Encrypt tavoittaa siellä portin 443. Jokerimerkkivarmenteita ei voi myöntää, joten jokainen uusi osoite pyytää oman varmenteen, ja haarauma pyytää yhden jokaista verkkopalvelua kohti. Let's Encrypt sallii [50 varmennetta verkkotunnusta kohti viikossa](/fi/docs/limits-networking#https-routes-and-certificates).

## Mitä kukin reitti saa

Tunnuksen kanssa:

- **Automaattiset reitit** käyttävät säilökohtaista jokerimerkkivarmennetta `*.marketing.server-1.example.com`, joka pyydetään ensimmäisellä `rdc repo up` -kerralla.
- **Haaraumat** käyttävät emon jokerimerkkivarmennetta eivätkä koskaan käynnistä uutta pyyntöä.
- **Oman verkkotunnuksen reitit** (`rediacc.domain`) käyttävät perusverkkotunnuksen jokerimerkkivarmennetta `*.example.com`. Niiden toinen, koneen alla oleva osoite käyttää varmennetta `*.server-1.example.com`.
- **Reitit, joissa on `tls.certresolver=letsencrypt`**, saavat jokerimerkkinimet reitin isäntänimen perusteella. Perusverkkotunnuksen ulkopuolinen isäntänimi saa varmenteen vain kyseiselle nimelle.

## Käytä varmennetta kontin sisällä

Palvelu, joka lukee varmennetiedostot itse, kuten sähköpostipalvelin, saa ne käyttöönsä, kun sen reititettävällä kontilla on label `rediacc.cert_export=true`. Kone kirjoittaa silloin säilön liitokseen varmenteet niille isäntänimille, jotka mainitaan kyseisen säilön Traefik-säännöissä:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Vain säilön omat isäntänimet viedään, joten mikään säilö ei voi saada toisen säilön varmennetta. Tiedostot päivittyvät muutaman minuutin välein ja aina, kun reitit muuttuvat. Liitä hakemisto compose-tiedostosta vain luku -tilassa. Alihakemistossa, kuten `mail/`, oleva compose-tiedosto pääsee siihen ylähakemiston kautta:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Jos `data/tls/<domain>/` pysyy tyhjänä, tarkista kolme asiaa:

1. Reititettävällä kontilla on label `rediacc.cert_export=true`.
2. Verkkotunnus esiintyy jossakin kontin Traefikin `Host`- tai `HostSNI`-säännössä, ja sille on myönnetty varmenne.
3. Vienti on asennettu. `rdc machine infra push <machine>` asentaa sen yhdessä välityspalvelimen kanssa; aja komento uudelleen, jos olet epävarma.

## Asiakaspään varmennevälimuisti

CLI säilyttää konfiguraatiossa pakatun kopion myönnetyistä varmenteista perusverkkotunnuksen mukaan. Sen avulla useat koneet voivat jakaa varmenteet, ja se toimii myös ilman verkkoyhteyttä luettavana luettelona.

| Toimenpide | Komento |
|---|---|
| Nouda koneelta | `rdc machine infra tls pull <machine>` |
| Vie koneelle | `rdc machine infra tls push <machine>` |
| Nouda tilan tarkistuksen yhteydessä | `rdc machine status <machine> --sync-certs` |
| Näytä välimuisti | `rdc machine infra tls status` |
| Poista vanhentuneet merkinnät | `rdc config prune --certs-only` |

`rdc repo up` noutaa varmenteet automaattisesti, kun perusverkkotunnuksen välimuistikopio on yli 6 tuntia vanha. `rdc machine infra push` lähettää välimuistin koneelle, ja pidempään voimassa oleva varmenne jää voimaan. Jokainen nouto siivoaa pois vanhentuneet automaattisten reittien merkinnät ja yli 7 päivää sitten vanhentuneet varmenteet.

## Aiheeseen liittyvää

- [Verkko](/fi/docs/networking)
- [Reitityslabelit](/fi/docs/networking-labels)
- [DNS ja portit](/fi/docs/networking-dns-ports)
- [Koneen käyttöönotto](/fi/docs/setup#infrastructure-configuration)
