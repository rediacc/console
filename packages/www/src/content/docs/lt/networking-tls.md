---
title: "TLS sertifikatai"
description: "Automatiniai Let's Encrypt sertifikatai, pakaitos (wildcard) aprėptis, sertifikatų eksportavimas į saugyklą ir kliento podėlio sinchronizavimas."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: lt
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS sertifikatai

Sertifikatai automatiškai išduodami per Let's Encrypt. Su Cloudflare žetonu tai pakaitos (wildcard) sertifikatai, išduodami naudojant DNS-01 patikrą. Be jo kiekvienas adresas gauna atskirą sertifikatą. Prisijungimo duomenys nustatomi vieną kartą konfigūracijoje ir bendri visiems įrenginiams. Įrenginys atnaujina sertifikatą apie 30 dienų iki galiojimo pabaigos, ir nieko daryti nereikia.

## Išdavimo konfigūravimas

1. Sukurkite Cloudflare API žetoną su `Zone:Zone:Read` ir `Zone:DNS:Edit` teisėmis domenams, kuriuos norite apsaugoti.
2. Įrašykite jį ir nusiųskite konfigūraciją:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Be žetono HTTPS veikia kiekvienu adresu, kuris nukreiptas į įrenginį, jei Let's Encrypt gali pasiekti jo 443 prievadą. Pakaitos (wildcard) sertifikatų išduoti negalima, todėl kiekvienas naujas adresas prašo atskiro sertifikato, o atšaka prašo po vieną kiekvienai žiniatinklio paslaugai. Let's Encrypt leidžia [50 sertifikatų vienam domenui per savaitę](/lt/docs/limits-networking#https-routes-and-certificates).

## Ką gauna kiekvienas maršrutas

Su žetonu:

- **Automatiniai maršrutai** naudoja po vieną pakaitos sertifikatą kiekvienai saugyklai, `*.marketing.server-1.example.com`, kurio paprašoma pirmą kartą vykdant `rdc repo up`.
- **Atšakos** pakartotinai naudoja pirminės saugyklos pakaitos sertifikatą ir niekada nesukelia naujos užklausos.
- **Nuosavų domenų maršrutai** (`rediacc.domain`) naudoja bazinio domeno pakaitos sertifikatą, `*.example.com`. Antrasis jų adresas po įrenginiu naudoja `*.server-1.example.com`.
- **Maršrutams su `tls.certresolver=letsencrypt`** iš maršruto serverio vardo pridedami pakaitos vardai. Serverio vardas, nepriklausantis baziniam domenui, gauna sertifikatą tik tam vardui.

## Sertifikato naudojimas konteineryje

Paslauga, kuri pati skaito sertifikatų failus, pavyzdžiui, pašto serveris, tai įsijungia žyma `rediacc.cert_export=true` ant maršrutizuojamo konteinerio. Tada įrenginys į saugyklos prijungimo vietą įrašo sertifikatus serverių vardams, nurodytiems tos saugyklos Traefik taisyklėse:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Eksportuojami tik pačios saugyklos serverių vardai, todėl jokia saugykla negali gauti kitos sertifikato. Failai atnaujinami kas kelias minutes ir pasikeitus maršrutams. Iš compose failo prijunkite aplanką tik skaitymui. Poaplankyje, pavyzdžiui, `mail/`, esantis compose failas jį pasiekia per aukštesnį aplanką:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Jei `data/tls/<domain>/` lieka tuščias, patikrinkite tris dalykus:

1. Maršrutizuojamas konteineris turi `rediacc.cert_export=true`.
2. Domenas nurodytas vienoje iš jo Traefik `Host` arba `HostSNI` taisyklių ir turi išduotą sertifikatą.
3. Eksportas įdiegtas. `rdc machine infra push <machine>` įdiegia jį kartu su tarpiniu serveriu; jei abejojate, įvykdykite komandą dar kartą.

## Sertifikatų podėlis kliento pusėje

CLI konfigūracijoje laiko suglaudintą išduotų sertifikatų kopiją, suskirstytą pagal bazinį domeną. Tai leidžia keliems įrenginiams dalytis sertifikatais ir tarnauja kaip sąrašas, prieinamas be ryšio.

| Veiksmas | Komanda |
|---|---|
| Parsisiųsti iš įrenginio | `rdc machine infra tls pull <machine>` |
| Nusiųsti į įrenginį | `rdc machine infra tls push <machine>` |
| Parsisiųsti tikrinant būseną | `rdc machine status <machine> --sync-certs` |
| Parodyti podėlį | `rdc machine infra tls status` |
| Pašalinti pasenusius įrašus | `rdc config prune --certs-only` |

`rdc repo up` automatiškai parsisiunčia sertifikatus, kai podėlio kopija baziniam domenui senesnė nei 6 valandos. `rdc machine infra push` nusiunčia podėlį į įrenginį, ir paliekamas ilgiau galiojantis sertifikatas. Kiekvieno parsisiuntimo metu išvalomi pasenę automatinių maršrutų įrašai ir sertifikatai, pasibaigę daugiau nei prieš 7 dienas.

## Susiję puslapiai

- [Tinklas](/lt/docs/networking)
- [Maršrutizavimo žymos](/lt/docs/networking-labels)
- [DNS ir prievadai](/lt/docs/networking-dns-ports)
- [Įrenginio sąranka](/lt/docs/setup#infrastructure-configuration)
