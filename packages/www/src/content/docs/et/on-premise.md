---
title: "Kohapealne paigaldus"
description: "Paigalda Rediacci kontoserver operaatori kontrolli all olevasse masinasse ühe käsuga ja hoia see ajakohasena."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: et
sourceHash: "1dd0a3795414c4d9"
sourceCommit: "079f0b93db1aa6c2dc92e6057931bdde7660b1c4"
---

# Kohapealne paigaldus

Rediacc saab käitada kontoserverit, veebiportaali ja CLI jaotust infrastruktuuril, mida klient kontrollib. `rdc server install` teeb kogu töö SSH kaudu kättesaadavas masinas: masinakontrollid, Rediacci agendi seadistus, DNS, TLS, võtmete genereerimine, litsentsimine, käivitamine ja omanikukonto. Vaja on registreeritud kontot (`rdc auth login`). Server haldab seejärel oma litsentse paketi piirides.

Igal väärtusel on lipp. Terminalis küsitakse puuduvat väärtust. Lipuga `--yes` ei küsita midagi ja puuduvast väärtusest keeldutakse. Iga samm salvestatakse, seega kordus jätab tehtu vahele.

## Paigaldamine

Masin peab juba olemas olema: server andmekeskuses või seade kohtvõrgus. Pilve-VM-id luuakse esmalt käsuga `rdc machine provision`.

1. Paigalda seadistatud masinasse või registreeri uus aadressi järgi:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` ja `--name` seavad SSH-pordi ja registreeritud masina nime.

2. Loo DNS-kirjed, mille paigaldus prindib. See loetleb A ja AAAA kirjed serveri domeenile ja selle varukoopiahoidla domeenile (`--store-domain`) ning ootab, kuni mõlemad lahenduvad. Tsooni ei kirjutata ühtki kirjet. `--no-dns-wait` prindib need ja jätkab, mis sobib kohtvõrgu nimele.

3. Vali TLS-i meetod lipuga `--tls`:

   | Meetod | Vajab |
   |---|---|
   | `letsencrypt` | Port 443 internetist kättesaadav. Let's Encrypt saab aadressi, mis on antud valikuga `--cert-email`, kuid ei saada aegumisteateid. |
   | `cloudflare` | `--cf-token` DNS-01 väljakutse jaoks |
   | `byo` | `--tls-cert` ja `--tls-key` mõlemat domeeni katva PEM-sertifikaadi jaoks. `--tls-ca` nimetab tervisekontrolli kasutatava CA. |

4. Salvesta taastekomplekt. Terminalis lõpeb paigaldus selle ühekordse printimisega: allkirjastamisvõtmed ja objektihoidla mandaadid. Seda ei logita kunagi ega kuulu see kunagi `--output json` hulka. Kirjuta see uuesti igal ajal:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` kirjutab faili ainult omaniku õigustega. Ilma selleta läheb komplekt standardväljundisse. `--bws-project <id>` kopeerib võtmed ka Bitwarden Secrets Manageri projekti. Ilma selleta lahkuvad võtmed masinast ainult taastekomplektis.

Serveri tõmmis on vaikimisi `ghcr.io/rediacc/server:latest`. `--image` valib teise viite, `--image-file` saadab `docker save` tar-faili ja `--local-image` salvestab `--image` kohalikust Dockerist ja saadab selle. Kaks viimast väldivad registriligipääsu masinast.

## Oleku kontrollimine

```bash
rdc server status accounts.example.com
```

Olek näitab tervist, taset, sertifikaati ja tõmmist. `--machine` ja `--repo` nimetavad sihtmärgi, kui seadmel pole domeeni jaoks paigalduskirjet.

## Pääsuvõtmed ja konfiguratsioonisalv

[Konfiguratsioonisalv](/et/docs/config-storage) vajab pääsuvõtmeid ja brauser seob iga pääsuvõtme portaali domeeniga. Server võtab mõlemad väärtused oma avalikust aadressist, nii et `--domain` valikuga paigaldus lisaseadistust ei vaja. Kaks muutujat serveri failis `secrets.env` asendavad need väärtused:

| Muutuja | Väärtus |
|---|---|
| `WEBAUTHN_ORIGIN` | Aadress, millel portaal avatakse, näiteks `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Domeen, millega pääsuvõtmed on seotud: selle aadressi host või selle ülemdomeen |

Kui antud väärtus ei saa töötada, siis server ei käivitu ja logi ütleb, mida parandada. IP-aadressil või krüptimata HTTP kaudu brauserid pääsuvõtmeid ei paku. Server töötab siis ilma konfiguratsioonisalveta ja kirjutab põhjuse logisse.

Kui domeen hiljem muutub, ei saa olemasolevaid pääsuvõtmeid enam kasutada. Liikmed avavad konfiguratsioonisalve taastekomplektiga ja lisavad uue pääsuvõtme.

## Uuendamine

| Komponent | Käsk |
|---|---|
| CLI | `rdc update` |
| Rediacci agent masinas | `rdc machine setup <machine>` |
| Serveri tõmmis ja mall | `rdc server upgrade <domain>` |

`rdc server upgrade` hargneb hoidlast tagasipööramispunktina, paigutab uue tõmmise, rakendab malli uuesti, kui sisseehitatud on uuem, ja taaskäivitab. See aktsepteerib `--image`, `--image-file` ja `--local-image` nagu paigaldus.

## Kaug-MCP lõpp-punkt

Server majutab ka [kaug-MCP lõpp-punkti](/et/docs/ai-agents-mcp-remote) aadressil `/mcp`, nii et agent ühendub serveri enda domeenil aadressiga `/mcp/g/<grantId>`, mitte aadressiga `mcp.<region>.rediacc.cloud`. Siin töötab sama käsitleja nagu pilves, serveri enda andmebaasil ja samade piirangutega: 60 kutset minutis ja 5 samaaegset kutset loa kohta.

Tööriistakutsed töötavad organisatsiooni hallataval daemonil, mis käivitatakse käsuga `rdc serve --mode daemon` ning mille `REDIACC_TOKEN` on tunnus skoopidega `proxy:exec` ja `audit:write`, mille on loonud omanik või administraator (vaata [Proxy ja käitaja](/et/docs/proxy-and-executor)). Server jõuab selleni seadistuse `EXECUTOR_URL` kaudu või organisatsiooni juurde salvestatud käitaja URL-i kaudu, kui üks paigaldus teenindab mitut organisatsiooni. URL peab olema HTTPS või HTTP ainult loopback-aadressile ning salvestatud CA sertifikaat kinnitab daemoni sertifikaadi. Organisatsioon, millel pole kasutatavat daemonit, saab vastuseks `EXECUTOR_NOT_MAPPED` või `EXECUTOR_ENDPOINT_REFUSED`, mitte kunagi mõne teise organisatsiooni daemoni. Litsents, mida käsk vajab, väljastatakse selle inimese nimel, kes käsu käivitas.

Erinevused pilvest:

- Teel pole Cloudflare'i. Saladused, mida pilv hoiab Workeri saladustena, on siin serveri hostis keskkonnamuutujad või seadistus, nii et juurdepääs sellele hostile asendab Workeri saladuste piiri.
- Kaks päringute allkirjastamise võtit on iga protsessi kohta juhuslikud. Taaskäivituse ajal pooleli olnud sisselogimist või kinnitust küsitakse uuesti.
- OAuthi kliendid, kes registreeruvad metaandmete dokumendi kaudu, vajavad, et server selle alla laadiks, nii et internetiühenduseta host ei saa neid registreerida. Agendi kandjatunnus töötab endiselt.

## Seotud

- [Kohapealne litsentsimine](/et/docs/on-premise-licensing): delegeerimissertifikaadid ja uuendamine
- [Kohapealne võrguühenduseta ja CLI](/et/docs/on-premise-offline): õhkvaakumiga paigaldused ja CLI serverist
- [Litsentsiahelad ja delegeerimine](/et/docs/license-chain)
- [Väljalaskekanalid](/et/docs/release-channels)
