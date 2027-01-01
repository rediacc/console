---
title: "Tilaus ja lisensointi"
description: "Miten paketit, koneet ja säilölisenssit liittyvät toisiinsa ja miten lisensointi tarkistetaan ja päivitetään CLI:llä."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: fi
sourceHash: "bbce4734116655b2"
---

# Tilaus ja lisensointi

Lisensointi ratkaisee, kuinka monta konetta jatkuva tilaus kattaa ja voiko säilön luoda tai varmuuskopioida tai sen kokoa muuttaa. Siihen osallistuu kolme osaa. Tilipalvelin allekirjoittaa lisenssit ja seuraa käyttöä. Työaseman `rdc` pyytää lisenssejä ja asentaa ne koneille SSH:n yli. Jokaisen koneen Rediacc-agentti tarkistaa asennetun lisenssin paikallisesti ottamatta yhteyttä tilipalvelimeen.

## Kahdenlaisia rajoja

- **Lisenssit** kattavat koneet: yksi lisenssi kattaa enintään 5 konetta yhtä aikaa. Uusi kone on maksuton ensimmäiset 7 päivää. Katso [Koneet ja klusterit](/fi/docs/subscription-licensing-slots).
- **Säilölisenssit** ovat allekirjoitettuja tiedostoja, jotka valtuuttavat yhden säilön yhdellä koneella. Niissä on paketin rajat ja vanhenemisaika. Katso [Mitä kukin toiminto vaatii](/fi/docs/subscription-licensing-operations).

Paketin rajat tulevat yhdestä taulukosta yhteisessä koodipaketissa, ja testi pitää [hinnastosivun](/fi/pricing) lisenssi- ja tiimikentät saman taulukon mukaisina. Enterprise-pakettia myy sertifioitu kumppani asiakkaan maassa tai Rediacc suoraan.

| Paketti | Lisenssit | Koneet | Säilön koko (Gt) | Pystytykset kuukaudessa | Käyttäjät | Säilöt | Suorittimet konetta kohden |
|---|---|---|---|---|---|---|---|
| Maksuton lisenssi | 1 | Rajaton määrä | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1–{{limit:PROFESSIONAL.floatingMax}} | 5 lisenssiä kohden | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} lisenssiä kohti | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1–{{limit:BUSINESS.floatingMax}} | 5 lisenssiä kohden | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} lisenssiä kohti | Ei rajaa | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | vähintään {{limit:ENTERPRISE.floatingMin}} | 5 lisenssiä kohden | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} lisenssiä kohti | Ei rajaa | Ei rajaa | Ei rajaa |

Enterprise-paketin säilön koko ja kuukausittaiset pystytykset ovat oletusarvoja, joita Enterprise-tarjouksessa voidaan nostaa. Hinnat ovat [hinnastosivulla](/fi/pricing).

## Miten säilökomento lisensoidaan

1. Kirjaudu sisään komennolla `rdc auth login`.
2. Aja säilökomento, kuten `rdc repo create` tai `rdc repo up`.
3. Jos tarvittava lisenssi puuttuu tai on vanhentunut, `rdc` pyytää uuden tilipalvelimelta.
4. `rdc` kirjoittaa allekirjoitetun lisenssin koneelle, joka tarkistaa sen paikallisesti ennen kuin toiminto jatkuu.

Kun ensimmäinen lisensoitu toiminto ei löydä lisenssiä, se aloittaa vuorovaikutteisessa päätteessä valtuutuksen: CLI tulostaa URL-osoitteen, yrittää avata selaimen ja yrittää hyväksynnän jälkeen kerran uudelleen. Ei-vuorovaikutteiset ympäristöt eivät koskaan odota selainta. Ne tarvitsevat sen sijaan käyttöalueilla rajatun tunnuksen:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Voit myös asettaa ympäristömuuttujat `REDIACC_TOKEN` ja `REDIACC_ACCOUNT_SERVER`. Rajaa tunnuksen käyttöalueet niihin toimintoihin, joita automaatio tarvitsee. Työaseman ja palvelimen työnjako kuvataan sivulla [CLI ja palvelinagentti](/fi/docs/cli-and-server-agent).

<a id="license-check"></a>

## Mitä lisenssitarkistus lähettää

`rdc` pyytää tilipalvelimelta lisenssin, kun sovellus luodaan, kopioidaan, siirretään tai palautetaan. Kone uusii sen itse noin 30 päivän välein, kopion kohdalla noin 4 päivän välein. Ilman tiliä saatava lisenssi uusitaan 48 tunnin välein. Käynnissä olevat sovellukset eivät koskaan tarvitse tätä yhteyttä.

| Lähetetään | Tarkoitus | Säilytys |
|---|---|---|
| Konekoodi: tiiviste laitteistotunnuksesta, järjestelmätunnuksesta ja verkkokorttien osoitteista | Sitoa lisenssi koneeseen ja laskea koneet | 13 kuukautta viimeisestä käytöstä |
| Suorittimien määrä | Tarkistaa paketin sallima koneen koko | 400 päivää |
| Sovelluksen ja sen alkuperäisen tunnukset, onko se alkuperäinen vai kopio, ja pyydetty koko | Myöntää oikea lisenssi | Lisenssihistoriassa 13 kuukautta sovelluksen viimeisen lisenssin jälkeen, tai yhtä kauan kuin historia, jos sovellukselle ei ole kirjattu organisaatiota. Muut 400 päivää |
| Sovelluksen tunnus, tallennettuna sen organisaation kanssa, jolle se kuuluu | Palauttaa asiakkaan omat tiedot milloin tahansa ja suojautua väärinkäytöltä | Niin kauan kuin tili on olemassa, sen jälkeen tunnuksen tarkistussumma ilman tiliä 24 kuukautta. Maksuttomalla lisenssillä tunnuksella ei ole päättymispäivää: yksi tällainen lisenssi sovellusta kohden |
| Tallennustilan tunnus | Sitoa lisenssi siihen | 400 päivää |
| Sovelluksista, jotka eivät ole yksi salattu levy, kuten Kubernetes: tallennustilan tyyppi, koko, muutosaika ja käyttöoikeudet. Muuten salatun levyn tunnus | Havaita muualla käytetty lisenssi | Ei säilytetä |
| Sisään kirjautunut tili | Tietää, kuka pyysi | 400 päivää |
| Onko työ uusi vai palautus, ja minkä sovelluksen | Palautus ei koskaan odota | Ei säilytetä |
| Ajetaanko `rdc` tekoälyagentin puolesta | Kone kirjataan agentin koneeksi | Niin kauan kuin kone |
| Uusimisessa nykyinen lisenssi tai sen päivämäärät | Todistaa uusiminen ja ohittaa lisenssit, joiden uusiminen ei vielä ole ajankohtaista | Ei säilytetä |
| `rdc`:n versio | Hylätä liian vanhat versiot | Ei säilytetä. Maksuttomalla lisenssillä 3 vuotta yhdessä hyväksynnän kanssa |
| Vain maksuttomalla lisenssillä käyttöehtojen hyväksyntä ja vakuutus suljetuista maista | Näyttö | Hyväksyntä 3 vuotta, vakuutus 5 vuotta sen vuoden lopusta, jona se annettiin |

IP-osoitetta ei tallenneta lisenssin yhteyteen. Maksuttomalla lisenssillä siitä säilytetään avaimellinen tiiviste 72 tuntia. Osoitteen maa ratkaisee, onko uusi lisenssi siellä mahdollinen. Säilytämme tuon maan yhtä kauan kuin vakuutuksen. Katso [Suljetut maat](/fi/docs/installation#closed-countries).

Lisenssipyyntö ei sisällä koneiden ja sovellusten nimiä eikä tiedostojen sisältöä. Tästä erillään `rdc` kirjaa organisaation [tapahtumalokiin](/fi/docs/account-security-activity) koneen ja sovelluksen nimet, komennon, sen tuloksen ja virhetekstin. Niitä säilytetään kolme kuukautta. Jos käytössä on [oma tilipalvelin](/fi/docs/on-premise), koneet ovat yhteydessä vain siihen.

## Miten maksulliset paketit alkavat, uusiutuvat ja päättyvät

Maksulliset paketit alkavat heti ja laskutetaan. Maksuaika on 14 päivää. Jos lasku on vielä noin 7 päivää eräpäivän jälkeen maksamatta, tili palaa siihen pakettiin, joka oli jo maksettu, tai muuten maksuttomaan pakettiin. Jos yritys tilaa tiliportaalissa vuoden eikä ole koskaan maksanut meille laskua, sen ensimmäinen lisenssi saa aluksi aikaisemman päättymispäivän, joka näkyy tilaussivulla. Maksu antaa sille koko ajan ensimmäisestä päivästä alkaen. Maksullisella paketilla ei ole kokeilujaksoa. Sertifioitu Rediacc-kumppani voi myöntää testilisenssin asiakkaalle, joka harkitsee vakavasti Enterprise-pakettia: enintään 30 päiväksi enintään 10 koneelle, kerran asiakasta kohden.

Kuukausipaketti uusiutuu laskulla. Seuraavan kuukauden lasku tulee 14 päivää ennen maksetun kuukauden päättymistä ja erääntyy sen viimeisenä päivänä. Omistajat ja ylläpitäjät saavat muistutuksia sähköpostitse. Eräpäivästä alkaen myös portaali näyttää heille, mitä on vielä maksamatta, pankkitiedot ja päivän, jona paketti muuttuisi.

Myös yrityksen vuosipaketti uusiutuu laskulla. Sähköpostiviesti 60 päivää etukäteen ilmoittaa seuraavan vuoden hinnan. Lasku tulee 30 päivää ennen maksetun vuoden päättymistä ja erääntyy sen viimeisenä päivänä. Yksityishenkilön vuosipaketti päättyy vuoden kuluttua: sähköpostiviesti tulee noin kuukautta aiemmin, ja saman paketin voi siitä lähtien tilata uudelleen menettämättä maksettuja päiviä.

Kun käyttöehdot muuttuvat, maksullinen paketti jatkuu hyväksytyllä versiolla maksetun kauden loppuun. Seuraava kausi laskutetaan, kun omistaja tai ylläpitäjä on hyväksynyt uuden version.

Free-paketti (rekisteröity maksuton tili) on jokaisen uuden tilin lähtökohta ja pysyvä vähimmäistaso. Tili palaa siihen, kun maksullinen jatkuva tilaus päättyy irtisanomiseen tai maksamattomaan laskuun. Käynnissä olevat säilöt toimivat edelleen tilauksen päätyttyä. Mikä pysähtyy ja milloin, kerrotaan sivulla [Mitä kukin toiminto vaatii](/fi/docs/subscription-licensing-operations).

Edge- ja Stable-kanavilla on sama tili, samat paketit ja samat rajat. Katso [Julkaisukanavat](/fi/docs/release-channels).

## Tilaukset, hinnat ja arvonlisävero

Tilaussivulla kysytään, kuka tilaa: yritys, julkisyhteisö tai muu organisaatio vai yksityishenkilö. Tilauspainikkeen yläpuolella se näyttää paketin, lisenssien määrän, laskutuskauden, hinnan, arvonlisäveron sekä sen, milloin paketti uusiutuu tai päättyy. Laskutusmaa määrää valuutan: euro Euroopan unionissa, Islannissa, Liechtensteinissa, Norjassa, Sveitsissä, Yhdistyneessä kuningaskunnassa, Andorrassa, Monacossa, San Marinossa ja Vatikaanissa, muualla Yhdysvaltain dollari. Jos maassa on useampi kuin yksi valuutta, tilaussivu ja valikko **Sijainti ja kieli** antavat valita. Hinta tulee silloin kyseisen valuutan hinnastosta ja arvonlisävero laskutusmaan mukaan. Maksettu kausi säilyttää valuuttansa. Laskut maksetaan tilisiirrolla.

| Kuka tilaa | Näytettävä hinta | Arvonlisävero laskulla |
|---|---|---|
| Yritys toisessa EU-maassa, arvonlisäverotunniste vahvistettu | Ilman arvonlisäveroa | Ei ole, yritys ilmoittaa sen itse (käännetty verovelvollisuus) |
| Yritys EU:n ulkopuolella | Ilman arvonlisäveroa | Ei ole, ellei maan tai osavaltion laki vaadi siellä veroa; näytetään ennen tilausta |
| Muu yritys | Ilman arvonlisäveroa | Lisätään ja näytetään ennen tilausta |
| Yksityishenkilö EU:ssa | Kokonaishinta arvonlisäveroineen | Sisältyy ja näytetään laskulla |
| Yksityishenkilö EU:n ulkopuolella | Kokonaishinta | Kyseisen maan vero, jos sellainen peritään, ja näytetään laskulla |

Yksityisasiakkaat voivat tilata Professional- ja Business-paketin kuukaudeksi tai vuodeksi kerrallaan. Sivu [Missä Rediacc on saatavilla](/fi/availability) näyttää maittain, mitä yritykset ja yksityisasiakkaat voivat tilata ja miksi jokin ei ole vielä mahdollista. Enterprise, tarjoukset, tekoälykrediitit, Maintenance Policy -säännöt ja maksulliset palvelut ovat vain yrityksille ja muille organisaatioille. [Hinnastosivu](/fi/pricing) näyttää kohdassa **Yksityinen (sis. ALV)** kunkin EU-maan kokonaishinnan. Yritysten hinnat ovat samalla sivulla ilman arvonlisäveroa.

Lisälisenssit ja siirtyminen Professional-paketista Business-pakettiin tulevat voimaan heti. Vain maksetun kauden jäljellä olevien päivien erotus laskutetaan, ja kauden päättymispäivä pysyy samana. Jos tämä lasku jää maksamatta, vain muutos perutaan ja maksullinen paketti jatkuu. Siirtyminen kuukausilaskutuksesta vuosilaskutukseen aloittaa uuden kauden, ja maksetun kuukauden käyttämättömät päivät vähennetään uudesta laskusta. Lisenssien määrän voi vähentää seuraavasta kaudesta alkaen tuen kautta.

## Irtisanominen ja peruuttaminen

Maksullisen paketin voi irtisanoa milloin tahansa. Se jatkuu jo maksetun kauden loppuun, eikä uutta laskua kirjoiteta. Tapoja on kolme:

1. Omistaja irtisanoo portaalin tilaussivulla (**/account/subscription**). Viimeiseen päivään asti irtisanomisen voi perua siellä.
2. Sivu [Irtisano sopimukset tästä](/fi/cancel-contract) toimii kirjautumatta. Jokainen verkkosivuston sivu linkittää siihen alareunassa.
3. Sähköpostiviesti osoitteeseen [contact@rediacc.com](mailto:contact@rediacc.com).

Portaalista ja sivulta lähtee heti sähköpostiin vahvistus vastaanotosta, päivämäärä ja kellonaika mukaan lukien. Kun ilmoitus on annettu sivulla, myös tilin omistaja saa sähköpostiviestin, jossa on ilmoituksen toteuttava painike. Jos painiketta ei käytetä, asian hoitaa ihminen, ja ilmoitus katsotaan tehdyksi sen saapumishetkellä.

Yksityishenkilö voi lisäksi peruuttaa tilauksen 14 päivän kuluessa syytä ilmoittamatta portaalissa tai sivulla [Peruuta sopimus](/fi/withdraw-contract). Maksetut rahat palautetaan tilisiirrolla 14 päivän kuluessa. Käyttöpäivistä veloitetaan vain, jos asiakas pyysi tilatessaan aloittamista ennen näiden 14 päivän päättymistä. Peruuttamisen jälkeen tilillä on se paketti, joka sillä oli ennen tilausta. Saman henkilön seuraava paketti alkaa, kun sen maksu on saapunut.

## Tarkista ja päivitä lisenssit

Näytä tilauksen tila tai yhden koneen tila:

```bash
rdc plan status
rdc plan status -m <machine>
```

Päivitä yhden säilön lisenssi koneella:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

`--repo`-viittauksen kohteen on löydyttävä paikallisesta `rdc`-konfiguraatiosta. Jos säilö löytyy koneelta mutta puuttuu konfiguraatiosta, se ilmoitetaan virheenä. Asennetun lisenssin tiedot, mukaan lukien uusimisen tilan, näet komennolla `rdc machine status <machine> --licenses`.

## Testilisenssit

Tilin asetusten välilehti Testilisenssit (**/account/eval-licenses**) luettelee organisaatiolle myönnetyt testilisenssit, jotka on yleensä myöntänyt soveltuvuuskokeilua (proof of concept) vetävä Rediacc-kumppani. Jokaisella rivillä näkyvät lisenssityyppi, myöntämispäivä, vanhenemispäivä ja jäljellä olevat päivät sekä tila. **Lataa** tallentaa voimassa olevan testilisenssin lisenssitiedoston, ja se on poissa käytöstä vanhenemisen jälkeen. Kun lisenssi vanhenee, käyttö päättyy siihen. Sähköposti-ilmoitukset noudattavat testilisenssin vanhenemista koskevaa asetusta, katso [Portaalin ilmoitukset ja sähköposti-ilmoitukset](/fi/docs/portal-notifications).

## Suosittele ja ansaitse

Kun ohjelma on avoinna, yritysasiakkaat löytävät portaalista sivun **/account/refer**. Siellä on henkilökohtainen linkki ja lyhyt jaettava teksti. Sivu nimeää palkinnon, joka on alennus laskusta tai lisää säilöjä, ja myös ystävä voi saada palkinnon. Sivun säännöt kertovat, milloin palkinto tulee ja onko sillä ylärajaa. Palkintoa ei saa asiakkaan omista tileistä tai yrityksestä eikä ystävästä, jonka Rediacc-kumppani on tuonut. Uuden ystävän voi ensin tarkistaa ihminen.

Laskusta vähennettävä raha toimii kahdella tavalla. Ystävälle se on alennus, joka pienentää hintaa ennen arvonlisäveroa. Linkin jakaneelle asiakkaalle se on palkinto: arvonlisävero lasketaan täydestä hinnasta, ja palkinto vähennetään loppusummasta. Se näkyy laskulla loppusumman alla. Palkinto on määritelty Yhdysvaltain dollareina. Euromääräisellä laskulla sama arvo näkyy euroina, eurohinnaston kurssilla. Jos lasku on palkintoa pienempi, ylimenevä osa menetetään.

Asiakas, joka kuuli Rediaccista kumppanilta, voi syöttää kumppanikoodin tilaussivulla. Siellä näytettävä aika lasketaan yrityksen ensimmäisestä rekisteröitymisestä, ei jokaisen tilin kohdalla erikseen. Se ei ole alennuskoodi.

## Aiheeseen liittyvää

- [Koneet ja klusterit](/fi/docs/subscription-licensing-slots)
- [Mitä kukin toiminto vaatii](/fi/docs/subscription-licensing-operations)
- [Lisenssien uusiminen koneilla](/fi/docs/subscription-licensing-renewal)
- [Lisenssiketju ja delegointi](/fi/docs/license-chain)
- [On-premise-asennus](/fi/docs/on-premise)
