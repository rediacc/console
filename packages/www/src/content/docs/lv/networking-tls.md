---
title: "TLS sertifikāti"
description: "Automātiski Let's Encrypt sertifikāti, aizstājējzīmju sertifikāti, sertifikātu eksportēšana repozitorijā un klienta kešatmiņas sinhronizēšana."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: lv
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS sertifikāti

Sertifikātus automātiski izsniedz Let's Encrypt. Ar Cloudflare pilnvaru tie ir aizstājējzīmju sertifikāti, ko izsniedz ar DNS-01 pārbaudi. Bez tās katra adrese saņem savu sertifikātu. Piekļuves datus iestata vienreiz katrai konfigurācijai, un tie ir kopīgi visām ierīcēm. Pagarināšana notiek ierīcē aptuveni 30 dienas pirms derīguma beigām, un nekas nav jādara.

## Izsniegšanas konfigurēšana

1. Izveidojiet Cloudflare API pilnvaru ar `Zone:Zone:Read` un `Zone:DNS:Edit` atļaujām aizsargājamajiem domēniem.
2. Saglabājiet to un nosūtiet konfigurāciju:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Bez pilnvaras HTTPS darbojas katrai adresei, kas norāda uz ierīci, ja vien Let's Encrypt tajā var sasniegt 443. portu. Aizstājējzīmju sertifikātus nevar izsniegt, tāpēc katra jauna adrese pieprasa savu sertifikātu, un atzarojums pieprasa pa vienam katram tīmekļa pakalpojumam. Let's Encrypt atļauj [50 sertifikātus vienam domēnam nedēļā](/lv/docs/limits-networking#https-routes-and-certificates).

## Ko saņem katrs maršruts

Ar pilnvaru:

- **Automātiskie maršruti** izmanto vienu aizstājējzīmes sertifikātu katram repozitorijam, `*.marketing.server-1.example.com`, ko pieprasa pirmajā `rdc repo up` reizē.
- **Atzarojumi** izmanto sākotnējā repozitorija aizstājējzīmes sertifikātu un nekad neizraisa jaunu pieprasījumu.
- **Pielāgota domēna maršruti** (`rediacc.domain`) izmanto bāzes domēna aizstājējzīmes sertifikātu, `*.example.com`. To otrā adrese zem ierīces izmanto `*.server-1.example.com`.
- **Maršrutiem ar `tls.certresolver=letsencrypt`** aizstājējzīmju nosaukumus pievieno pēc maršruta resursdatora nosaukuma. Resursdatora nosaukums ārpus bāzes domēna saņem sertifikātu tikai šim nosaukumam.

## Sertifikāta lietošana konteinerā

Pakalpojums, kas pats lasa sertifikātu failus, piemēram, pasta serveris, eksportu ieslēdz ar etiķeti `rediacc.cert_export=true` savā maršrutētajā konteinerā. Tad ierīce ieraksta repozitorija piemontējumā sertifikātus tiem resursdatoriem, kas nosaukti šī repozitorija Traefik kārtulās:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Tiek eksportēti tikai paša repozitorija resursdatoru sertifikāti, tāpēc neviens repozitorijs nevar saņemt cita repozitorija sertifikātu. Faili tiek atsvaidzināti ik pēc dažām minūtēm un tad, kad mainās maršruti. Piemontējiet mapi tikai lasīšanai no compose faila. Compose fails apakšmapē, piemēram, `mail/`, to sasniedz caur vecāka mapi:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Ja `data/tls/<domain>/` paliek tukša, pārbaudiet trīs lietas:

1. Maršrutētajam konteineram ir `rediacc.cert_export=true`.
2. Domēns ir vienā no tā Traefik `Host` vai `HostSNI` kārtulām, un tam ir izsniegts sertifikāts.
3. Eksports ir instalēts. `rdc machine infra push <machine>` to instalē kopā ar starpniekserveri; ja rodas šaubas, izpildiet komandu vēlreiz.

## Sertifikātu kešatmiņa klienta pusē

CLI glabā saspiestu izsniegto sertifikātu kopiju konfigurācijā, sakārtotu pēc bāzes domēna. Tā ļauj vairākām ierīcēm koplietot sertifikātus un noder kā uzskaite bezsaistē.

| Darbība | Komanda |
|---|---|
| Ielādēt no ierīces | `rdc machine infra tls pull <machine>` |
| Nosūtīt uz ierīci | `rdc machine infra tls push <machine>` |
| Ielādēt, pārbaudot stāvokli | `rdc machine status <machine> --sync-certs` |
| Parādīt kešatmiņu | `rdc machine infra tls status` |
| Noņemt novecojušus ierakstus | `rdc config prune --certs-only` |

`rdc repo up` automātiski ielādē, ja bāzes domēna kešotā kopija ir vecāka par 6 stundām. `rdc machine infra push` nosūta kešatmiņu uz ierīci, un paliek sertifikāts, kura derīgums beidzas vēlāk. Katra ielāde iztīra novecojušus automātisko maršrutu ierakstus un sertifikātus, kuru derīgums beidzies vairāk nekā pirms 7 dienām.

## Saistītās lapas

- [Tīkls](/lv/docs/networking)
- [Maršrutēšanas etiķetes](/lv/docs/networking-labels)
- [DNS un porti](/lv/docs/networking-dns-ports)
- [Ierīces iestatīšana](/lv/docs/setup#infrastructure-configuration)
