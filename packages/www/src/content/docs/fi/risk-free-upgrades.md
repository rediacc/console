---
title: Riskittömät päivitykset
description: Testaa tietokannan päivitykset ilman riskiä välittömillä haaraumilla, ajastetuilla varmuuskopioilla ja ylennyksellä.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: fi
sourceHash: "723b6fe2c2aba9e6"
---

> **Testaa kaikki. Älä riskeeraa mitään. Päivitä luottavaisin mielin.**

Lyhyt huomautus: Rediaccilla ei vielä ole tuotantoasiakkaita. Tämä on käyttötapausesimerkki, joka näyttää, miten arkkitehtuuri käytännössä hoitaa tällaisen tilanteen, ei tapaustutkimus todellisesta käyttöönotosta. Tämän kokoinen tietokanta vaatii Enterprise-tilauksen, joka sallii sen: ilman sitä sovellus voi olla enintään 1 TB.

**Kriisitilanne:** Tietokannan päivityksen aikana tapahtui **odottamaton virhe**, joka esti sekä paluun vanhaan versioon että etenemisen uuteen. Asiakkaat eivät päässeet järjestelmiin, eivätkä yli 5000 työntekijää voineet tehdä töitä. Ainoa ulospääsy oli koko järjestelmän palautus, mikä vei insinööreiltä tuntikausia yrityksen toiminnan seistessä.

## Ongelma

Mehmet hallitsee tuotantotietokantoja, joiden katkoon hänen tiimillään ei ole varaa. Tänään hän päivittää **100 Tt:n PostgreSQL-tietokantaa versiosta 13 versioon 14**. Hänen suunnitelmansa:

1. **Ota varmuuskopio** → varmuuskopiointi kestää kuitenkin **useita päiviä** tietomäärän takia
2. **Tee päivitys viikonloppuna** → osastoille ilmoitetaan katkosta **lauantaina 01:00–05:00**

## Kriisin vaikutukset

* Päivityksen aikana tapahtuu **odottamaton virhe**
* Tietokanta **ei voi palata vanhaan versioon eikä edetä uuteen**
* Edes ulkoiset tukitiimit eivät pysty ratkaisemaan ongelmaa

**Vaikutukset:**
* Asiakkaat **eivät pääse maksu- ja tilausjärjestelmiin**
* Organisaation työntekijät (**yli 5000 henkeä**) eivät voi tehdä töitä
* **Maine kärsii** ja valitukset lisääntyvät

**Väliaikainen ratkaisu:**
* Viimeisin varmuuskopio ladataan **uudelle palvelimelle** → **laitteistokustannus kaksinkertaistuu**
* Torstain ja perjantain tiedot ovat **vain käytössä olevassa ympäristössä**, joten tietoja häviää
* Syntyy **kaksi eriversioista tietokantaa** → ristiriidat lisääntyvät

## Rediaccin ratkaisu

Näin tilanne muuttuu Rediaccilla:

![Riskittömät päivitykset](/img/risk-free-upgrades.svg)

### 1. **Välitön kloonaus**
* **100 Tt:n tietokannan klooni syntyy sekunneissa**
* Päivitystestit tehdään **vaikuttamatta käytössä olevaan järjestelmään**

### 2. **Ajastetut varmuuskopiot**
* Tunneittainen [varmuuskopiointistrategia](/fi/docs/backup-restore-schedules) säilyttää palautuspisteen jokaiselta tunnilta, ja jokainen ajo lähettää vain muuttuneet solut
* Harjoituksessa epäonnistunut vaihe toistetaan uudesta haaraumasta; varmuuskopiot ovat käytössä olevan järjestelmän palautuspisteitä, eivät kirjaa siitä, mikä vaihe epäonnistui

### 3. **Ylennys**
* Jos päivitys epäonnistuu haaraumassa, **se ei vaikuta käytössä olevaan ympäristöön**
* Jos se onnistuu, `rdc repo promote` vaihtaa haarauman tiedot käytössä olevan säilön identiteetin alle ja säilyttää vanhat tiedot varmuuskopiohaaraumana, joten kyseisen haarauman ylentäminen peruu muutoksen
* Ylennys pysäyttää molemmat säilöt vaihdon ajaksi, eivätkä käytössä olevan järjestelmän haarautuksen jälkeen tekemät kirjoitukset ole ylennetyissä tiedoissa, ellei päivitystä toisteta käytössä olevassa säilössä tai kirjoituksia jäädytetä ensin (`rdc repo freeze`)

## Lopputulos

**Ajan ja kustannusten säästö:**
* Täysi kopio harjoittelua varten syntyi **sekunneissa usean päivän varmuuskopioinnin sijaan**; 100 Tt:n ensimmäinen varmuuskopio kestää silti yhtä kauan kuin lähetys

**Riskitön päivitys:**
* Virheet löytyivät ensin haaraumasta, **ennen kuin käytössä olevaan järjestelmään koskettiin**

**Lyhyt, suunniteltu käyttökatko:**
* Ainoa katko on ylennyksen pysäytys ja vaihto viikonlopun huoltoikkunan sijaan
