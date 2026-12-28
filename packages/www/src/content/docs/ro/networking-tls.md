---
title: "Certificate TLS"
description: "Certificate Let's Encrypt automate, acoperire wildcard, exportul certificatelor într-un depozit și sincronizarea memoriei cache a clientului."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: ro
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# Certificate TLS

Certificatele se emit automat prin Let's Encrypt. Cu un token Cloudflare sunt certificate wildcard, emise cu verificarea DNS-01. Fără token, fiecare adresă primește un certificat propriu. Datele de autentificare se setează o singură dată pentru fiecare configurație și sunt comune tuturor sistemelor. Reînnoirea se face pe sistem, cu aproximativ 30 de zile înainte de expirare, fără nicio acțiune din partea dumneavoastră.

## Configurarea emiterii

1. Creați un token API Cloudflare cu `Zone:Zone:Read` și `Zone:DNS:Edit` pentru domeniile pe care vreți să le securizați.
2. Salvați-l și trimiteți configurația:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Fără token, HTTPS funcționează pentru fiecare adresă care indică spre sistem, cât timp Let's Encrypt poate ajunge acolo la portul 443. Certificatele wildcard nu pot fi emise, așa că fiecare adresă nouă cere un certificat propriu, iar un fork cere câte unul pentru fiecare serviciu web. Let's Encrypt permite [50 pe domeniu și săptămână](/ro/docs/limits-networking#https-routes-and-certificates).

## Ce primește fiecare rută

Cu tokenul:

- **Rutele automate** folosesc un wildcard pentru fiecare depozit, `*.marketing.server-1.example.com`, cerut la primul `rdc repo up`.
- **Forkurile** refolosesc wildcard-ul depozitului părinte și nu declanșează niciodată o cerere nouă.
- **Rutele cu domeniu personalizat** (`rediacc.domain`) folosesc wildcardul domeniului de bază, `*.example.com`. A doua lor adresă, sub sistem, folosește `*.server-1.example.com`.
- **Rutele cu `tls.certresolver=letsencrypt`** primesc nume wildcard adăugate pe baza numelui de gazdă al rutei. Un nume de gazdă din afara domeniului de bază primește un certificat doar pentru acel nume.

## Folosirea unui certificat într-un container

Un serviciu care citește singur fișierele de certificat, de exemplu un server de e-mail, activează exportul cu eticheta `rediacc.cert_export=true` pe containerul său rutat. Sistemul scrie apoi în montarea depozitului certificatele pentru gazdele numite în regulile Traefik ale depozitului:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Se exportă doar gazdele proprii ale depozitului, așa că niciun depozit nu poate primi certificatul altuia. Fișierele se reîmprospătează la câteva minute și ori de câte ori se schimbă rutele. Montați directorul doar pentru citire din fișierul compose. Un fișier compose aflat într-un subdirector, de exemplu `mail/`, ajunge la el prin directorul părinte:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Dacă `data/tls/<domain>/` rămâne gol, verificați trei lucruri:

1. Containerul rutat are eticheta `rediacc.cert_export=true`.
2. Domeniul apare într-una dintre regulile Traefik `Host` sau `HostSNI` ale lui și are un certificat emis.
3. Exportul este instalat. `rdc machine infra push <machine>` îl instalează împreună cu proxy-ul; rulați comanda din nou dacă aveți îndoieli.

## Memoria cache de certificate de pe client

CLI-ul păstrează în configurație o copie comprimată a certificatelor emise, indexată după domeniul de bază. Astfel, mai multe sisteme pot folosi aceleași certificate, iar copia servește și ca inventar offline.

| Acțiune | Comandă |
|---|---|
| Preluare de pe un sistem | `rdc machine infra tls pull <machine>` |
| Trimitere pe un sistem | `rdc machine infra tls push <machine>` |
| Preluare la verificarea stării | `rdc machine status <machine> --sync-certs` |
| Afișarea memoriei cache | `rdc machine infra tls status` |
| Eliminarea intrărilor vechi | `rdc config prune --certs-only` |

`rdc repo up` preia automat când copia din cache pentru domeniul de bază este mai veche de 6 ore. `rdc machine infra push` trimite memoria cache pe sistem, iar certificatul cu expirarea mai îndepărtată are prioritate. Fiecare preluare elimină intrările vechi ale rutelor automate și certificatele expirate de mai mult de 7 zile.

## Pagini conexe

- [Rețea](/ro/docs/networking)
- [Etichete de rutare](/ro/docs/networking-labels)
- [DNS și porturi](/ro/docs/networking-dns-ports)
- [Configurarea sistemului](/ro/docs/setup#infrastructure-configuration)
