---
title: "Võrgundus"
description: "Kuidas eraldatud hoidlate teenused muutuvad kättesaadavaks: tuumavõrgu eraldatus, pöördproksi, automaatsed marsruudid ja läbitöötatud juurutus."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: et
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Võrgundus

Iga hoidla töötab oma eraldatud Dockeri deemonis oma privaatse aadressivahemikuga. Masinas olev pöördproksi avastab töötavad konteinerid nende siltide järgi ja marsruudib neile interneti liikluse, TLS-i ja TCP/UDP edastuse kaasa arvatud. See leht katab mudeli ja täieliku juurutuse. Üksikasjad asuvad alamlehtedel.

Selle kohta, kuidas teenused oma aadressid saavad ja `.rediacc.json` pesasüsteemi, vaata [Teenused](/et/docs/services-networking).

## Võrgu eraldatus

Eraldatus on automaatne ja vajab Linuxi tuuma 6.1 või uuemat.

- Teenused seovad harjumuspäraselt `0.0.0.0` või `127.0.0.1`. Igaüks jõuab ikkagi talle määratud aadressile.
- Hoidla ei jõua teise hoidla teenusteni. Hargnemisi käsitletakse samamoodi: ühendus, mille hargnemine teeb lähtehoidla aadressidele, jõuab hargnemise enda teenusteni, nii et hargnemine ei puuduta kunagi lähtehoidlat (vt [Piirangud](/et/docs/limits)).

## Kuidas marsruutimine töötab

Iga masina Traefiku pöördproksi tuvastab sekunditega töötavad konteinerid kõigist hoidlatest, loeb nende silte ja rakendab tulemuse: HTTP/HTTPS-marsruutimine, TLS-i lõpetamine ja TCP/UDP edastus.

Sildiga `rediacc.service_port` konteiner, mis on käivitatud käsuga `renet compose`, muutub marsruudistatavaks ilma käsitsi proksi seadistuseta. Rediacci agendi uuendamine masinas ei katkesta liiklust: proksi teenindab edasi oma viimast teadaolevat konfiguratsiooni ja rakenduse konteinereid ei puututa.

Marsruutimist juhivad kaks sildikihti:

- **`rediacc.*` sildid** süstitakse automaatselt. Teenus, mis määrab ka `rediacc.service_port`, saab automaatse marsruudi `{service}.{repo}.{machine}.{baseDomain}`. Hargnemine saab marsruudi `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Cloudflare'i tokeniga kasutab see lähtehoidla metamärgisertifikaati. Ilma tokenita saab iga aadress [oma sertifikaadi](/et/docs/networking-tls).
- **`traefik.*` sildid** kirjutatakse compose-faili kohandatud domeenide, TLS-i ja sisendpunktide jaoks.

Mõlema kihi kohta vaata [Marsruutimissildid](/et/docs/networking-labels).

## Veebirakenduse juurutamine

See juurutab rakenduse aadressil `app.example.com` koos TLS-iga. Andmebaasil pole Traefiki silte ja see jääb sisemiseks.

1. Seadista masin üks kord ([Masina ülesseadmine](/et/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Suuna `app.example.com` A-kirje masina avalikule IP-le ([DNS ja pordid](/et/docs/networking-dns-ports)).
3. Lisa teenusele siltid failis `docker-compose.yml`:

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

4. Käivita hoidla Rediaccfile'ist, mille `up()` täidab `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Mõne sekundi jooksul avastatakse marsruut ja küsitakse sertifikaati ning `https://app.example.com` on elus.

## Probleemide lahendamine

Masinas töötav Rediacci agent annab teada proksi olekust, selle marsruutidest ja nende tervisest. Töökohast:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Probleem | Põhjus | Parandus |
|---|---|---|
| Teenus puudub marsruutidest | Konteiner peatatud või sildid puuduvad | Kontrolli konteinerit hoidla deemonis ja selle silte |
| Sertifikaati ei väljastatud | DNS ei osuta masinale või Cloudflare'i token on kehtetu | Kontrolli DNS-i lahendust ja tokeni õigusi |
| 502 Bad Gateway | Rakendus ei kuula pordil `loadbalancer.server.port` | Sobita port rakendusega |
| TCP-port kättesaamatu | Port registreerimata | Käivita `rdc machine infra set <machine> --tcp-ports ...`, seejärel `rdc machine infra push` |
| Relee (STUN/TURN) kättesaamatu | Aadressid vahemällu salvestatud käivitamisel | Loo teenus uuesti pärast DNS-i või IP muutusi |

## Seotud

- [Marsruutimissildid](/et/docs/networking-labels)
- [TLS-sertifikaadid](/et/docs/networking-tls)
- [DNS ja pordid](/et/docs/networking-dns-ports)
- [Teenused](/et/docs/services)
- [Masina ülesseadmine](/et/docs/setup)
