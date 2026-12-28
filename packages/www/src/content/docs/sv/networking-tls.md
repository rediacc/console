---
title: "TLS-certifikat"
description: "Automatiska Let's Encrypt-certifikat, wildcard-täckning, export av certifikat till ett repository och synkronisering av klientens cache."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: sv
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS-certifikat

Certifikat utfärdas automatiskt genom Let's Encrypt. Med en Cloudflare-token är de wildcard-certifikat, och de utfärdas med DNS-01-utmaningen. Utan token får varje adress ett eget certifikat. Inloggningsuppgifterna anges en gång per konfiguration och delas av alla maskiner. Förnyelsen sker på maskinen ungefär 30 dagar före utgångsdatum utan att du behöver göra något.

## Konfigurera utfärdandet

1. Skapa en API-token i Cloudflare med `Zone:Zone:Read` och `Zone:DNS:Edit` för de domäner som ska skyddas.
2. Spara den och skicka konfigurationen:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Utan tokenen fungerar HTTPS för varje adress som pekar på maskinen, så länge Let's Encrypt kan nå port 443 där. Wildcard-certifikat kan inte utfärdas, så varje ny adress begär ett eget certifikat, och en fork begär ett per webbtjänst. Let's Encrypt tillåter [50 per domän och vecka](/sv/docs/limits-networking#https-routes-and-certificates).

## Vad varje rutt får

Med tokenen:

- **Automatiska rutter** använder ett wildcard-certifikat per repository, `*.marketing.server-1.example.com`, som begärs vid första `rdc repo up`.
- **Forkar** återanvänder originalets wildcard-certifikat och begär aldrig ett nytt.
- **Rutter med egen domän** (`rediacc.domain`) använder basdomänens wildcard-certifikat, `*.example.com`. Deras andra adress under maskinen använder `*.server-1.example.com`.
- **Rutter med `tls.certresolver=letsencrypt`** får wildcard-namn tillagda utifrån ruttens värdnamn. Ett värdnamn utanför basdomänen får ett certifikat för bara det namnet.

## Använd ett certifikat inuti en container

En tjänst som själv läser certifikatfiler, till exempel en e-postserver, aktiverar exporten med etiketten `rediacc.cert_export=true` på sin routade container. Maskinen skriver då certifikaten för de värdar som anges i repositoryts Traefik-regler till repositoryts montering:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Bara ett repositorys egna värdar exporteras, så inget repository kan få ett annats certifikat. Filerna uppdateras med några minuters mellanrum och när rutterna ändras. Montera katalogen skrivskyddad från compose-filen. En compose-fil i en underkatalog som `mail/` når den via den överordnade katalogen:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Om `data/tls/<domain>/` förblir tom, kontrollera tre saker:

1. Den routade containern har `rediacc.cert_export=true`.
2. Domänen finns i en av dess Traefik-regler `Host` eller `HostSNI` och har ett utfärdat certifikat.
3. Exporten är installerad. `rdc machine infra push <machine>` installerar den tillsammans med proxyn; kör kommandot igen om du är osäker.

## Certifikatcache på klientsidan

CLI:t har en komprimerad kopia av utfärdade certifikat i konfigurationen, ordnad efter basdomän. Det låter flera maskiner dela certifikat och fungerar som en förteckning offline.

| Åtgärd | Kommando |
|---|---|
| Hämta från en maskin | `rdc machine infra tls pull <machine>` |
| Skicka till en maskin | `rdc machine infra tls push <machine>` |
| Hämta samtidigt som status kontrolleras | `rdc machine status <machine> --sync-certs` |
| Visa cachen | `rdc machine infra tls status` |
| Ta bort inaktuella poster | `rdc config prune --certs-only` |

`rdc repo up` hämtar automatiskt när den cachade kopian för basdomänen är äldre än 6 timmar. `rdc machine infra push` skickar cachen till maskinen, och det certifikat som gäller längst vinner. Varje hämtning rensar bort inaktuella poster för automatiska rutter och certifikat som gick ut för mer än 7 dagar sedan.

## Relaterat

- [Nätverk](/sv/docs/networking)
- [Etiketter för routning](/sv/docs/networking-labels)
- [DNS och portar](/sv/docs/networking-dns-ports)
- [Konfigurera en maskin](/sv/docs/setup#infrastructure-configuration)
