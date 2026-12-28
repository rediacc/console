---
title: "On-premise-asennus"
description: "Asenna Rediaccin tilipalvelin omassa hallinnassasi olevalle koneelle yhdellä komennolla ja pidä se ajan tasalla."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: fi
sourceHash: "1dd0a3795414c4d9"
---

# On-premise-asennus

Rediaccin tilipalvelin, verkkoportaali ja CLI:n jakelu voivat toimia asiakkaan hallitsemassa infrastruktuurissa. `rdc server install` hoitaa koko työn koneella, johon saa SSH-yhteyden: konetarkistukset, Rediacc-agentin käyttöönoton, DNS:n, TLS:n, avainten luonnin, lisensoinnin, käynnistyksen ja omistajan tilin. Rekisteröity tili vaaditaan (`rdc auth login`). Sen jälkeen palvelin hallitsee omia lisenssejään paketin rajojen puitteissa.

Jokaiselle arvolle on valitsin. Päätteessä puuttuva arvo kysytään. Valitsimella `--yes` mitään ei kysytä, ja puuttuva arvo hylätään. Jokainen vaihe kirjataan, joten uudelleenajo ohittaa jo tehdyt vaiheet.

## Asenna

Koneen täytyy olla jo olemassa: palvelin konesalissa tai laite lähiverkossa. Pilvivirtuaalikoneet luodaan ensin komennolla `rdc machine provision`.

1. Asenna määritetylle koneelle tai rekisteröi uusi kone osoitteen perusteella:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` ja `--name` asettavat SSH-portin ja koneen rekisteröidyn nimen.

2. Luo DNS-tietueet, jotka asennus tulostaa. Asennus luettelee palvelimen verkkotunnuksen ja sen varmuuskopiovaraston verkkotunnuksen (`--store-domain`) A- ja AAAA-tietueet ja odottaa, kunnes molempien nimenselvitys toimii. Mihinkään vyöhykkeeseen ei kirjoiteta tietueita. `--no-dns-wait` tulostaa ne ja jatkaa, mikä sopii lähiverkon nimelle.

3. Valitse TLS-menetelmä valitsimella `--tls`:

   | Menetelmä | Vaatimukset |
   |---|---|
   | `letsencrypt` | Portti 443 tavoitettavissa internetistä. Let's Encrypt saa osoitteen, joka annetaan valitsimella `--cert-email`, mutta ei lähetä ilmoituksia vanhenemisesta. |
   | `cloudflare` | `--cf-token` DNS-01-haastetta varten |
   | `byo` | `--tls-cert` ja `--tls-key` PEM-varmenteelle, joka kattaa molemmat verkkotunnukset. `--tls-ca` nimeää kuntotarkistuksen käyttämän CA:n. |

4. Tallenna palautuspaketti. Päätteessä asennus päättyy tulostamalla sen kerran: allekirjoitusavaimet ja objektivaraston tunnistetiedot. Sitä ei koskaan kirjata lokiin, eikä se koskaan kuulu `--output json` -tulosteeseen. Kirjoita se uudelleen milloin tahansa:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` kirjoittaa tiedoston, johon vain omistajalla on oikeudet. Ilman sitä paketti menee vakiotulosteeseen. `--bws-project <id>` kopioi avaimet lisäksi Bitwarden Secrets Manager -projektiin. Ilman sitä avaimet poistuvat koneelta vain palautuspaketissa.

Palvelimen levykuva on oletuksena `ghcr.io/rediacc/server:latest`. `--image` valitsee toisen viitteen, `--image-file` toimittaa `docker save` -komennolla tehdyn tar-tiedoston ja `--local-image` tallentaa `--image`-levykuvan paikallisesta Dockerista ja toimittaa sen. Kahdessa viimeisessä koneen ei tarvitse käyttää rekisteriä.

## Tarkista tila

```bash
rdc server status accounts.example.com
```

Tila näyttää kunnon, tason, varmenteen ja levykuvan. `--machine` ja `--repo` nimeävät kohteen, kun laitteella ei ole asennustietuetta verkkotunnukselle.

## Pääsyavaimet ja konfiguraatiovarasto

[Konfiguraatiovarasto](/fi/docs/config-storage) vaatii pääsyavaimet, ja selain sitoo pääsyavaimen portaalin verkkotunnukseen. Palvelin ottaa molemmat arvot julkisesta osoitteestaan, joten `--domain`-valitsimella tehty asennus ei tarvitse lisäasetuksia. Kaksi palvelimen `secrets.env`-tiedoston muuttujaa korvaa ne:

| Muuttuja | Arvo |
|---|---|
| `WEBAUTHN_ORIGIN` | Osoite, jossa käyttäjät avaavat portaalin, esimerkiksi `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Verkkotunnus, johon pääsyavaimet sidotaan: kyseisen osoitteen isäntänimi tai sen ylätason verkkotunnus |

Palvelin ei käynnisty, jos korvaava arvo ei voi toimia, ja loki nimeää korjattavan arvon. IP-osoitteessa tai salaamattoman HTTP:n kautta selaimet eivät tarjoa pääsyavaimia. Silloin palvelin toimii ilman konfiguraatiovarastoa ja kirjaa syyn lokiin.

Verkkotunnuksen vaihtaminen myöhemmin tekee olemassa olevista pääsyavaimista käyttökelvottomia. Jäsenet kirjautuvat konfiguraatiovarastoon uudelleen palautussarjallaan ja lisäävät uuden pääsyavaimen.

## Päivitä

| Osa | Komento |
|---|---|
| CLI | `rdc update` |
| Koneen Rediacc-agentti | `rdc machine setup <machine>` |
| Palvelimen levykuva ja mallipohja | `rdc server upgrade <domain>` |

`rdc server upgrade` haarauttaa säilön palautuskohdaksi, sijoittaa uuden levykuvan, ottaa mallipohjan uudelleen käyttöön, kun sisäänrakennettu mallipohja on uudempi, ja käynnistää uudelleen. Se hyväksyy valitsimet `--image`, `--image-file` ja `--local-image` kuten asennus.

## MCP-etäpäätepiste

Palvelin isännöi myös [MCP-etäpäätepistettä](/fi/docs/ai-agents-mcp-remote) polussa `/mcp`, joten agentti ottaa yhteyden polkuun `/mcp/g/<grantId>` palvelimen omassa verkkotunnuksessa eikä `mcp.<region>.rediacc.cloud`-osoitteeseen. Täällä toimii sama käsittelijä kuin pilvessä, palvelimen omaa tietokantaa vasten, samoin rajoin: 60 kutsua minuutissa ja 5 yhtäaikaista kutsua valtuutusta kohti.

Työkalukutsut ajetaan organisaation hallitsemassa daemonissa, joka käynnistetään komennolla `rdc serve --mode daemon` niin, että `REDIACC_TOKEN` on omistajan tai ylläpitäjän luoma tunnus, jolla on käyttöalueet `proxy:exec` ja `audit:write` (katso [Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor)). Palvelin tavoittaa sen `EXECUTOR_URL`-asetuksensa kautta tai organisaatiolle tallennetun suorittajan URL-osoitteen kautta, kun yksi asennus palvelee useaa organisaatiota. URL-osoitteen on oltava HTTPS, tai HTTP vain silmukkaosoitteeseen (loopback), ja tallennettu CA-varmenne kiinnittää daemonin varmenteen. Organisaatio, jolla ei ole käyttökelpoista daemonia, saa virheen `EXECUTOR_NOT_MAPPED` tai `EXECUTOR_ENDPOINT_REFUSED` eikä toisen organisaation daemonia. Komennon tarvitsema lisenssi myönnetään komentoa kutsuneen henkilön nimissä.

Erot pilveen verrattuna:

- Reitillä ei ole Cloudflarea. Salaisuudet, joita pilvi säilyttää Worker-salaisuuksina, ovat ympäristömuuttujia tai konfiguraatiota palvelinkoneella, joten pääsy kyseiselle koneelle korvaa Worker-salaisuuksien muodostaman rajan.
- Kaksi pyyntöjen allekirjoitusavainta ovat prosessikohtaisia satunnaisavaimia. Uudelleenkäynnistyksen aikana kesken ollut kirjautuminen tai vahvistus pyydetään uudelleen.
- OAuth-asiakkaat, jotka rekisteröityvät metatietoasiakirjan avulla, edellyttävät, että palvelin noutaa asiakirjan, joten ilman internetyhteyttä oleva kone ei voi rekisteröidä niitä. Agentin bearer-tunnus toimii edelleen.

## Aiheeseen liittyvää

- [On-premise-lisensointi](/fi/docs/on-premise-licensing): delegointivarmenteet ja uusiminen
- [On-premise ilman verkkoyhteyttä ja CLI](/fi/docs/on-premise-offline): verkosta eristetyt asennukset ja CLI palvelimelta
- [Lisenssiketju ja delegointi](/fi/docs/license-chain)
- [Julkaisukanavat](/fi/docs/release-channels)
