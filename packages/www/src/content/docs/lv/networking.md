---
title: "Tīkls"
description: "Kā pakalpojumi izolētos repozitorijos kļūst sasniedzami: kodola tīkla izolācija, reversais starpniekserveris, automātiskie maršruti un izvietošanas piemērs."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: lv
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Tīkls

Katrs repozitorijs darbojas savā izolētā Docker dēmonā ar savu privātu adrešu diapazonu. Reversais starpniekserveris ierīcē atrod strādājošos konteinerus pēc to etiķetēm un maršrutē uz tiem interneta datplūsmu, ietverot TLS un TCP/UDP pārsūtīšanu. Šajā lapā aprakstīts modelis un pilns izvietošanas piemērs. Sīkāka informācija ir apakšlapās.

Par to, kā pakalpojumi iegūst adreses, un par `.rediacc.json` vietu (slot) sistēmu skatiet [Pakalpojumu tīkls](/lv/docs/services-networking).

## Tīkla izolācija

Izolācija ir automātiska, un tai vajadzīgs Linux kodols 6.1 vai jaunāks.

- Pakalpojumi kā parasti piesaistās `0.0.0.0` vai `127.0.0.1`. Katrs tik un tā nonāk savā piešķirtajā adresē.
- Repozitorijs nevar sasniegt cita repozitorija pakalpojumus. Ar atzarojumiem ir tāpat: savienojums, ko atzarojums veido uz sākotnējā repozitorija adresēm, nonāk pie paša atzarojuma pakalpojumiem, tāpēc atzarojums nekad neskar oriģinālu (skatiet [Ierobežojumi un kvotas](/lv/docs/limits)).

## Kā darbojas maršrutēšana

Traefik reversais starpniekserveris katrā ierīcē dažās sekundēs atrod strādājošos konteinerus no visiem repozitorijiem, nolasa to etiķetes un piemēro rezultātu: HTTP/HTTPS maršrutēšanu, TLS terminēšanu un TCP/UDP pārsūtīšanu.

Konteiners ar etiķeti `rediacc.service_port`, kas palaists ar `renet compose`, kļūst maršrutējams bez manuālas starpniekservera konfigurēšanas. Rediacc aģenta atjaunināšana ierīcē nepārtrauc datplūsmu: starpniekserveris turpina darboties ar pēdējo zināmo konfigurāciju, un lietotņu konteineri netiek skarti.

Maršrutēšanu nosaka divi etiķešu līmeņi:

- **`rediacc.*` etiķetes** tiek pievienotas automātiski. Pakalpojums, kam ir arī `rediacc.service_port`, saņem automātisku maršrutu `{service}.{repo}.{machine}.{baseDomain}`. Atzarojums saņem `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Ar Cloudflare pilnvaru tas izmanto sākotnējā repozitorija aizstājējzīmes sertifikātu. Bez tās katra adrese saņem [savu sertifikātu](/lv/docs/networking-tls).
- **`traefik.*` etiķetes** raksta compose failā pielāgotiem domēniem, TLS un ieejas punktiem.

Par abiem līmeņiem skatiet [Maršrutēšanas etiķetes](/lv/docs/networking-labels).

## Tīmekļa lietotnes izvietošana

Šādi lietotne tiek izvietota adresē `app.example.com` ar TLS. Datubāzei nav Traefik etiķešu, un tā paliek iekšēja.

1. Vienreiz konfigurējiet ierīci ([Ierīces iestatīšana](/lv/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Norādiet `app.example.com` A ierakstu uz ierīces publisko IP ([DNS un porti](/lv/docs/networking-dns-ports)).
3. Pievienojiet pakalpojumam etiķetes failā `docker-compose.yml`:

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

4. Palaidiet repozitoriju no Rediaccfile, kura `up()` izpilda `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Dažās sekundēs maršruts tiek atrasts un sertifikāts pieprasīts, un `https://app.example.com` ir pieejams.

## Problēmu novēršana

Rediacc aģents ierīcē ziņo par starpniekservera stāvokli, tā maršrutiem un to darbspēju. No darbstacijas:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problēma | Cēlonis | Risinājums |
|---|---|---|
| Pakalpojuma nav maršrutos | Konteiners apturēts vai trūkst etiķešu | Pārbaudiet konteineru repozitorija dēmonā un tā etiķetes |
| Sertifikāts netiek izsniegts | DNS nenorāda uz ierīci, vai Cloudflare pilnvara nav derīga | Pārbaudiet DNS atrisināšanu un pilnvaras atļaujas |
| 502 Bad Gateway | Lietotne neklausās `loadbalancer.server.port` portā | Saskaņojiet portu ar lietotni |
| TCP ports nav sasniedzams | Ports nav reģistrēts | Izpildiet `rdc machine infra set <machine> --tcp-ports ...` un pēc tam `rdc machine infra push` |
| Relejs (STUN/TURN) nav sasniedzams | Adreses kešotas startēšanas brīdī | Pēc DNS vai IP izmaiņām izveidojiet pakalpojumu no jauna |

## Saistītās lapas

- [Maršrutēšanas etiķetes](/lv/docs/networking-labels)
- [TLS sertifikāti](/lv/docs/networking-tls)
- [DNS un porti](/lv/docs/networking-dns-ports)
- [Pakalpojumi](/lv/docs/services)
- [Ierīces iestatīšana](/lv/docs/setup)
