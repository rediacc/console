---
title: "Namestitev na lastni infrastrukturi"
description: "Z enim ukazom namestite strežnik uporabniških računov Rediacc na stroj pod svojim nadzorom in ga posodabljajte."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: sl
sourceHash: "1dd0a3795414c4d9"
---

# Namestitev na lastni infrastrukturi

Rediacc lahko strežnik uporabniških računov, spletni portal in distribucijo CLI poganja na infrastrukturi, ki jo nadzira stranka. `rdc server install` na stroju, dosegljivem prek SSH, opravi celotno delo: preverjanje stroja, pripravo agenta Rediacc, DNS, TLS, ustvarjanje ključev, licenciranje, zagon in uporabniški račun lastnika. Potreben je registriran uporabniški račun (`rdc auth login`). Strežnik nato sam upravlja svoje licence v mejah paketa.

Vsaka vrednost ima svojo zastavico. V terminalu se za manjkajočo vrednost vpraša. Z `--yes` se ne vpraša za nič in manjkajoča vrednost je zavrnjena. Vsak korak se zabeleži, zato ponovni zagon preskoči, kar je že opravljeno.

## Namestitev

Stroj mora že obstajati: strežnik v podatkovnem centru ali naprava v lokalnem omrežju. Virtualne stroje v oblaku najprej ustvarite z `rdc machine provision`.

1. Namestite na konfiguriran stroj ali registrirajte novega po naslovu:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` in `--name` določita vrata SSH in ime registriranega stroja.

2. Ustvarite zapise DNS, ki jih izpiše namestitev. Navede zapise A in AAAA za domeno strežnika in domeno njegove shrambe varnostnih kopij (`--store-domain`) ter počaka, da se obe razrešita. V cono se ne zapiše noben zapis. `--no-dns-wait` jih izpiše in nadaljuje, kar ustreza imenu v lokalnem omrežju.

3. Z `--tls` izberite način TLS:

   | Način | Kaj potrebuje |
   |---|---|
   | `letsencrypt` | Vrata 443, dosegljiva z interneta. Let's Encrypt prejme naslov iz `--cert-email`, obvestil o poteku pa ne pošilja. |
   | `cloudflare` | `--cf-token`, za izziv DNS-01 |
   | `byo` | `--tls-cert` in `--tls-key` za potrdilo PEM, ki pokriva obe domeni. `--tls-ca` navede CA, ki ga uporablja preverjanje stanja. |

4. Shranite obnovitveni paket. V terminalu ga namestitev na koncu enkrat izpiše: podpisne ključe in poverilnice shrambe objektov. Nikoli se ne zabeleži v dnevnik in nikoli ni del `--output json`. Kadar koli ga lahko zapišete znova:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` zapiše datoteko z dovoljenji samo za lastnika. Brez te zastavice gre paket na stdout. `--bws-project <id>` ključe kopira tudi v projekt Bitwarden Secrets Manager. Brez tega ključi zapustijo stroj samo v obnovitvenem paketu.

Privzeta slika strežnika je `ghcr.io/rediacc/server:latest`. `--image` izbere drugo referenco, `--image-file` pošlje arhiv tar iz `docker save`, `--local-image` pa shrani `--image` iz lokalnega okolja Docker in ga pošlje. Pri zadnjih dveh stroju ni treba dostopati do registra.

## Preverite stanje

```bash
rdc server status accounts.example.com
```

Stanje pokaže zdravje, paket, potrdilo in sliko. `--machine` in `--repo` določita cilj, kadar naprava nima zapisa o namestitvi za to domeno.

## Ključi za dostop in shramba konfiguracij

[Shramba konfiguracij](/sl/docs/config-storage) potrebuje ključe za dostop, brskalnik pa vsakega veže na domeno portala. Strežnik obe vrednosti vzame iz svojega javnega naslova, zato namestitev z `--domain` ne potrebuje dodatne nastavitve. Preglasita ju dve spremenljivki v strežnikovi datoteki `secrets.env`:

| Spremenljivka | Vrednost |
|---|---|
| `WEBAUTHN_ORIGIN` | Naslov, na katerem ljudje odpirajo portal, na primer `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Domena, na katero so vezani ključi za dostop: gostitelj tega naslova ali njegova nadrejena domena |

Strežnik se ne zažene s preglasitvijo, ki ne more delovati, dnevnik pa navede vrednost, ki jo je treba popraviti. Na naslovu IP ali prek navadnega HTTP brskalniki ne ponujajo ključev za dostop. Strežnik takrat teče brez shrambe konfiguracij in v dnevnik zapiše razlog.

Če domeno pozneje spremenite, obstoječi ključi za dostop postanejo neuporabni. Člani se v shrambo konfiguracij znova prijavijo s kompletom za obnovitev in dodajo nov ključ za dostop.

## Posodobitev

| Komponenta | Ukaz |
|---|---|
| CLI | `rdc update` |
| Agent Rediacc na stroju | `rdc machine setup <machine>` |
| Slika in predloga strežnika | `rdc server upgrade <domain>` |

`rdc server upgrade` repozitorij forka kot točko za povrnitev, namesti novo sliko, znova uporabi predlogo, kadar je vgrajena novejša, in izvede ponovni zagon. Tako kot namestitev sprejme `--image`, `--image-file` in `--local-image`.

## Oddaljena končna točka MCP

Strežnik gosti tudi [oddaljeno končno točko MCP](/sl/docs/ai-agents-mcp-remote) pod `/mcp`, zato se agent poveže na `/mcp/g/<grantId>` na lastni domeni strežnika namesto na naslov `mcp.<region>.rediacc.cloud`. Tu teče isti upravljalnik kot v oblaku, nad lastno podatkovno zbirko strežnika, z enakima omejitvama 60 klicev na minuto in 5 hkratnih klicev na dovoljenje.

Klici orodij se izvajajo na demonu, ki ga nadzira organizacija, zagnanem z `rdc serve --mode daemon`, pri čemer je `REDIACC_TOKEN` nastavljen na žeton z obsegoma `proxy:exec` in `audit:write`, ki ga ustvari lastnik ali skrbnik (glejte [Proxy in izvajalnik](/sl/docs/proxy-and-executor)). Strežnik ga doseže prek nastavitve `EXECUTOR_URL` ali, kadar ena namestitev služi več organizacijam, prek URL izvajalnika, shranjenega pri organizaciji. URL mora biti HTTPS ali HTTP samo na naslov loopback, shranjeno potrdilo CA pa pripne potrdilo demona. Organizacija brez uporabnega demona dobi `EXECUTOR_NOT_MAPPED` ali `EXECUTOR_ENDPOINT_REFUSED` namesto demona druge organizacije. Licenca, ki jo ukaz potrebuje, se izda na ime osebe, ki ga je poklicala.

Razlike v primerjavi z oblakom:

- Na poti ni Cloudflare. Skrivnosti, ki jih oblak hrani kot skrivnosti Worker, so na gostitelju strežnika okoljske spremenljivke ali konfiguracija, zato dostop do tega gostitelja nadomesti mejo skrivnosti Worker.
- Ključa za podpisovanje zahtev sta naključna za vsak proces. Prijavo ali potrditev, ki je potekala med ponovnim zagonom, je treba ponoviti.
- Pri odjemalcih OAuth, ki se registrirajo prek dokumenta z metapodatki, mora strežnik ta dokument prenesti, zato jih gostitelj brez dostopa do interneta ne more registrirati. Žeton bearer za agenta še vedno deluje.

## Povezane strani

- [Licenciranje na lastni infrastrukturi](/sl/docs/on-premise-licensing): potrdila o prenosu pooblastil in podaljšanje
- [Lastna infrastruktura brez povezave in CLI](/sl/docs/on-premise-offline): namestitve brez povezave z internetom in CLI s strežnika
- [Veriga licenc in prenos pooblastil](/sl/docs/license-chain)
- [Kanali izdaj](/sl/docs/release-channels)
