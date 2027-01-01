---
title: "TLS certifikati"
description: "Automatski Let's Encrypt certifikati, zamjenski (wildcard) certifikati, izvoz certifikata u repozitorij i sinkronizacija predmemorije na klijentu."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: hr
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS certifikati

Certifikati se izdaju automatski putem servisa Let's Encrypt. Uz Cloudflare token to su zamjenski (wildcard) certifikati, izdani uz provjeru DNS-01. Bez tokena svaka adresa dobiva vlastiti certifikat. Vjerodajnice se postavljaju jednom po konfiguraciji i dijele ih svi strojevi. Obnova se događa na stroju oko 30 dana prije isteka, bez ikakve radnje.

## Konfiguriranje izdavanja

1. Stvorite Cloudflare API token s dopuštenjima `Zone:Zone:Read` i `Zone:DNS:Edit` za domene koje želite zaštititi.
2. Spremite ga i pošaljite konfiguraciju:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Bez tokena HTTPS radi za svaku adresu koja pokazuje na stroj, sve dok Let's Encrypt ondje može pristupiti portu 443. Zamjenski (wildcard) certifikati ne mogu se izdati, pa svaka nova adresa traži vlastiti certifikat, a fork traži po jedan za svaku web uslugu. Let's Encrypt dopušta [50 po domeni tjedno](/hr/docs/limits-networking#https-routes-and-certificates).

## Što dobiva svaka ruta

Uz token:

- **Automatske rute** koriste zamjenski certifikat po repozitoriju, `*.marketing.server-1.example.com`, koji se traži pri prvom `rdc repo up`.
- **Forkovi** ponovno koriste zamjenski certifikat izvornika i nikada ne pokreću novi zahtjev.
- **Rute s vlastitom domenom** (`rediacc.domain`) koriste zamjenski certifikat osnovne domene, `*.example.com`. Njihova druga adresa, ona pod strojem, koristi `*.server-1.example.com`.
- **Rute s `tls.certresolver=letsencrypt`** dobivaju dodane zamjenske nazive iz naziva hosta rute. Naziv hosta izvan osnovne domene dobiva certifikat samo za taj naziv.

## Upotreba certifikata unutar spremnika

Usluga koja sama čita datoteke certifikata, kao što je poslužitelj e-pošte, uključuje to oznakom `rediacc.cert_export=true` na svojem spremniku s rutom. Stroj tada zapisuje certifikate za hostove navedene u Traefik pravilima tog repozitorija u točku montiranja repozitorija:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Izvoze se samo vlastiti hostovi repozitorija, pa nijedan repozitorij ne može dobiti tuđi certifikat. Datoteke se osvježavaju svakih nekoliko minuta i kad god se rute promijene. Iz compose datoteke montirajte direktorij samo za čitanje. Compose datoteka u poddirektoriju kao što je `mail/` dolazi do njega preko nadređenog direktorija:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Ako `data/tls/<domain>/` ostane prazan, provjerite tri stvari:

1. Spremnik s rutom ima oznaku `rediacc.cert_export=true`.
2. Domena se pojavljuje u jednom od njegovih Traefik pravila `Host` ili `HostSNI` i ima izdan certifikat.
3. Izvoz je instaliran. `rdc machine infra push <machine>` instalira ga zajedno s proxyjem; u slučaju sumnje pokrenite naredbu ponovno.

## Predmemorija certifikata na klijentu

CLI u konfiguraciji čuva komprimiranu kopiju izdanih certifikata, razvrstanu po osnovnoj domeni. Tako više strojeva može dijeliti certifikate, a ona služi i kao izvanmrežni popis.

| Radnja | Naredba |
|---|---|
| Povlačenje sa stroja | `rdc machine infra tls pull <machine>` |
| Slanje na stroj | `rdc machine infra tls push <machine>` |
| Povlačenje pri provjeri statusa | `rdc machine status <machine> --sync-certs` |
| Prikaz predmemorije | `rdc machine infra tls status` |
| Uklanjanje zastarjelih unosa | `rdc config prune --certs-only` |

`rdc repo up` automatski povlači certifikate kada je predmemorirana kopija za osnovnu domenu starija od 6 sati. `rdc machine infra push` šalje predmemoriju na stroj i pobjeđuje certifikat s kasnijim istekom. Svako povlačenje čisti zastarjele unose automatskih ruta i certifikate istekle prije više od 7 dana.

## Povezano

- [Umrežavanje](/hr/docs/networking)
- [Oznake za usmjeravanje](/hr/docs/networking-labels)
- [DNS i portovi](/hr/docs/networking-dns-ports)
- [Postavljanje stroja](/hr/docs/setup#infrastructure-configuration)
