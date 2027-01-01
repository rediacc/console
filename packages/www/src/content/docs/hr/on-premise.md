---
title: "Instalacija na vlastitoj infrastrukturi"
description: "Jednom naredbom instalirajte poslužitelj korisničkih računa Rediacc na stroj pod kontrolom operatera i održavajte ga ažurnim."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: hr
sourceHash: "1dd0a3795414c4d9"
---

# Instalacija na vlastitoj infrastrukturi

Rediacc može pokretati poslužitelj korisničkih računa, web-portal i distribuciju CLI-ja na infrastrukturi pod kontrolom kupca. `rdc server install` obavlja cijeli posao na stroju dostupnom putem SSH-a: provjere stroja, postavljanje Rediacc agenta, DNS, TLS, generiranje ključeva, licenciranje, pokretanje i korisnički račun vlasnika. Potreban je registrirani korisnički račun (`rdc auth login`). Poslužitelj zatim sam upravlja svojim licencama unutar ograničenja paketa.

Svaka vrijednost ima svoju zastavicu. U terminalu vas naredba pita za vrijednost koja nedostaje. Uz `--yes` ništa ne pita, a ako neka vrijednost nedostaje, odbija se. Svaki se korak bilježi, pa ponovno pokretanje preskače već obavljeno.

## Instalacija

Stroj mora već postojati: poslužitelj u podatkovnom centru ili uređaj na LAN-u. Virtualni strojevi u oblaku najprije se stvaraju naredbom `rdc machine provision`.

1. Instalirajte na konfigurirani stroj ili registrirajte novi po adresi:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` i `--name` postavljaju SSH port i naziv registriranog stroja.

2. Stvorite DNS zapise koje instalacija ispiše. Navodi A i AAAA zapise za domenu poslužitelja i domenu njegova spremišta kopija (`--store-domain`) i čeka dok se obje ne razriješe. Nijedan se zapis ne upisuje u zonu. `--no-dns-wait` ispisuje ih i nastavlja, što odgovara nazivu na LAN-u.

3. Odaberite način rada s TLS-om zastavicom `--tls`:

   | Način | Potrebno |
   |---|---|
   | `letsencrypt` | Port 443 dostupan s interneta. Let's Encrypt dobiva adresu iz `--cert-email`, ali ne šalje obavijesti o isteku. |
   | `cloudflare` | `--cf-token`, za DNS-01 izazov |
   | `byo` | `--tls-cert` i `--tls-key` za PEM certifikat koji pokriva obje domene. `--tls-ca` imenuje CA koji koristi provjera ispravnosti. |

4. Spremite paket za oporavak. U terminalu instalacija na kraju ispisuje taj paket jednom: ključeve za potpisivanje i vjerodajnice pohrane objekata. Nikada se ne zapisuje u dnevnik i nikada nije dio `--output json`. Možete ga ponovno zapisati u bilo kojem trenutku:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` zapisuje datoteku s dopuštenjima samo za vlasnika. Bez nje paket ide na standardni izlaz. `--bws-project <id>` ključeve također kopira u projekt u usluzi Bitwarden Secrets Manager. Bez toga ključevi napuštaju stroj samo u paketu za oporavak.

Zadana slika poslužitelja je `ghcr.io/rediacc/server:latest`. `--image` odabire drugu referencu, `--image-file` šalje tar datoteku nastalu naredbom `docker save`, a `--local-image` sprema `--image` iz lokalnog okruženja Docker i šalje ga. Posljednje dvije opcije izbjegavaju pristup registru sa stroja.

## Provjera statusa

```bash
rdc server status accounts.example.com
```

Status prikazuje ispravnost, razinu, certifikat i sliku. `--machine` i `--repo` imenuju cilj kada uređaj nema zapis o instalaciji za tu domenu.

## Pristupni ključevi i pohrana konfiguracija

[Pohrana konfiguracija](/hr/docs/config-storage) zahtijeva pristupne ključeve, a preglednik pristupni ključ veže uz domenu portala. Poslužitelj obje vrijednosti uzima iz svoje javne adrese, pa instalacija s `--domain` ne traži dodatnu postavku. Dvije varijable u datoteci `secrets.env` poslužitelja mogu ih nadjačati:

| Varijabla | Vrijednost |
|---|---|
| `WEBAUTHN_ORIGIN` | Adresa na kojoj korisnici otvaraju portal, na primjer `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Domena uz koju su vezani pristupni ključevi: host te adrese ili njegova nadređena domena |

Ako takva vrijednost ne može raditi, poslužitelj se ne pokreće, a dnevnik navodi što treba ispraviti. Na IP adresi ili preko običnog HTTP-a preglednici ne nude pristupne ključeve. Poslužitelj tada radi bez pohrane konfiguracija i u dnevniku navodi razlog.

Kasnija promjena domene čini postojeće pristupne ključeve neupotrebljivima. Članovi se ponovno prijavljuju u pohranu konfiguracija svojim kompletom za oporavak i dodaju novi pristupni ključ.

## Ažuriranje

| Komponenta | Naredba |
|---|---|
| CLI | `rdc update` |
| Rediacc agent na stroju | `rdc machine setup <machine>` |
| Slika i predložak poslužitelja | `rdc server upgrade <domain>` |

`rdc server upgrade` stvara fork repozitorija kao točku za povratak, postavlja novu sliku, ponovno primjenjuje predložak kada je ugrađeni noviji i ponovno pokreće poslužitelj. Prihvaća `--image`, `--image-file` i `--local-image` kao i instalacija.

## Udaljena MCP krajnja točka

Poslužitelj također hostira [udaljenu MCP krajnju točku](/hr/docs/ai-agents-mcp-remote) pod `/mcp`, pa se agent povezuje na `/mcp/g/<grantId>` na vlastitoj domeni poslužitelja umjesto na adresu `mcp.<region>.rediacc.cloud`. Ovdje radi isti rukovatelj kao u oblaku, nad vlastitom bazom podataka poslužitelja, s istim ograničenjima od 60 poziva u minuti i 5 poziva u tijeku po ovlaštenju.

Pozivi alata izvršavaju se na daemonu pod kontrolom organizacije, pokrenutom naredbom `rdc serve --mode daemon` s varijablom `REDIACC_TOKEN` postavljenom na token s opsezima `proxy:exec` i `audit:write`, koji stvara vlasnik ili administrator (pogledajte [Proxy i izvršitelj](/hr/docs/proxy-and-executor)). Poslužitelj do njega dolazi putem svoje postavke `EXECUTOR_URL` ili putem URL-a izvršitelja pohranjenog na organizaciji kada instalacija opslužuje više njih. URL mora biti HTTPS ili HTTP samo prema loopback adresi, a uz pohranjeni CA certifikat prihvaća se samo certifikat daemona koji mu odgovara. Organizacija bez upotrebljivog daemona dobiva `EXECUTOR_NOT_MAPPED` ili `EXECUTOR_ENDPOINT_REFUSED`, a ne daemon druge organizacije. Licenca koju naredba treba izdaje se na ime osobe koja ju je pozvala.

Razlike u odnosu na oblak:

- Na putu nema usluge Cloudflare. Tajne koje oblak čuva kao Worker tajne ovdje su varijable okruženja ili konfiguracija na poslužitelju, pa pristup tom poslužitelju zamjenjuje granicu Worker tajni.
- Dva ključa za potpisivanje zahtjeva nasumična su po procesu. Prijava ili potvrda koja je u tijeku tijekom ponovnog pokretanja traži se ponovno.
- OAuth klijenti koji se registriraju putem dokumenta s metapodacima zahtijevaju da ga poslužitelj dohvati, pa ih poslužitelj bez pristupa internetu ne može registrirati. Bearer token agenta i dalje radi.

## Povezano

- [Licenciranje na vlastitoj infrastrukturi](/hr/docs/on-premise-licensing): delegacijski certifikati i produljenje
- [Instalacija bez pristupa internetu i CLI](/hr/docs/on-premise-offline): instalacije na strojevima bez pristupa internetu i CLI s poslužitelja
- [Lanac licenci i delegiranje](/hr/docs/license-chain)
- [Kanali izdanja](/hr/docs/release-channels)
