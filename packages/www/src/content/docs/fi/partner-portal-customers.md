---
title: Kumppanin asiakkaat, kaupat ja tarjoukset
description: Miten kumppanit hallitsevat asiakkaita ja testilisenssejä, rekisteröivät kauppoja ja laativat asiakastarjouksia.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: fi
sourceHash: "8923f161751aa8d1"
---

# Kumppanin asiakkaat, kaupat ja tarjoukset

Nämä polun **/account/partner** alla olevat sivut kattavat kumppanin kaupallisen työn: asiakkaat, testilisenssit, rekisteröidyt kaupat ja tarjoukset.

## Asiakkaat

Sivu **/account/partner/customers** luettelee kumppanin hallinnoimat organisaatiot, ja niitä voi hakea yrityksen tai yhteyshenkilön mukaan. Kirjoitettu osoite ei luo tiliä eikä lähetä sähköpostia. Asiakas liittyy hyväksymällä linkin:

1. Valitse **Lisää asiakas** ja anna yrityksen nimi, yhteyshenkilön nimi ja halutessasi yhteyssähköposti. Sähköpostiosoite on vain muistiinpano.
2. Kopioi portaalin näyttämä linkki ja lähetä se asiakkaalle. Se toimii kerran, näytettyyn päivään asti.
3. Asiakas avaa linkin, kirjautuu sisään omalla tilillään ja hyväksyy. Vain asiakkaan organisaation omistaja voi hyväksyä.

Asiakas näkyy tämän jälkeen hyväksyneenä eikä enää odottavana. Kun asiakas odottaa, **Luo uusi linkki** poistaa vanhemmat linkit käytöstä, ja yhteyssähköpostin voi merkitä tai korjata. Asiakas kuuluu vain yhdelle kumppanille.

### Väärän hyväksynnän kumoaminen

Jos väärä tili hyväksyi, kumppanin ylläpitäjä avaa asiakkaan sivun ja valitsee **Väärä tili?**. Asiakas jää taas odottamaan, vanhat linkit lakkaavat toimimasta ja uuden linkin voi lähettää. Portaali ei salli tätä, kun asiakkaalla on voimassa oleva testilisenssi (mitätöi se ensin), annettu tarjous (arkistoi se ensin) tai käynnissä oleva maksullinen lisenssi (ota yhteyttä tukeen). Tuki hoitaa myös asiakkaan, joka liitettiin ennen asiakaslinkkien käyttöönottoa.

## Testilisenssit

Asiakkaan sivu **/account/partner/customers/:id** näyttää yhteystiedot ja testilisenssit. Alla olevat toiminnot vaativat, että asiakas on hyväksynyt.

- **Lähetä kirjautumislinkki** lähettää asiakkaalle kirjautumislinkin sähköpostilla.
- **Myönnä testilisenssi** on tarkoitettu asiakkaalle, joka harkitsee vakavasti Enterprise-pakettia. Lisenssi on voimassa valitun määrän päiviä, enintään sallitun enimmäisajan. Asiakasta kohti on yksi testilisenssi. Vahingossa myönnetyn voi mitätöidä 24 tunnin kuluessa ja myöntää uudelleen. Kumppanilla on raja sille, montako testilisenssiä voi olla käynnissä yhtä aikaa.
- Jokaisen lisenssin voi ladata, lähettää uudelleen sähköpostilla tai mitätöidä. Mitätöinti päättää asiakkaan käyttöoikeuden.

Asiakkaat näkevät testilisenssinsä Testilisenssit-välilehdellä, joka kuvataan sivulla [Tilaus ja lisensointi](/fi/docs/subscription-licensing).

## Kaupat

Kaupan rekisteröinti suojaa kumppanin katteen kyseisessä mahdollisuudessa 90 päiväksi, kun kauppa on hyväksytty. Sinä aikana vain yksi hyväksytty rekisteröinti voi varata asiakkaan, ja asiakas tunnistetaan yrityksen verkkotunnuksesta. Toisen rekisteröinnin voi silti lähettää. Portaali kertoo tällöin, että hyväksytty rekisteröinti on jo olemassa, eikä toista voida hyväksyä niin kauan kuin ensimmäinen on voimassa.

1. Avaa **/account/partner/deals/new**.
2. Valitse olemassa oleva asiakas tai anna uusi (yritys ja verkkotunnus).
3. Anna arvo ja valuutta, riittävän pitkällä tulevaisuudessa oleva arvioitu päättämispäivä sekä kuvaus. Uusimisia ei voi rekisteröidä uusina kauppoina.
4. Lähetä hyväksyttäväksi.

Luettelo osoitteessa **/account/partner/deals** näyttää numeron, asiakkaan, arvon, tilan ja suoja-ajan, ja sitä voi suodattaa tilan mukaan. Kaupan sivu **/account/partner/deals/:id** näyttää kuvauksen, tilan aikajanan, suoja-ajan ja liitetyt tarjoukset. Kun kauppa on hyväksytty ja suoja-aika on voimassa, rekisteröidyn kaupan alennus koskee liitettyjä tarjouksia. **Merkitse voitetuksi** ja **Merkitse hävityksi** toimivat vain suoja-ajan ollessa voimassa.

## Tarjoukset

Sivu **/account/partner/offers** luettelee asiakasehdotukset sekä niiden tarjousnumeron, tilan ja viimeisimmän päivityksen. **Uusi tarjous** kysyy nimen ja asiakkaan. Rivin voi avata, monistaa, arkistoida, kun tarjous on annettu, tai poistaa, kun se on luonnos.

Tarjoustyökalussa osoitteessa **/account/partner/offers/:id** on osiot **Perustiedot**, **Kapasiteetti** ja **Ominaisuuksien karsinta**, yksi osio jokaiselle palvelulle (koulutus, tuki, siirto, palautus ja tietoturva), **Sisältyvät palvelut** ja **Alennus**, ja `/account/partner/offers/:id/:section` avaa yhden niistä. Muutokset tallentuvat automaattisesti, ja rekisteröity kauppa liitetään osiossa **Alennus**. **Anna tarjous** tallentaa tarjouksen sisällön lopulliseksi, antaa tarjousnumeron ja muuttaa tarjouksen vain luettavaksi.

Ehdotus osoitteessa **/account/partner/offers/:id/proposal** on asiakkaalle näytettävä näkymä. **Lataa PDF** tuottaa lähetettävän asiakirjan.

## Sisältyvät palvelut

Suuri kauppa tuo mukanaan lisäpalveluja veloituksetta: tietoturvapaketin, lisää paikkoja julkiseen ryhmäkoulutukseen ja suurimmissa kaupoissa 24/7-tuen. Tarjoustyökalun **Sisältyvät palvelut** -osio näyttää, mitkä niistä kauppaan kuuluvat ja mitä puuttuu seuraavaan. Rediacc-tiimin palvelut alkavat päivänä, joka mainitaan allekirjoitetussa sopimuksessa.

- Ne tulevat mukaan itsestään. Ehdotus nimeää jokaisen ja sen listahinnan sekä kertoo, kuka sen toimittaa.
- Kynnysarvoon lasketaan kaupan listahinta koko sopimuskaudelta. Kumppanin oma alennus ei muuta sitä.
- Rediacc maksaa ne ja toimittaa ne. Kumppani ei maksa niistä mitään eikä ansaitse niistä mitään.
- Suurempi paketti, joka sisältää mukaan kuuluvan paketin, maksaa vain erotuksen. Kumppani ostaa erotuksen tavanomaisella ostohinnallaan.

Kumppani, jolla on voimassa oleva sertifikaatti, voi toimittaa tietoturvapaketin tai koulutuspaikat Rediaccin puolesta kiinteää palkkiota vastaan:

1. Anna tarjous, avaa **Sisältyvät palvelut** -osio ja valitse **Pyydä saada toimittaa**. Molemmat osapuolet sopivat jokaisesta tilauksesta erikseen. Myös Rediacc voi pyytää kumppania. Tällainen pyyntö näkyy **Tarjoukset**-sivulla.
2. Kun molemmat osapuolet ovat sopineet, ehdotuksessa kumppani nimetään toimittajaksi Rediaccin puolesta. Kumppani toimittaa palvelun 90 päivän kuluessa tilauksesta.
3. Kun asiakas on vahvistanut toimituksen, kumppani lähettää laskunsa ja kirjaa sen numeron **Tarjoukset**-sivulle. Rediacc maksaa 30 päivän kuluessa.

## Aiheeseen liittyvää

- [Kumppaniportaali](/fi/docs/partner-portal)
- [Kumppanien hallinta](/fi/docs/admin-portal-partners)
