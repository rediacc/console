---
title: "Live-migraation säännöt"
description: "Konttien keskusmuistia ei tallenneta tässä versiossa: mitä --checkpoint tekee ja mitä se tarkoittaa sovellukselle."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: fi
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Live-migraation säännöt

> Käynnissä olevien konttien keskusmuistia ei tässä versiossa tallenneta eikä palauteta. Jokainen sovellus käynnistyy levyltään.

| Komento | Vaikutus |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Hylätään tässä versiossa. Sovellus käynnistyy levyltään. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Hylätään tässä versiossa. Sovellus käynnistyy levyltään. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Hylätään tässä versiossa. Sovellus käynnistyy levyltään. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Hylätään tässä versiossa. Sovellus käynnistyy levyltään. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Hylätään tässä versiossa. Sovellus käynnistyy levyltään. |
| `rdc repo up <repo> --skip-checkpoint` | Ei vaikutusta tässä versiossa: sovellus käynnistyy aina levyltään. |
| `renet hub start --checkpoint` ja label `rediacc.hub.checkpoint` | Ei vaikutusta tässä versiossa: käyttämätön kontti poistetaan ja sen työtila säilyy. |
| Label `rediacc.checkpoint=true` | Ei vaikutusta tässä versiossa: se ei tallenna mitään eikä anna kontille lisäoikeuksia. Sovelluksen käynnistys ilmoittaa tästä. |

## Mitä tämä tarkoittaa sovellukselle

- **Keskusmuisti häviää pysäytyksessä.** Se, mikä on kontilla vain keskusmuistissa, on poissa pysäytyksen, siirron tai toisella koneella tehdyn käynnistyksen jälkeen, eikä haarauma saa sitä. Säilytä taltiolla kaikki, minkä täytyy säilyä.
- **Myös yhteydet katkeavat.** Jokaisen pysyvän yhteyden (tietokantapoolit, websocketit, jonot) on muodostuttava itsestään uudelleen. Käytä kirjastoja, jotka tekevät niin.
- **Käynnissä olevan sovelluksen kopio** sisältää sen, mikä levyllä on sillä hetkellä, kuten sähkökatkon jälkeen. Jos haluat kopion, jossa on kaikki, pysäytä sovellus ensin.
- **Oikeudet.** Palvelu, joka tarvitsee itselleen capabilityn, kuten `NET_ADMIN`, nimeää sen compose-tiedostossaan `cap_add`-kohdassa. Kohdassa [Capability-labelit](/fi/docs/services-privileges#capability-labels) kerrotaan, mitkä hyväksytään.
- **Uudelleenkäynnistyskäytäntöjä** hallitaan automaattisesti. Älä muuta niitä.
- **Osoitteet.** Yhdistä muihin palveluihin palvelun nimellä, älä Dockerin DNS-nimillä.

## Aiemman version tallentama keskusmuisti

Sovelluksella voi vielä olla tallessa keskusmuistin sisältö, jonka aiempi versio on tallentanut. Seuraava käynnistys ei käytä sitä: se siirtää sen syrjään taltiolla, ja sovellus käynnistyy levyltään. Käynnistys ilmoittaa komennon, joka poistaa sen.

## Aiheeseen liittyvää

- [Rediaccin säännöt](/fi/docs/rules-of-rediacc)
- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Säilöt](/fi/docs/repositories)
- [Live-migraation opetusohjelma](/fi/docs/tutorial-live-migration)
