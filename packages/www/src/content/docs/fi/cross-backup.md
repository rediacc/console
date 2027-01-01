---
title: Ristiinvarmuuskopiointi
description: "Varmuuskopiosi pettää samalla hetkellä kuin sen kone. Rediacc replikoi tilannevedokset erilliselle koneelle, jotta yksi levyrikko ei vie kaikkea mukanaan."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: fi
sourceHash: "f117f85c835ef55c"
---

> **Säilyvätkö tietosi, kun katastrofi iskee? Pidä kopio toisella koneella.**

**Huomautus:** Tämä on **käyttötapausesimerkki**, joka näyttää, miten Rediacc voi ratkaista tämän ongelman. Skenaariot ovat mahdollisia käyttökohteita, eivät toteutuneita asiakastapauksia.

**Kriisitilanne:** Asiakkaan puhelu paljastaa katkon: **levyrikko**. Etävarmuuskopiopalvelimen viimeisin varmuuskopio oli **3 viikkoa vanha**. Viikkojen data on poissa.

## Ongelma

Ainoan varmuuskopion pitäminen samalla koneella kuin suojattava data ei ole strategia. Yksi tapahtuma voi tuhota molemmat:
* Laitteistoviat
* Kyberhyökkäykset
* Fyysiset katastrofit, kuten sota, maanjäristys, tulipalo ja tulva
* Virhe, joka tyhjentää koko koneen

**Ratkaisun etsintä:**
* Päätetään varmuuskopioida 20 Tt dataa **etäpalvelimelle**
* Täysi kopio perinteisillä menetelmillä kestää kuitenkin **2 viikkoa** ja tukkii yhteyden

## Kriisin vaikutukset

Asiakkaan puhelun jälkeen:
* Huomataan, että **palvelut eivät toimi**
* Havaitaan **levyrikko**
* Etävarmuuskopiopalvelinta tarkistettaessa selviää, että **viimeisin varmuuskopio on otettu 3 viikkoa sitten**

**Seuraukset:**
* Levyn manuaaliset palautusyritykset **epäonnistuvat**
* Kolmen viikon datan menetyksen vuoksi **asiakassopimuksia irtisanotaan**
* Organisaation **maine kärsii vakavasti**

## Rediaccin ratkaisu

![Ristiinvarmuuskopiointi](/img/cross-backup.svg)

### 1. **Ensimmäinen varmuuskopio**
* Kun 20 Tt dataa siirretään ensimmäisen kerran etäpalvelimelle, se kestää 2 viikkoa

### 2. **Tunneittaiset ristiinvarmuuskopiot**
* Toisella koneella oleva kopio saatetaan **ajan tasalle** joka tunti, mutta **vain muuttunut data** siirretään

### 3. **Valmistautuminen katastrofitilanteisiin**
* Data voidaan varmuuskopioida jopa **toisella mantereella** oleville palvelimille
* Jos pääkone kaatuu, viimeisimmän tunneittaisen ajon kopion voi käynnistää toisella koneella

## Lopputulos

**Ajansäästö:**
* Ensimmäisen siirron jälkeen jokainen ajo lähettää **vain muuttuneen datan**, ei 20 Tt:a uudelleen
* Vikatilanteessa voidaan menettää viimeisen ajon jälkeiset muutokset, **enintään 1 tunnin ajalta**, kun ajot valmistuvat ajallaan

**Kustannussäästö:**
* Jokainen tunneittainen ajo käyttää vain sen verran kaistaa kuin sen muutokset vaativat

**Liiketoiminnan jatkuvuus:**
* Jos pääpalvelin kaatuu, kopio käynnistetään toisella palvelimella. Siihen kuluva aika riippuu sovelluksesta
