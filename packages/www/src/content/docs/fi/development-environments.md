---
title: Kehitysympäristöt, jotka käynnistyvät sekunneissa
description: Haarauta tuotantosäilöstä sekunneissa eristetty, kertakäyttöinen kehitysympäristö, jossa on samat tiedot ja palvelut.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: fi
sourceHash: "18f994c9e44e7db7"
---

# Kehitysympäristöt, jotka käynnistyvät sekunneissa

Testausympäristöt ajautuvat erilleen tuotannosta käsin tehtyjen muutosten, erilaisten versioiden ja vanhentuneiden tietojen takia. [Haarauma](/fi/docs/repositories) välttää tämän: se on säilön kopio, joka jakaa muuttumattomat tiedot lähteensä kanssa. Siksi ympäristö käynnistyy sekunneissa oikeista tiedoista ja oikeista palvelumäärittelyistä eikä vie juuri lainkaan lisää levytilaa ennen kuin se alkaa poiketa lähteestä.

> Tämä sivu kuvaa käyttötapauksen, ei asiakasesimerkkiä.

## Mitä haarauma antaa kehittäjälle

- **Tuotantoa vastaava ympäristö.** Haaraumassa on emosäilön tiedostot, tietokannat ja compose-määrittelyt haarautushetken tilassa.
- **Nopeus.** Haarauttaminen kestää suunnilleen saman ajan 1 Gt:n ja 100 Gt:n säilöllä. `--up` liittää ja käynnistää palvelut samalla kertaa.
- **Eristys.** Haaraumalla on oma Docker-daemon ja omat yksityiset osoitteet. Sen sisällä tehty työ ei voi vaikuttaa emosäilöön.
- **Pienet kustannukset.** Jaetut lohkot tallennetaan kerran, joten vain muutokset vievät tilaa.
- **Turvalliset tunnistetiedot.** [Säilön salaisuuksia](/fi/docs/repositories-secrets) ei kopioida haaraumiin, joten kehityskopio ei voi toimia ulkoisissa palveluissa tuotannon identiteetillä.

Säilön sisälle tiedostoihin kirjoitetut tunnistetiedot kopioituvat muiden tietojen mukana. Katso [Mitä Rediacc ei eristä](/fi/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Ympäristön luominen ja hävittäminen

1. Haarauta säilö ja käynnistä haarauma:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Lue välityspalvelimen reitit tulosteesta tai suorita `rdc machine status server-1 --containers`. Haarauman reitit ovat emosäilön aliverkkotunnuksen alla, esimerkiksi `api-fork-feature-x.my-app.server-1.example.com`.
3. Työskentele haaraumassa. `rdc repo diff my-app:feature-x` näyttää, mitkä tiedostot muuttuivat.
4. Poista haarauma, kun olet valmis:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Samat komennot toimivat skriptistä tai CI-työstä, koska `rdc` toimii komentoriviltä. Lisää valitsimen `--up` yhteyteen `--no-wait`, kun seuraava vaihe ei tarvitse palveluja valmiina.

## Säilyttämisen arvoisen tilan tallentaminen

Hyödylliseksi osoittuneen haarauman voi jäädyttää nimetyksi commitiksi ja ottaa myöhemmin uudelleen käyttöön. Katso [Gitin kaltainen haarautuminen](/fi/docs/repo-branching).

## Aiheeseen liittyvää

- [Säilöt](/fi/docs/repositories)
- [Gitin kaltainen haarautuminen](/fi/docs/repo-branching)
- [rdc repo diff](/fi/docs/repo-diff)
- [Aikamatkapalautus](/fi/docs/time-travel-recovery)
- [Riskittömät päivitykset](/fi/docs/risk-free-upgrades)
