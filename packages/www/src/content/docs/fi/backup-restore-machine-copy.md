---
title: "Kopiointi koneelta koneelle"
description: "Lähetä säilö toiselle koneelle, hae se takaisin, katso, mitä lähetys jätti ja siirrä säilö koneelta toiselle."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: fi
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kopiointi koneelta koneelle

`rdc repo push` ja `rdc repo pull` kopioivat salatun säilön SSH:n yli kahden konfiguraatiossa jo olevan koneen välillä. Itse kopiointiin ei liity tilipalvelinta eikä pilvitallennustilaa. Molemmat komennot vaativat kelvollisen säilölisenssin, ja maksuton lisenssi riittää ([Mitä kukin toiminto vaatii](/fi/docs/subscription-licensing-operations)). Jos tarvitset historiaa tietyltä ajanhetkeltä, käytä sen sijaan [tilannevedoksia](/fi/docs/backup-restore-snapshots).

Jokainen komento koskee yhtä säilöä, johon viitataan viitteellä (`name`, `name:tag` tai `name@machine`). Kaikki säilöt kerralla kattavaa muotoa ei ole.

## Haarauma toisella koneella

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Tämä tekee väliaikaisen haarauman, lähettää sen koneelle `server-1`, poistaa väliaikaisen haarauman ensimmäiseltä koneelta ja käynnistää kopion toisella koneella. Konfiguraatioon se merkitään nimellä `my-app-server-1:staging`. Ilman valitsinta `--up` kopiota ei käynnistetä.

- Alkuperäinen pysyy käynnissä eikä muutu.
- Kaikki sovelluksen data siirtyy mukana, myös tallennetut salasanat. Myös resurssirajat siirtyvät.
- Jos ajo keskeytyy, aja sama komento uudelleen. Se jatkaa siitä, mihin jäi.

Jos koneella `server-1` ei ole verkkotunnusta, kopiolla ei ole julkista osoitetta. Näin annat sille osoitteen:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Lähetys

```bash
rdc repo push my-app --to server-1
```

Levykuva kopioidaan samalla GUID-tunnuksella, joten kyseessä on varmuuskopio tai siirto, ei haarauma. Jos haluat itsenäisen kopion, [tee haarauma toiselle koneelle](#a-fork-on-another-machine). Ensimmäinen lähetys siirtää koko levykuvan. Myöhemmät lähetykset siirtävät vain muuttuneet lohkot säilytettyyn peruslevykuvaan verrattuna, ilman erillisiä valitsimia. Kopio saapuu varmuuskopiona, ei käynnissä olevana säilönä. Muuta se säilöksi näin:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Valitsin | Vaikutus |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Kohde. Varaston nimi hylätään |
| `--provision <provider>` | Luo kohde pilvipalveluntarjoajan kautta, jos se puuttuu |
| `--checkpoint` | Ei hyväksytä tässä versiossa. Sovellus käynnistyy levyltään |
| `--force` | Korvaa olemassa oleva varmuuskopio |
| `--bwlimit <limit>` | Siirtonopeuden yläraja, esimerkiksi `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Valitse peruslevykuva tai lohkoerojen strategia itse |

## Haku

```bash
rdc repo pull my-app --from server-1 --up
```

1. Irrota säilö, jos se on liitettynä. Haku kieltäytyy korvaamasta käytössä olevaa säilöä, myös hakemistopohjaista.
2. Aja haku. Valitsimet `--from-machine`, `--force`, `--bwlimit`, `--delta-base` ja `--strategy` toimivat kuten lähetyksessä.
3. Anna `--up`, jos haluat liittää ja ottaa säilön käyttöön samassa komennossa, tai aja `rdc repo up` jälkikäteen.

## Kun kohteessa oleva kopio voi olla uudempi

Lähetys tai haku korvaa kohteessa olevan kopion vain, kun se on aiempi tila siitä, mitä lähetetään. Jokainen tavallinen päivityskopiointi on tällainen, eikä mitään kysytä.

| Kohteessa oleva kopio | Mitä tapahtuu |
|-----------------------------|--------------|
| On sitä, mitä aiempi siirto täältä jätti sinne | Korvataan |
| On ollut siellä sen jälkeen käytössä, tai sen tilalle on laitettu jotain muuta | Siirto hylätään ennen kuin mitään lähetetään, myös valitsimella `--force` |
| Mikään ei todista, kumpi on vanhempi | Siirretään syrjään, ja siirto jatkuu |

Siirron tulos nimeää syrjään siirretyn kopion sekä sen koon ja viimeisimmän kirjoituksen. Kopio säilyy, kunnes ihminen poistaa sen. `rdc machine health` raportoi sen, ja se raportoi myös hylätyt siirrot paluukoodilla 1, kunnes joku tekee päätöksen. Koneella, jolla kopio on, tämä näyttää jokaisen kopion ja komennot, joilla sen saa takaisin tai poistettua:

```bash
sudo renet repository put-aside --list
```

Ensimmäinen siirto päivityksen jälkeen voi siirtää kopion syrjään kerran, koska yksikään aiempi siirto ei jättänyt merkintää. Kutakin säilöä kohden säilytetään yksi kopio. Jos toinenkin on epävarma, siirto hylätään.

Valmiustilakopion käynnistäminen lasketaan sen käytöksi, ja seuraava lähetys siihen hylätään. Jos haluat kokeilla valmiustilakopiota, haarauta kopio siellä ja käynnistä haarauma.

Kirjoitus huomioidaan sen ajankohdan perusteella. rdc ei huomaa kirjoitusta, joka palauttaa hakemistopohjaisen säilön tiedostolle täsmälleen sen vanhan aikaleiman, kuten `rsync --inplace -t` tai VeraCrypt-säiliö voi tehdä.

Haku ei tarkista vapaata tilaa etukäteen. Se tarvitsee hakevalla koneella enintään säilön koon verran tilaa. Jos levy täyttyy, haku epäonnistuu, haettu data poistetaan ja siellä oleva kopio säilyy ennallaan.

Tästä päättää se rdc, joka aloittaa siirron, joten jokainen tietokone ja jokainen lähettävä ajo tarvitsee ajantasaisen rdc:n.

## Katso, mitä lähetys jätti

```bash
rdc repo list --machine server-1
```

Kopio näkyy omalla nimellään. Toinen rivi, jolla on pelkkä GUID, on säilytetty peruslevykuva, jonka ansiosta seuraava lähetys sisältää vain muutokset. `rdc backup list --machine <machine>` lukee vain ajastettujen ajojen kansiot `hot/` ja `cold/`, joten se ei näytä lähetettyä kopiota.

## Siirrä

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Siirto tapahtuu kahdessa vaiheessa: ensin suurin osa kopioidaan säilön ollessa käynnissä, ja sitten erot siirretään lyhyen pysäytyksen aikana. Komento siirtää säilön: vanhalla koneella ei sen jälkeen ole mitään käynnissä. Säilön levy säilytetään siellä vähintään 7 päivää, tai valitsimella `--keep-source` siihen asti, että ihminen poistaa sen. Katso [vanha levy](/fi/docs/repositories-migrate#the-old-disk). Lähetys jättää lähteen koskemattomaksi.

| Valitsin | Vaikutus |
|--------|--------|
| `--provision <provider>` | Luo kohde palveluntarjoajan, kuten `hetzner` tai `linode`, kautta |
| `--checkpoint` | Ei hyväksytä tässä versiossa. Sovellus käynnistyy levyltään |
| `--skip-dns` | Ohita DNS-tietueiden päivitys |
| `--bwlimit`, `--delta-base`, `--strategy` | Kuten lähetyksessä |

## Aiheeseen liittyvää

- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Varmuuskopion lataaminen](/fi/docs/backup-download)
- [Säilöt](/fi/docs/repositories)
