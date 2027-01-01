---
title: "Julkaisukanavat"
description: "Miten Edge ja Stable eroavat toisistaan ja kumpaa kanavaa kannattaa käyttää."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: fi
sourceHash: "ae269d80d87b7991"
---

Rediacc toimittaa CLI-päivitykset kahta kanavaa pitkin, **Stable** ja **Edge**. Molemmat yhdistyvät samaan tuotteeseen, joten tili, sen paketti ja sen rajat ovat kummassakin samat. Kanavat eroavat vain siinä, kuinka nopeasti julkaisu päätyy asennukseen.

## Vertaa kanavia

| | Stable | Edge |
|---|---|---|
| **Julkaisutahti** | 7 päivän koeajan jälkeen Edgessä | Jokainen main-haaraan yhdistetty muutos |
| **Sopii parhaiten** | Tuotanto ja maksulliset työkuormat | Varhainen käyttö ja arviointi |
| **Haittapuoli** | Uusimmat ominaisuudet saapuvat enintään 7 päivää myöhemmin | Uudempaa, vähemmän testattua koodia |
| **Paketit, rajat, tili ja data** | Samat | Samat |

Edge on oletus: asennusskriptit ja `rdc update` käyttävät sitä, ellei kanavaa ole valittu tai jo tallennettu konfiguraatioon. Valitse Stable-kanava tuotantoon ja maksullisiin työkuormiin. Kriittiset pikakorjaukset voidaan julkaista Stable-kanavaan odottamatta koeajan päättymistä.

## Miten julkaisu siirtyy kanavalta toiselle

1. Jokainen main-haaraan yhdistetty muutos julkaistaan heti Edge-kanavaan.
2. Kun julkaisu on ollut Edgessä 7 päivää, se siirretään Stable-kanavaan.
3. Kriittinen pikakorjaus voi mennä molempiin kanaviin yhtä aikaa.

Stable on siis enintään 7 päivää Edgen jäljessä, ja koeaika paljastaa regressiot ennen kuin ne pääsevät Stable-kanavaan.

## Yksi tuote, kaksi kanavaa

Tili on omalla data-alueellaan (`eu.rediacc.cloud`, `us.rediacc.cloud` tai `asia.rediacc.cloud`) käytetystä kanavasta riippumatta. Kanavan vaihtaminen ei koskaan vaikuta tiliin, sen dataan tai tilaukseen. Katso [Data-alueet](/fi/docs/data-regions).

## Vaihda kanavaa

CLI käyttää asennuksessa valittua kanavaa. Kanavakohtaiset asennuskomennot, paketinhallinnan määritys ja Docker-tagit ovat sivulla [Asennus](/fi/docs/installation). Asennetun CLI:n kanavan vaihtaminen:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Versiokäytäntö

Asennuksen pääylläpitäjä määrittää osoitteessa **/account/admin/version-policy**, mitkä ovat vanhimmat asiakasohjelman versiot, jotka palvelu hyväksyy. Näin julkaisun voi poistaa käytöstä odottamatta, että jokainen asennus on päivitetty. Jokaisella asiakasohjelman tyypillä (CLI, työpöytä ja verkko) on oma rivinsä.

1. Kohdan **Add policy for:** vieressä on **Add** ja asiakasohjelman tyypin nimi. Se avaa uuden rivin tyypille, jolla sitä ei vielä ole.
2. **Edit**-toiminnolla asetetaan **Min Version**, jota vanhemman asiakasohjelman palvelu hylkää, ja **Warn Version**, jota vanhempaa asiakasohjelmaa kehotetaan päivittämään.
3. **Save**, tai uudella rivillä **Add**, tallentaa muutoksen sekä ajankohdan ja sen tehneen ylläpitäjän.

## Aiheeseen liittyvää

- [Asennus](/fi/docs/installation)
- [Data-alueet](/fi/docs/data-regions)
