---
title: "Potrdila TLS"
description: "Samodejna potrdila Let's Encrypt, pokritost z nadomestnimi potrdili, izvoz potrdil v repozitorij in sinhronizacija predpomnilnika pri odjemalcu."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: sl
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# Potrdila TLS

Potrdila se izdajajo samodejno prek Let's Encrypt. Z žetonom Cloudflare so to nadomestna potrdila (wildcard), izdana z izzivom DNS-01. Brez žetona dobi vsak naslov svoje potrdilo. Poverilnice nastavite enkrat za konfiguracijo, uporabljajo pa jih vsi stroji. Podaljšanje poteka na stroju približno 30 dni pred potekom, brez vašega posredovanja.

## Nastavite izdajanje

1. Ustvarite žeton API Cloudflare z dovoljenjema `Zone:Zone:Read` in `Zone:DNS:Edit` za domene, ki jih želite zaščititi.
2. Shranite ga in pošljite konfiguracijo:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Brez žetona HTTPS deluje za vsak naslov, ki kaže na stroj, če lahko Let's Encrypt tam doseže vrata 443. Nadomestnih potrdil ni mogoče izdati, zato vsak nov naslov zahteva svoje potrdilo, fork pa po eno za vsako spletno storitev. Let's Encrypt dovoljuje [50 na domeno in teden](/sl/docs/limits-networking#https-routes-and-certificates).

## Kaj dobi posamezna pot

Z žetonom:

- **Samodejne poti** uporabljajo nadomestno potrdilo za vsak repozitorij, `*.marketing.server-1.example.com`, zahtevano ob prvem `rdc repo up`.
- **Forki** uporabijo nadomestno potrdilo izvirnika in nikoli ne sprožijo nove zahteve.
- **Poti z lastno domeno** (`rediacc.domain`) uporabljajo nadomestno potrdilo osnovne domene, `*.example.com`. Njihov drugi naslov, pod strojem, uporablja `*.server-1.example.com`.
- **Poti s `tls.certresolver=letsencrypt`** dobijo dodana nadomestna imena, izpeljana iz imena gostitelja poti. Ime gostitelja zunaj osnovne domene dobi potrdilo samo za to ime.

## Uporaba potrdila znotraj vsebnika

Storitev, ki sama bere datoteke potrdil, na primer poštni strežnik, to vklopi z oznako `rediacc.cert_export=true` na svojem vsebniku s potjo. Stroj nato potrdila za gostitelje, navedene v pravilih Traefik tega repozitorija, zapiše v priklop repozitorija:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Izvozijo se samo potrdila za gostitelje tega repozitorija, zato noben repozitorij ne more prejeti potrdila drugega. Datoteke se osvežijo vsakih nekaj minut in ob vsaki spremembi poti. Mapo v datoteki compose priklopite samo za branje. Datoteka compose v podmapi, kot je `mail/`, jo doseže prek nadrejene mape:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Če `data/tls/<domain>/` ostane prazna, preverite tri stvari:

1. Vsebnik s potjo ima `rediacc.cert_export=true`.
2. Domena je v enem od njegovih pravil Traefik `Host` ali `HostSNI` in ima izdano potrdilo.
3. Izvoz je nameščen. `rdc machine infra push <machine>` ga namesti skupaj s posredniškim strežnikom; če ste v dvomih, ukaz zaženite znova.

## Predpomnilnik potrdil pri odjemalcu

CLI v konfiguraciji hrani stisnjeno kopijo izdanih potrdil, razvrščeno po osnovni domeni. Tako si več strojev deli potrdila, predpomnilnik pa služi tudi kot popis, dostopen brez povezave.

| Dejanje | Ukaz |
|---|---|
| Prevzem s stroja | `rdc machine infra tls pull <machine>` |
| Pošiljanje na stroj | `rdc machine infra tls push <machine>` |
| Prevzem med preverjanjem stanja | `rdc machine status <machine> --sync-certs` |
| Prikaz predpomnilnika | `rdc machine infra tls status` |
| Odstranitev zastarelih vnosov | `rdc config prune --certs-only` |

`rdc repo up` potrdila prevzame samodejno, kadar je predpomnjena kopija za osnovno domeno starejša od 6 ur. `rdc machine infra push` pošlje predpomnilnik na stroj, pri tem pa obvelja potrdilo z daljšo veljavnostjo. Vsak prevzem odstrani zastarele vnose samodejnih poti in potrdila, ki so potekla pred več kot 7 dnevi.

## Povezane strani

- [Omrežje](/sl/docs/networking)
- [Oznake za usmerjanje](/sl/docs/networking-labels)
- [DNS in vrata](/sl/docs/networking-dns-ports)
- [Nastavitev stroja](/sl/docs/setup#infrastructure-configuration)
