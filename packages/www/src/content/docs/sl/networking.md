---
title: "Omrežje"
description: "Kako storitve v izoliranih repozitorijih postanejo dosegljive: izolacija omrežja v jedru, povratni posredniški strežnik, samodejne poti in primer uvedbe."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: sl
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Omrežje

Vsak repozitorij teče v lastnem izoliranem demonu Docker z lastnim zasebnim naslovnim območjem. Povratni posredniški strežnik na stroju iz oznak odkrije delujoče vsebnike in nanje usmerja internetni promet, vključno s TLS in posredovanjem TCP/UDP. Ta stran opisuje model in primer celotne uvedbe. Podrobnosti so na podrejenih straneh.

Kako storitve dobijo svoje naslove in kako deluje sistem rež `.rediacc.json`, je opisano na strani [Omrežje storitev](/sl/docs/services-networking).

## Izolacija omrežja

Izolacija je samodejna in zahteva jedro Linux 6.1 ali novejše.

- Storitve se kot običajno vežejo na `0.0.0.0` ali `127.0.0.1`. Vsaka kljub temu dobi svoj dodeljeni naslov.
- Repozitorij ne more doseči storitev drugega repozitorija. Enako velja za forke: povezava, ki jo fork vzpostavi na naslove izvirnika, doseže storitve samega forka, zato se fork nikoli ne dotakne izvirnika (glejte [Omejitve in kvote](/sl/docs/limits)).

## Kako deluje usmerjanje

Povratni posredniški strežnik Traefik na vsakem stroju v nekaj sekundah zazna delujoče vsebnike iz vseh repozitorijev, prebere njihove oznake in uporabi rezultat: usmerjanje HTTP/HTTPS, zaključevanje TLS in posredovanje TCP/UDP.

Vsebnik z oznako `rediacc.service_port`, zagnan z `renet compose`, dobi pot brez ročne nastavitve posredniškega strežnika. Posodobitev agenta Rediacc na stroju ne prekine prometa: posredniški strežnik še naprej uporablja zadnjo znano konfiguracijo, vsebniki aplikacij pa ostanejo nedotaknjeni.

Usmerjanje določata dve ravni oznak:

- **Oznake `rediacc.*`** se vstavijo samodejno. Storitev, ki nastavi tudi `rediacc.service_port`, dobi samodejno pot, `{service}.{repo}.{machine}.{baseDomain}`. Fork dobi `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Z žetonom Cloudflare uporablja nadomestno potrdilo izvirnika. Brez žetona dobi vsak naslov [svoje potrdilo](/sl/docs/networking-tls).
- **Oznake `traefik.*`** se zapišejo v datoteko compose za lastne domene, TLS in vstopne točke.

Obe ravni sta opisani na strani [Oznake za usmerjanje](/sl/docs/networking-labels).

## Uvedite spletno aplikacijo

Ta primer uvede aplikacijo na `app.example.com` s TLS. Podatkovna zbirka nima oznak Traefik in ostane notranja.

1. Stroj enkrat nastavite ([Nastavitev stroja](/sl/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Zapis A za `app.example.com` usmerite na javni IP stroja ([DNS in vrata](/sl/docs/networking-dns-ports)).
3. Storitvi v `docker-compose.yml` dodajte oznake:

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

4. Repozitorij zaženite z datoteko Rediaccfile, katere `up()` zažene `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

V nekaj sekundah je pot zaznana in potrdilo zahtevano, `https://app.example.com` pa deluje.

## Odpravljanje težav

Agent Rediacc na stroju poroča o stanju posredniškega strežnika, njegovih poteh in o tem, ali te delujejo pravilno. Z delovne postaje:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Težava | Vzrok | Rešitev |
|---|---|---|
| Storitve ni med potmi | Vsebnik je ustavljen ali manjkajo oznake | Preverite vsebnik na demonu repozitorija in njegove oznake |
| Potrdilo ni izdano | DNS ne kaže na stroj ali žeton Cloudflare ni veljaven | Preverite razreševanje DNS in dovoljenja žetona |
| 502 Bad Gateway | Aplikacija ne posluša na `loadbalancer.server.port` | Uskladite vrata z aplikacijo |
| Vrata TCP niso dosegljiva | Vrata niso registrirana | Zaženite `rdc machine infra set <machine> --tcp-ports ...`, nato `rdc machine infra push` |
| Posredovalni strežnik (STUN/TURN) ni dosegljiv | Naslovi so bili predpomnjeni ob zagonu | Po spremembi DNS ali IP storitev ustvarite znova |

## Povezane strani

- [Oznake za usmerjanje](/sl/docs/networking-labels)
- [Potrdila TLS](/sl/docs/networking-tls)
- [DNS in vrata](/sl/docs/networking-dns-ports)
- [Storitve](/sl/docs/services)
- [Nastavitev stroja](/sl/docs/setup)
