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
sourceHash: "5dd0a8dd9f858783"
---

# Kopiointi koneelta koneelle

`rdc repo push` ja `rdc repo pull` kopioivat salatun säilön SSH:n yli kahden konfiguraatiossa jo olevan koneen välillä. Itse kopiointiin ei liity tilipalvelinta eikä pilvitallennustilaa. Molemmat komennot vaativat kelvollisen säilölisenssin, ja maksuton lisenssi riittää ([Mitä kukin toiminto vaatii](/fi/docs/subscription-licensing-operations)). Jos tarvitset historiaa tietyltä ajanhetkeltä, käytä sen sijaan [tilannevedoksia](/fi/docs/backup-restore-snapshots).

Jokainen komento koskee yhtä säilöä, johon viitataan viitteellä (`name`, `name:tag` tai `name@machine`). Kaikki säilöt kerralla kattavaa muotoa ei ole.

## Lähetys

```bash
rdc repo push my-app --to server-1
```

Levykuva kopioidaan samalla GUID-tunnuksella, joten kyseessä on varmuuskopio tai siirto, ei haarauma. Jos haluat itsenäisen kopion, aja ensin `rdc repo fork` ja lähetä haarauma. Ensimmäinen lähetys siirtää koko levykuvan. Myöhemmät lähetykset siirtävät vain muuttuneet lohkot säilytettyyn peruslevykuvaan verrattuna, ilman erillisiä valitsimia. Kopio saapuu varmuuskopiona, ei käynnissä olevana säilönä. Muuta se säilöksi näin:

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

1. Irrota säilö, jos se on liitettynä. Haku ei korvaa liitettyä säilöä, hakemistopohjaisia lukuun ottamatta.
2. Aja haku. Valitsimet `--from-machine`, `--force`, `--bwlimit`, `--delta-base` ja `--strategy` toimivat kuten lähetyksessä.
3. Anna `--up`, jos haluat liittää ja ottaa säilön käyttöön samassa komennossa, tai aja `rdc repo up` jälkikäteen.

## Katso, mitä lähetys jätti

```bash
rdc repo list --machine server-1
```

Kopio näkyy omalla nimellään. Toinen rivi, jolla on pelkkä GUID, on säilytetty peruslevykuva, jonka ansiosta seuraava lähetys sisältää vain muutokset. `rdc backup list --machine <machine>` lukee vain ajastettujen ajojen kansiot `hot/` ja `cold/`, joten se ei näytä lähetettyä kopiota.

## Siirrä

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Siirto tapahtuu kahdessa vaiheessa: ensin suurin osa kopioidaan säilön ollessa käynnissä, ja sitten erot siirretään lyhyen pysäytyksen aikana. Komento siirtää säilön, joten lähteen levykuvat poistetaan sen jälkeen. Anna `--keep-source`, jos haluat säilyttää ne. Lähetys jättää lähteen koskemattomaksi.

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
