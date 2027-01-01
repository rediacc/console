---
title: "Viešojo srauto sąranka"
description: "Nustatykite įrenginio bazinį domeną, viešuosius adresus ir TLS kontaktą, tada įrašykite tarpinio serverio konfigūraciją."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: lt
sourceHash: "3458c86c13ab5afb"
---

# Viešojo srauto sąranka

Įrenginiui, teikiančiam saugyklas internete, reikia bazinio domeno, viešųjų adresų ir TLS kontakto. Šie infrastruktūros nustatymai saugomi konfigūracijoje, o vienas įrašymas (push) įdiegia atvirkštinį tarpinį serverį, nukreipiantį srautą į saugyklų paslaugas.

## Sukonfigūruokite įrenginį

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Parinktis | Aprėptis | Aprašymas |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Įrenginys | Viešasis IPv4 adresas |
| `--public-ipv6 <ip>` | Įrenginys | Viešasis IPv6 adresas |
| `--base-domain <domain>` | Įrenginys | Bazinis programų domenas |
| `--cert-email <email>` | Konfigūracija | Adresas, kurį Let's Encrypt gauna sertifikatams. Pranešimai apie galiojimo pabaigą nesiunčiami |
| `--cf-dns-token <token>` | Konfigūracija | Cloudflare DNS API žetonas sertifikato patikrai |
| `--tcp-ports <ports>` | Įrenginys | Papildomi persiunčiami TCP prievadai, atskirti kableliais (`25,143,993`) |
| `--udp-ports <ports>` | Įrenginys | Papildomi persiunčiami UDP prievadai (`53`) |

Įrenginio aprėpties parinktys taikomos vienam įrenginiui. Konfigūracijos aprėpties parinktys (`--cert-email`, `--cf-dns-token`) nustatomos vieną kartą ir bendros visiems konfigūracijos įrenginiams. Tarpinio serverio įėjimo taškai yra tik toms adresų šeimoms, kurios sukonfigūruotos.

Peržiūrėkite rezultatą:

```bash
rdc machine infra show server-1
```

## Įrašykite konfigūraciją

```bash
rdc machine infra push server-1
```

Įrašymas įdiegia atitinkamą Rediacc agentą, sukonfigūruoja atvirkštinį tarpinį serverį ir jo paslaugas, o nustačius DNS žetoną, sukuria įrenginio Cloudflare DNS įrašus (`server-1.example.com` ir `*.server-1.example.com`). Trūkstami įrašai sukuriami, pasikeitę adresai atnaujinami, o teisingi įrašai paliekami. Be žetono DNS praleidžiamas ir parodomas įspėjimas.

Atskirų saugyklų pakaitos (wildcard) įrašus sukuria `rdc repo up`.

## Patikrinkite rezultatą

1. Įvykdykite `rdc machine infra show server-1`, kad patvirtintumėte įrašytus nustatymus.
2. Įdiekite saugyklą, kurios paslauga turi žymą `rediacc.service_port`.
3. Atverkite URL, kurį diegimo pabaigoje išveda `rdc repo up`.

Nauji maršrutai pradeda veikti praėjus kelioms sekundėms po diegimo.

## Sertifikatų bendrinimas tarp įrenginių

Sertifikatai laikomi konfigūracijos podėlyje. `rdc machine infra tls push <machine>` nukopijuoja podėlį į įrenginį, `tls pull` atsisiunčia iš jo, o `tls status` išvardija, kas laikoma podėlyje. Sertifikatų eigą žr. [Tinklas](/lt/docs/networking).

## Susiję puslapiai

- [Tinklas](/lt/docs/networking): žymos, maršrutizavimas ir DNS įrašai
- [Įrenginio sąranka](/lt/docs/setup): pagrindinė sąranka
- [Serverių kūrimas debesijoje](/lt/docs/setup-cloud-provisioning), kuris gali sukonfigūruoti infrastruktūrą automatiškai
