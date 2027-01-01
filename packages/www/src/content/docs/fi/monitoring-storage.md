---
title: "Valvonta: tallennustilan kunto ja eheystarkistus"
description: "Lue tallennustilan kuntoraportti kiintiöstä sekä jaetusta ja vapautettavissa olevasta tilasta ja tarkista tietovaraston viikoittainen eheystarkistus."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: fi
sourceHash: "11b9b44331887555"
---

# Valvonta: tallennustilan kunto ja eheystarkistus

Säilö vie levytilaa vain sisältämänsä datan verran, ja haaraumat jakavat muuttumattoman datan emosäilön kanssa. Tallennustilan kuntoraportti näyttää, mitä kukin säilö todella vie varannosta, ja viikoittainen eheystarkistus havaitsee huomaamattoman vioittumisen.

## Tallennustilan kuntoraportti

```bash
rdc machine status server-1 --storage-health
```

| Sarake | Merkitys |
|---|---|
| Quota | Suurin koko, johon säilö voi kasvaa |
| Allocated | Tila, jonka säilö vie varannosta nyt |
| Unique | Vain tämän säilön omistama data |
| Shared | Haaraumien ja muiden sukulaissäilöjen kanssa jaettu data |
| Reclaimable | Varattu tila, jota ei enää käytetä; [`rdc repo trim`](/fi/docs/repositories-storage#reclaim-space-with-trim) palauttaa sen. `-`, kun säilö ei ole liitettynä |
| Discards | Palautuuko säilön sisällä vapautettu tila varantoon |
| Divergence | Säilölle yksilöllisen datan osuus säilöstä |
| Frag | Pirstoutumisen arvo; vain tiedoksi |

Kiintiö ja varattu tila eroavat tarkoituksella. Säilö, jonka kiintiö on 20 Gt ja joka tallentaa 6 Gt, vie varannosta noin 6 Gt, joten kiintiöiden summa voi ylittää varannon koon.

Taulukon alla varannon yhteenveto näyttää täyttöasteen ja sen, kuinka paljon tilaa varmuuskopioinnin tilannevedokset pitävät varattuna. Varmuuskopioinnin ollessa käynnissä sen tilannevedos viittaa edelleen jaettuun dataan, joten poistot ja trim vapauttavat vähemmän tilaa, kunnes kierros päättyy. Keskeytyneiden varmuuskopiointien vanhentuneet tilannevedokset poistetaan automaattisesti tai komennolla `rdc machine prune`. Toinen yhteenveto näyttää näennäiskoon, yksilöllisen datan, jaetun datan ja tehokkuuden. Lähellä 100 prosenttia oleva tehokkuus on normaali, kun yhdellä emosäilöllä on paljon haaraumia.

Tarkistus kestää 5–15 sekuntia.

### Tietoa pirstoutumisesta

Frag-sarakkeen arvo on suuri tietokanta- ja konttikuormissa, eikä se ennusta lukunopeutta SSD-levyillä. Eheytyskomentoa ei tarkoituksella ole: eheyttäminen estäisi haaraumia ja tilannevedoksia jakamasta dataa ja voisi paisuttaa varannon käyttöä.

## Viikoittainen eheystarkistus

Jokainen kone tarkistaa tietovarastonsa eheyden viikoittain sunnuntaisin klo 02.00 koneen aikaa, enintään tunnin satunnaisella viiveellä ja alimmalla I/O-prioriteetilla (idle). SSD-levyllä aikaa kuluu noin 8 minuuttia 100 Gt:a kohti. Aikataulu asetetaan automaattisesti, kun Rediacc-agentti asennetaan tai päivitetään.

Viimeisin tulos näkyy kenttänä `scrub_status` komennon `rdc machine status server-1 --system --output json` tulosteessa.

| Tila | Merkitys |
|---|---|
| `ok` | Viimeisin tarkistus ei löytänyt virheitä |
| `never_run` | Tarkistus on ajastettu, mutta sitä ei ole vielä ajettu |
| `overdue` | Viimeisimmästä tarkistuksesta on yli 14 päivää |
| `errors_found` | Tarkistussummat eivät täsmää; katso `total_errors` ja `uncorrectable` |
| `failed` | Tarkistus päättyi virheeseen |

Virheellisiä lohkoja, jotka on merkitty korjauskelvottomiksi, ei voi korjata, koska yhden levyn tietovarastossa ei ole toista kopiota. Palauta kyseinen säilö viimeisimmästä varmuuskopiosta ([Varmuuskopiointi ja palautus](/fi/docs/backup-restore)).

### Tarkistuksen ajaminen heti

Sähkökatkon tai levyn siirron jälkeen:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Komento päättyy, kun tarkistus on valmis, eikä näytä mitään tulosta. Lue tulos kentästä `scrub_status`.

## Aiheeseen liittyvää

- [Valvonta](/fi/docs/monitoring)
- [Säilöt](/fi/docs/repositories)
- [Rajat ja kiintiöt](/fi/docs/limits)
