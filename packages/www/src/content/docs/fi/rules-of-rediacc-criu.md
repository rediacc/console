---
title: "Live-migraation säännöt"
description: "Merkitse kontit tarkistuspistettä ja palautusta varten ja kirjoita sovelluksia, jotka selviävät palautuksesta."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: fi
sourceHash: "2ad4f41271fe5115"
---

# Live-migraation säännöt

Tarkistuspiste ja palautus (CRIU) tallentaa käynnissä olevien konttien muistin tilan, jotta ne jatkavat siitä, mihin jäivät, samalla tai toisella koneella. Toiminto otetaan käyttöön erikseen jokaiselle kontille, ja sovellusten on kestettävä palautuksen aiheuttamat yhteyksien katkeamiset.

## Ota käyttöön labelilla

Lisää `rediacc.checkpoint=true` jokaiseen konttiin, jonka prosessien tila pitää säilyttää. Kontit ilman labelia, kuten tietokannat ja välimuistit, käynnistyvät alusta ja toipuvat omilla keinoillaan (write-ahead-loki tai append-only-tiedosto). CRIU:n asentaa `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Älä aseta CRIU:n tarvitsemia capabilityja käsin. `renet compose` lisää merkitylle kontille vähimmäistarpeen: muutaman lisäcapabilityn ja isäntäkoneen käyttäjänimiavaruuden, ilman AppArmor-rajoitusta. Kontit ilman labelia säilyttävät tiukemmat oletusasetukset. Dockerin oletusarvoinen seccomp-profiili pysyy käytössä.

## Tarkistuspisteen käyttötavat

| Komento | Vaikutus |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Tallentaa prosessien tilan ennen pysäytystä. Seuraava `repo up` palauttaa sen. Tämä on tavallisin tapa samalla koneella. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Tallentaa merkittyjen konttien muisti- ja levytilan ja siirtää taltion. Palauta kohteessa. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Kloonaa käynnissä olevan emosäilön tilan haaraumaan. Haarauman `repo up` palauttaa sen, kun emosäilö on yhä käynnissä. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Siirtää säilön prosessien tiloineen. |
| `rdc repo up <repo> --skip-checkpoint` | Ohittaa tallennetun tilan ja käynnistää alusta. |

`repo up` palauttaa tarkistuspisteen tiedot automaattisesti, kun niitä on. Palautus noudattaa composen `depends_on`-järjestystä: ensin tietokannat käynnistyvät ja läpäisevät kuntotarkistuksen, sitten merkityt sovelluskontit palautetaan.

Palautetut prosessit, joilla on hallussaan emosäilön osoitteet, saavat yhteyden haarauman omiin palveluihin, joten ne käyttävät haarauman tietoja eivätkä koskaan emosäilön tietoja.

## Kirjoita sovellukset, jotka selviävät palautuksesta

- **TCP-yhteydet ovat palautuksen jälkeen vanhentuneita.** Mikään tuettu tapa ei säilytä avoimia yhteyksiä, joten sovelluksen on jokaisessa pysyvässä yhteydessä (tietokantapoolit, websocketit, jonot) käsiteltävä `ECONNRESET` ja yhdistettävä uudelleen.
- Käytä yhteyspoolikirjastoja, jotka yhdistävät uudelleen automaattisesti.
- Lisää turvaverkko kirjastojen sisäisille vanhentuneen socketin virheille, esimerkiksi `uncaughtException`-käsittelijä Node.js:ssä.
- Älä muuta uudelleenkäynnistyskäytäntöjä. Niitä hallitaan automaattisesti.
- Yhdistä muihin palveluihin palvelun nimellä, älä Dockerin DNS-nimillä.

[Heartbeat-malli](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) on viitetoteutus.

## Aiheeseen liittyvää

- [Rediaccin säännöt](/fi/docs/rules-of-rediacc)
- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Säilöt](/fi/docs/repositories)
- [Live-migraation opetusohjelma](/fi/docs/tutorial-live-migration)
