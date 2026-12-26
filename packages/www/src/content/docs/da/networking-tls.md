---
title: "TLS-certifikater"
description: "Automatiske Let's Encrypt-certifikater, wildcard-dækning, eksport af certifikater til et repository og synkronisering af klientens cache."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: da
sourceHash: "e4f19b9d0ef98f0e"
---

# TLS-certifikater

Certifikater udstedes automatisk gennem Let's Encrypt med Cloudflares DNS-01-challenge. Adgangsoplysningerne sættes én gang pr. konfiguration og deles af alle maskiner. Fornyelsen sker på maskinen cirka 30 dage før udløb, uden at du skal gøre noget.

## Konfigurer udstedelse

1. Opret et Cloudflare API-token med `Zone:DNS:Edit` på de domæner, der skal sikres.
2. Gem det, og send konfigurationen til maskinen:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email admin@example.com --cf-dns-token -
   rdc machine infra push server-1
   ```

Uden tokenet kan der ikke udstedes wildcard-certifikater. HTTP virker fortsat, men HTTPS gør ikke.

## Hvad hver rute får

- **Automatiske ruter** bruger et wildcard pr. repository, `*.marketing.server-1.example.com`, som der anmodes om ved den første `rdc repo up`.
- **Forks** genbruger det overordnede repositorys wildcard og udløser aldrig en ny anmodning.
- **Ruter med eget domæne** (`rediacc.domain`) bruger et wildcard på maskinniveau, `*.server-1.example.com`.
- **Ruter med `tls.certresolver=letsencrypt`** får wildcard-navne tilføjet ud fra rutens værtsnavn.

## Brug et certifikat inde i en container

En tjeneste, der selv læser certifikatfiler, for eksempel en mailserver, slår eksporten til med labelen `rediacc.cert_export=true` på sin routede container. Maskinen skriver derefter certifikaterne for de værtsnavne, der er nævnt i repositoryets Traefik-regler, til repositoryets monteringsmappe:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Kun et repositorys egne værtsnavne eksporteres, så intet repository kan modtage et andets certifikat. Filerne opdateres med få minutters mellemrum, og hver gang ruterne ændres. Montér mappen skrivebeskyttet fra compose-filen. En compose-fil i en undermappe som `mail/` når den gennem den overordnede mappe:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Hvis `data/tls/<domain>/` forbliver tom, så kontrollér tre ting:

1. Den routede container har `rediacc.cert_export=true`.
2. Domænet står i en af containerens Traefik-regler med `Host` eller `HostSNI` og har et udstedt certifikat.
3. Eksporten er installeret. `rdc machine infra push <machine>` installerer den sammen med proxyen; kør kommandoen igen, hvis du er i tvivl.

## Certifikatcache på klienten

CLI'en beholder en komprimeret kopi af de udstedte certifikater i konfigurationen, ordnet efter basisdomæne. Den gør det muligt for flere maskiner at dele certifikater og fungerer som en offline oversigt.

| Handling | Kommando |
|---|---|
| Hent fra en maskine | `rdc machine infra tls pull <machine>` |
| Send til en maskine | `rdc machine infra tls push <machine>` |
| Hent under statuskontrol | `rdc machine status <machine> --sync-certs` |
| Vis cachen | `rdc machine infra tls status` |
| Fjern forældede poster | `rdc config prune --certs-only` |

`rdc repo up` henter automatisk, når den gemte kopi for basisdomænet er mere end 6 timer gammel. `rdc machine infra push` sender cachen til maskinen, og certifikatet med den seneste udløbsdato gælder. Hver hentning fjerner forældede poster for automatiske ruter og certifikater, der udløb for mere end 7 dage siden.

## Relateret

- [Netværk](/da/docs/networking)
- [Routing-labels](/da/docs/networking-labels)
- [DNS og porte](/da/docs/networking-dns-ports)
- [Opsætning af maskiner](/da/docs/setup#infrastructure-configuration)
