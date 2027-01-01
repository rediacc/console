---
title: Konfiguraatiovaraston turvallisuus
description: "Voiko Rediacc lukea tallennettuja salasanoja ja avaimia? Mitä konfiguraatiovarasto suojaa, mitä se ei voi suojata ja miten yleiset virheet korjataan."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: fi
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Konfiguraatiovaraston turvallisuus

Rediacc ei voi lukea tallennetusta konfiguraatiosta salasanoja, avaimia eikä muita arvoja, koska sen palvelimella ei ole avainta, joka avaisi konfiguraation. Rediaccin ylläpitämässä komentopalvelussa suoritettava komento tai keskustelu on eri asia: palvelu avaa tarvitsemansa osat työmuistiinsa rajoitetuksi ajaksi ([mitä se avaa ja kuinka pitkäksi aikaa](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Konfiguraatiovarasto on rakennettu niin, että palvelimelle tallennettujen tietojen murtaminen ei paljasta konfiguraatiota. Muutettua verkkosovellusta tarjoava palvelin on eri tapaus. Tällä sivulla kerrotaan, mitä suojataan, mitä mikään rakenne ei voi estää ja miten yleiset virheet ratkaistaan.

## Mitä suojataan

Tallennetut konfiguraatiot pysyvät luottamuksellisina, vaikka palvelin murrettaisiin: sillä ei ole organisaation avainta, avaussalaisuutta eikä yksityistä avainta. Jokainen konfiguraatio on sidottu omaan varastoonsa, tiimiinsä ja versioonsa, joten palvelin ei voi vaihtaa tai muuttaa sitä niin, ettei sitä havaittaisi.

Oletuksena tiimit erotetaan toisistaan **palvelinpuolen pääsynvalvonnalla, ei kryptografisella eristyksellä**: yksi organisaation avain salaa kaikkien tiimien konfiguraatiot, ja palvelin valvoo, minkä tiimien konfiguraatioita jäsen saa lukea. [Tiimien eristyksessä](/fi/docs/config-storage#team-isolation) jokaisella tiimillä on oma avaimensa; organisaation siirtäminen siihen ei ole mahdollista tässä versiossa.

## Mitä mikään rakenne ei voi estää

Kehittäjätyökalut ihmisen omassa avatussa selaimessa, skripti, joka toimii sivulla konfiguraation ollessa avattuna, epäluotettavan palvelimen tarjoama haitallinen verkkosovellus ja selainlaajennukset, joilla on pääsy sivulle.

## Mitä palvelin voi tehdä ja mitä ei

| Palvelin voi | Palvelin ei voi |
|---|---|
| Nähdä konfiguraatioiden tunnisteet, tiimit, versionumerot, aikaleimat, blobien koot, kenttien määrät ja tyypit sekä asiakkaiden IP-osoitteet | Nähdä koneiden, säilöjen tai tallennustilojen nimiä (ne on sokkoutettu) eikä yhtään konfiguraation arvoa |
| Nähdä konfiguraation sinetöityjen osien määrän (jokainen kone, säilö ja tekoälypalveluntarjoaja on oma osansa, samoin asetukset ja avaimet) ja siten nähdä, että osa on lisätty tai poistettu | Nähdä osan nimeä |
| Evätä, viivästää tai poistaa konfiguraatioita ja niiden historiaa | Tarjota yhden konfiguraation sisältöä toisen nimissä tai muokata sitä niin, ettei laite huomaisi |
| Tarjota vanhan version laitteelle, joka ei ole nähnyt uudempaa | Tarjota CLI:lle versiota, joka on vanhempi kuin sen jo näkemä |
| Piilottaa sinulta version tai säilyttää kopion versiosta, jonka olet poistanut | Esittää yhtä versiota toisena |

## Selaimessa

- Organisaation avain pysyy selaimen yhden taustatyöprosessin sisällä, eikä sitä voi viedä ulos. Yksi avaus riittää kaikille avoimille välilehdille.
- Salaisuudet näkyvät peitettyinä, ja yksi arvo kerrallaan paljastetaan 2 minuutiksi.
- Konfiguraatio lukittuu pyynnöstä, uloskirjautumisen yhteydessä tai jäsenen valitseman toimettomuusajan jälkeen (5 minuutista 4 tuntiin, oletuksena 30 minuuttia). Organisaatio voi rajata sen enimmäispituuden. Lukitus päättää myös komentoistunnot ja Dangerously allow -tilan.

## Muut suojaukset

- **Poistaminen vaatii tiedon.** Tallennetun arvon poistaminen edellyttää todistusta siitä, että arvo oli tiedossa, joten agentti, jolla on vain osittainen pääsy, ei voi poistaa kenttiä huomaamatta.
- **Vaihtuvat tunnukset.** Konfiguraatiotunnukset vaihtuvat jokaisella pyynnöllä, ne on sidottu ensimmäisen käytön IP-osoitteeseen, ja ne vanhenevat, kun niitä ei ole käytetty 7 päivään.
- **Sinetöity levossa.** Paikallisessa välimuistissa ja tunnustiedostoissa salaisuudet ovat vain salattuina käyttöjärjestelmän avainrenkaassa olevalla avaimella, joten kopioitu konfiguraatiotiedosto tai varmuuskopio ei paljasta niitä, kun sinetöinti on käytössä (`rdc config seal off` ja `REDIACC_SECRET_STORE=file` kytkevät sen pois; katso [Konfiguraatiovaraston rekisteröinti ja synkronointi](/fi/docs/config-storage-sync)).
- **Mitätöinti.** Kun jäsen poistetaan, hänen avaimensa ja tunnuksensa poistetaan heti. Jo noudetut tiedot jäävät hänen laitteelleen, ja seuraava avaimen vaihto estää hänen vanhaa avaintaan avaamasta myöhempiä versioita.

## Vianmääritys

| Virhe | Syy | Korjaus |
|---|---|---|
| PRF not supported | Pääsyavain ei pysty tuottamaan PRF-salaisuutta | Käytä sitä hyväksyntäavaimena ja avaa PRF:ää tukevalla palvelulla tai puhelimella QR-koodin kautta |
| X25519 not supported | Selain on liian vanha | Päivitä versioon Chrome 133+, Edge 133+, Firefox 130+ tai Safari 17+ |
| Already configured | Organisaatiolla on jo varasto | Hallinnoi sitä osoitteessa `/account/config-storage` |
| Token expired | Ei toimintaa 7 päivään tai verkko vaihtui | Suorita `rdc auth login` tai `rdc vault enable` |
| Config came back at an older version | Palvelin palautti vanhemman kopion kuin laite oli jo nähnyt | Yritä uudelleen ja ilmoita asiasta, jos se toistuu |
| Cannot remove last member | Varasto lukittuisi pysyvästi | Lisää ensin toinen jäsen |
| Approval refused | Komento muuttui hyväksynnän jälkeen tai hyväksyntä oli jo käytetty | Suorita komento uudelleen ja hyväksy se |

## Aiheeseen liittyvää

- [Konfiguraatiovarasto](/fi/docs/config-storage)
- [Turvallisuusmalli](/fi/docs/security-model)
- [Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor)
