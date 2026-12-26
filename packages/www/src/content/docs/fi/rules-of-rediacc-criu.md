---
title: "Live-migraation säännöt"
description: "Mitä rdc tekee valitsimilla --checkpoint ja --skip-checkpoint tässä versiossa ja mitä valitsin --checkpoint on tähän asti vaatinut."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: fi
sourceHash: "9bf150bef905c00f"
---

# Live-migraation säännöt

> Valitsinta `--checkpoint` ei hyväksytä tässä versiossa. Sovellus käynnistyy levyltään. Tällä sivulla kuvataan, mitä saattaa palata jossakin myöhemmässä versiossa.

| Komento | Vaikutus |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Hylätään tässä versiossa. Sovellus käynnistyy levyltään. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Hylätään tässä versiossa. Sovellus käynnistyy levyltään. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Hylätään tässä versiossa. Sovellus käynnistyy levyltään. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Hylätään tässä versiossa. Sovellus käynnistyy levyltään. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Hylätään tässä versiossa. Sovellus käynnistyy levyltään. |
| `rdc repo up <repo> --skip-checkpoint` | Ei vaikutusta tässä versiossa: sovellus käynnistyy aina levyltään. |

## Myöhemmässä versiossa

Valitsin saattaa palata jossakin myöhemmässä versiossa. Tähän asti se on vaatinut seuraavaa.

Tarkistuspiste ja palautus (CRIU) tallentaa käynnissä olevien konttien muistin tilan, jotta ne jatkavat siitä, mihin jäivät, samalla tai toisella koneella. Toiminto otetaan käyttöön erikseen jokaiselle kontille, ja sovellusten on kestettävä palautuksen aiheuttamat yhteyksien katkeamiset.

### Ota käyttöön labelilla

Lisää `rediacc.checkpoint=true` jokaiseen konttiin, jonka prosessien tila pitää säilyttää. Kontit ilman labelia, kuten tietokannat ja välimuistit, käynnistyvät alusta ja toipuvat omilla keinoillaan (write-ahead-loki tai append-only-tiedosto). CRIU:n asentaa `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Älä aseta CRIU:n tarvitsemia capabilityja käsin. `renet compose` lisää merkitylle kontille vähimmäistarpeen: muutaman lisäcapabilityn ja isäntäkoneen käyttäjänimiavaruuden, ilman AppArmor-rajoitusta. Kontit ilman labelia säilyttävät tiukemmat oletusasetukset. Dockerin oletusarvoinen seccomp-profiili pysyy käytössä.

### Tarkistuspisteen käyttötavat

`repo up` palauttaa tarkistuspisteen tiedot automaattisesti, kun niitä on. Muistivedos palautetaan vain, jos levyllä ei ole ajettu mitään sen ottamisen jälkeen. Muuten sovellus käynnistyy levyltään, ja rdc ilmoittaa siitä. Palautus noudattaa composen `depends_on`-järjestystä: ensin tietokannat käynnistyvät ja läpäisevät kuntotarkistuksen, sitten merkityt sovelluskontit palautetaan.

Palautetut prosessit, joilla on hallussaan emosäilön osoitteet, saavat yhteyden haarauman omiin palveluihin, joten ne käyttävät haarauman tietoja eivätkä koskaan emosäilön tietoja.

### Kirjoita sovellukset, jotka selviävät palautuksesta

- **TCP-yhteydet ovat palautuksen jälkeen vanhentuneita.** Mikään tuettu tapa ei säilytä avoimia yhteyksiä, joten sovelluksen on jokaisessa pysyvässä yhteydessä (tietokantapoolit, websocketit, jonot) käsiteltävä `ECONNRESET` ja yhdistettävä uudelleen.
- Käytä yhteyspoolikirjastoja, jotka yhdistävät uudelleen automaattisesti.
- Lisää turvaverkko kirjastojen sisäisille vanhentuneen socketin virheille, esimerkiksi `uncaughtException`-käsittelijä Node.js:ssä.
- Älä muuta uudelleenkäynnistyskäytäntöjä. Niitä hallitaan automaattisesti.
- Yhdistä muihin palveluihin palvelun nimellä, älä Dockerin DNS-nimillä.

[Heartbeat-malli](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) on viitetoteutus.

### Tarkistuspisteiden ja palautuksen rajat

Tarkistuspisteillä on nämä rajoitukset:

- **Ydin.** Linux 6.1 tai uudempi molemmilla koneilla.
- **Isäntäverkko.** Konteista, joilla on mukautettu verkkokonfiguraatio, ei voi ottaa tarkistuspistettä.
- **Muisti.** Tarkistuspiste on yhtä suuri kuin prosessin käyttämä keskusmuisti. Prosessi, joka pitää välimuistissa 4 Gt, tuottaa 4 Gt:n tarkistuspisteen.
- **Live-haarauma samalla koneella.** `rdc repo fork <name> --tag <tag> --checkpoint` ja sen jälkeen `rdc repo up` toimivat, kun emo on käynnissä. Palautetut prosessit ohjataan emon osoitteista haarauman omiin osoitteisiin, ja palautetun TCP-yhteyden ensimmäinen uudelleenkäyttö epäonnistuu silti.

## Aiheeseen liittyvää

- [Rediaccin säännöt](/fi/docs/rules-of-rediacc)
- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Säilöt](/fi/docs/repositories)
- [Live-migraation opetusohjelma](/fi/docs/tutorial-live-migration)
