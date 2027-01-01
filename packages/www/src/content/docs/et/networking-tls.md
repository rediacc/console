---
title: "TLS-sertifikaadid"
description: "Automaatsed Let's Encrypti sertifikaadid, metamärgi katvus, sertifikaatide eksportimine hoidlasse ja kliendi vahemälu sünkroonimine."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: et
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS-sertifikaadid

Sertifikaadid antakse automaatselt välja Let's Encrypti kaudu. Cloudflare'i tokeniga on need metamärgisertifikaadid, mis antakse välja DNS-01 väljakutsega. Ilma tokenita saab iga aadress oma sertifikaadi. Mandaadid seatakse üks kord konfiguratsiooni kohta ja neid jagavad kõik masinad. Uuendamine toimub masinas umbes 30 päeva enne aegumist ilma tegevuseta.

## Väljastamise seadistamine

1. Loo Cloudflare'i API token õigustega `Zone:Zone:Read` ja `Zone:DNS:Edit` kaitstavatel domeenidel.
2. Salvesta see ja tee konfiguratsiooni push:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Ilma tokenita töötab HTTPS iga aadressi puhul, mis viitab masinale, kui Let's Encrypt pääseb seal pordile 443. Metamärgisertifikaate välja anda ei saa, seega küsib iga uus aadress oma sertifikaati ja hargnemine küsib ühe iga veebiteenuse kohta. Let's Encrypt lubab [50 sertifikaati domeeni kohta nädalas](/et/docs/limits-networking#https-routes-and-certificates).

## Mida iga marsruut saab

Tokeniga:

- **Automaatsed marsruudid** kasutavad hoidlapõhist metamärki `*.marketing.server-1.example.com`, mida küsitakse esimesel `rdc repo up`.
- **Hargnemised** taaskasutavad lähtehoidla metamärki ega käivita uut päringut.
- **Kohandatud domeeni marsruudid** (`rediacc.domain`) kasutavad baasdomeeni metamärki `*.example.com`. Nende teine aadress masina all kasutab metamärki `*.server-1.example.com`.
- **Marsruudid sildiga `tls.certresolver=letsencrypt`** saavad metamärgi nimed marsruudi hostinimest lisatuna. Baasdomeenist väljaspool olev hostinimi saab sertifikaadi ainult sellele nimele.

## Sertifikaadi kasutamine konteineri sees

Teenus, mis loeb sertifikaadifaile ise, näiteks postiserver, valib selle sildiga `rediacc.cert_export=true` oma marsruudistatud konteineril. Masin kirjutab siis selle hoidla Traefiki reeglites nimetatud hostide sertifikaadid hoidla haakepunkti:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Eksporditakse ainult hoidla enda hostid, seega ei saa ükski hoidla teise sertifikaati. Failid uuenevad iga mõne minuti järel ja iga kord, kui marsruudid muutuvad. Haagi kataloog compose-failist kirjutuskaitstuna. Alamkataloogis, näiteks `mail/`, olev compose-fail jõuab selleni ülemkataloogi kaudu:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Kui `data/tls/<domain>/` jääb tühjaks, kontrolli kolme asja:

1. Marsruudistatud konteineril on silt `rediacc.cert_export=true`.
2. Domeen esineb ühes selle Traefiki reeglis `Host` või `HostSNI` ja sellel on väljastatud sertifikaat.
3. Eksport on paigaldatud. `rdc machine infra push <machine>` paigaldab selle koos proksiga; kahtluse korral käivita see uuesti.

## Kliendipoolne sertifikaadivahemälu

CLI hoiab konfiguratsioonis väljastatud sertifikaatide tihendatud koopiat, võtmeks baasdomeen. See laseb mitmel masinal sertifikaate jagada ja toimib võrguühenduseta inventarina.

| Toiming | Käsk |
|---|---|
| Tõmba masinast | `rdc machine infra tls pull <machine>` |
| Saada masinasse | `rdc machine infra tls push <machine>` |
| Tõmba oleku kontrollimisel | `rdc machine status <machine> --sync-certs` |
| Näita vahemälu | `rdc machine infra tls status` |
| Eemalda aegunud kirjed | `rdc config prune --certs-only` |

`rdc repo up` tõmbab automaatselt, kui baasdomeeni vahemällu salvestatud koopia on vanem kui 6 tundi. `rdc machine infra push` saadab vahemälu masinasse ja võidab pikema aegumisega sertifikaat. Iga tõmme kärbib aegunud automaatmarsruutide kirjed ja sertifikaadid, mis on aegunud üle 7 päeva.

## Seotud

- [Võrgundus](/et/docs/networking)
- [Marsruutimissildid](/et/docs/networking-labels)
- [DNS ja pordid](/et/docs/networking-dns-ports)
- [Masina ülesseadmine](/et/docs/setup#infrastructure-configuration)
