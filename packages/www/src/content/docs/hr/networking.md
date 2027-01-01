---
title: "Umrežavanje"
description: "Kako usluge u izoliranim repozitorijima postaju dostupne: mrežna izolacija u jezgri, obrnuti proxy, automatske rute i razrađen primjer postavljanja."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: hr
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Umrežavanje

Svaki repozitorij radi u vlastitom izoliranom Docker daemonu s vlastitim privatnim rasponom adresa. Obrnuti proxy na stroju otkriva pokrenute spremnike iz njihovih oznaka i usmjerava internetski promet na njih, uključujući TLS i TCP/UDP prosljeđivanje. Ova stranica opisuje model i cjelovito postavljanje. Pojedinosti su na podstranicama.

Kako usluge dobivaju adrese i kako rade utori u `.rediacc.json`, opisuje stranica [Umrežavanje usluga](/hr/docs/services-networking).

## Mrežna izolacija

Izolacija je automatska i zahtijeva Linux jezgru 6.1 ili noviju.

- Usluge se kao i obično vežu na `0.0.0.0` ili `127.0.0.1`. Svaka ipak završava na vlastitoj dodijeljenoj adresi.
- Repozitorij ne može doći do usluga drugog repozitorija. Forkovi se tretiraju jednako: veza koju fork uspostavi prema adresama svog izvornika stiže do usluga samog forka, pa fork nikada ne dira izvornik (pogledajte [Ograničenja i kvote](/hr/docs/limits)).

## Kako radi usmjeravanje

Obrnuti proxy Traefik na svakom stroju za nekoliko sekundi preuzima pokrenute spremnike iz svih repozitorija, čita njihove oznake i primjenjuje rezultat: HTTP/HTTPS usmjeravanje, završetak TLS-a i TCP/UDP prosljeđivanje.

Do spremnika s oznakom `rediacc.service_port` koji je pokrenut naredbom `renet compose` promet stiže bez ručne konfiguracije proxyja. Ažuriranje Rediacc agenta na stroju ne prekida promet: proxy nastavlja posluživati posljednju poznatu konfiguraciju, a aplikacijski spremnici ostaju netaknuti.

Usmjeravanjem upravljaju dvije razine oznaka:

- **Oznake `rediacc.*`** dodaju se automatski. Usluga koja ima i oznaku `rediacc.service_port` dobiva automatsku rutu, `{service}.{repo}.{machine}.{baseDomain}`. Fork dobiva `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Uz Cloudflare token koristi zamjenski certifikat izvornika. Bez tokena svaka adresa dobiva [vlastiti certifikat](/hr/docs/networking-tls).
- **Oznake `traefik.*`** pišu se u compose datoteci za vlastite domene, TLS i ulazne točke.

Obje razine opisane su na stranici [Oznake za usmjeravanje](/hr/docs/networking-labels).

## Postavljanje web-aplikacije

Ovim se aplikacija postavlja na `app.example.com` s TLS-om. Baza podataka nema Traefik oznaka i ostaje interna.

1. Jednom konfigurirajte stroj ([Postavljanje stroja](/hr/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Usmjerite A zapis za `app.example.com` na javnu IP adresu stroja ([DNS i portovi](/hr/docs/networking-dns-ports)).
3. Dodajte oznake usluzi u `docker-compose.yml`:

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

4. Pokrenite repozitorij iz datoteke Rediaccfile čija funkcija `up()` pokreće `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Za nekoliko sekundi ruta se otkriva i traži se certifikat, a `https://app.example.com` je dostupan.

## Rješavanje problema

Rediacc agent na stroju javlja stanje proxyja, njegove rute i njihovu ispravnost. S radne stanice:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problem | Uzrok | Rješenje |
|---|---|---|
| Usluga nedostaje među rutama | Spremnik je zaustavljen ili nedostaju oznake | Provjerite spremnik na daemonu repozitorija i njegove oznake |
| Certifikat nije izdan | DNS ne pokazuje na stroj ili je Cloudflare token neispravan | Provjerite DNS razrješavanje i dopuštenja tokena |
| 502 Bad Gateway | Aplikacija ne sluša na `loadbalancer.server.port` | Uskladite port s aplikacijom |
| TCP port nedostupan | Port nije registriran | Pokrenite `rdc machine infra set <machine> --tcp-ports ...`, zatim `rdc machine infra push` |
| Relej (STUN/TURN) nedostupan | Adrese su predmemorirane pri pokretanju | Ponovno stvorite uslugu nakon promjena DNS-a ili IP adrese |

## Povezano

- [Oznake za usmjeravanje](/hr/docs/networking-labels)
- [TLS certifikati](/hr/docs/networking-tls)
- [DNS i portovi](/hr/docs/networking-dns-ports)
- [Usluge](/hr/docs/services)
- [Postavljanje stroja](/hr/docs/setup)
