---
title: "Certifikáty TLS"
description: "Automatické certifikáty Let's Encrypt, pokrytí zástupnými certifikáty, export certifikátů do repozitáře a synchronizace mezipaměti na klientovi."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: cs
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# Certifikáty TLS

Certifikáty se vydávají automaticky přes Let's Encrypt. S tokenem Cloudflare jde o zástupné certifikáty, vydávané s ověřením DNS-01. Bez tokenu dostane každá adresa vlastní certifikát. Přihlašovací údaje se nastavují jednou pro konfiguraci a sdílejí je všechny stroje. Obnovení probíhá na stroji přibližně 30 dní před vypršením a není potřeba nic dělat.

## Nastavte vydávání

1. Vytvořte Cloudflare API token s oprávněními `Zone:Zone:Read` a `Zone:DNS:Edit` pro domény, které chcete zabezpečit.
2. Uložte ho a odešlete konfiguraci:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Bez tokenu funguje HTTPS pro každou adresu, která směřuje na stroj, pokud se tam Let's Encrypt dostane na port 443. Zástupné certifikáty vydat nelze, takže každá nová adresa si vyžádá vlastní certifikát a fork si vyžádá jeden pro každou webovou službu. Let's Encrypt povoluje [50 na doménu za týden](/cs/docs/limits-networking#https-routes-and-certificates).

## Co dostane která trasa

S tokenem:

- **Automatické trasy** používají zástupný certifikát pro každý repozitář, `*.marketing.server-1.example.com`, o který se požádá při prvním `rdc repo up`.
- **Forky** znovu používají zástupný certifikát původního repozitáře a nikdy nevyvolají novou žádost.
- **Trasy s vlastní doménou** (`rediacc.domain`) používají zástupný certifikát základní domény, `*.example.com`. Jejich druhá adresa pod strojem používá `*.server-1.example.com`.
- **Trasám s `tls.certresolver=letsencrypt`** se přidají zástupná jména odvozená z názvu hostitele dané trasy. Název hostitele mimo základní doménu dostane certifikát jen pro toto jméno.

## Použití certifikátu uvnitř kontejneru

Služba, která si soubory certifikátu čte sama, například poštovní server, si o to řekne štítkem `rediacc.cert_export=true` na svém směrovaném kontejneru. Stroj pak zapíše do připojeného repozitáře certifikáty pro hostitele uvedené v pravidlech Traefik daného repozitáře:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Exportují se jen vlastní hostitelé repozitáře, takže žádný repozitář nemůže dostat certifikát jiného. Soubory se obnovují každých pár minut a při každé změně tras. Adresář připojte v souboru compose jen pro čtení. Soubor compose v podadresáři, například `mail/`, se k němu dostane přes nadřazený adresář:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Pokud `data/tls/<domain>/` zůstává prázdný, zkontrolujte tři věci:

1. Směrovaný kontejner má štítek `rediacc.cert_export=true`.
2. Doména se vyskytuje v některém z jeho pravidel Traefik `Host` nebo `HostSNI` a má vydaný certifikát.
3. Export je nainstalovaný. `rdc machine infra push <machine>` ho instaluje společně s proxy; v případě pochybností příkaz spusťte znovu.

## Mezipaměť certifikátů na klientovi

CLI uchovává v konfiguraci komprimovanou kopii vydaných certifikátů, podle základní domény. Díky ní může certifikáty sdílet více strojů a slouží jako offline inventář.

| Akce | Příkaz |
|---|---|
| Stáhnout ze stroje | `rdc machine infra tls pull <machine>` |
| Odeslat na stroj | `rdc machine infra tls push <machine>` |
| Stáhnout při kontrole stavu | `rdc machine status <machine> --sync-certs` |
| Zobrazit mezipaměť | `rdc machine infra tls status` |
| Odstranit zastaralé položky | `rdc config prune --certs-only` |

`rdc repo up` stahuje certifikáty automaticky, když je uložená kopie pro základní doménu starší než 6 hodin. `rdc machine infra push` pošle mezipaměť na stroj a přednost má certifikát s delší platností. Každé stažení pročistí zastaralé položky automatických tras a certifikáty prošlé déle než 7 dní.

## Související

- [Síť](/cs/docs/networking)
- [Směrovací štítky](/cs/docs/networking-labels)
- [DNS a porty](/cs/docs/networking-dns-ports)
- [Nastavení stroje](/cs/docs/setup#infrastructure-configuration)
