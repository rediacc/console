---
title: Kumppaniportaali
description: Jälleenmyyjäkumppanien sivut, suositteluohjelma, myyntiedustajan alue, ansiot ja tulostaulukko.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: fi
sourceHash: "4b54a5a125460a9c"
---

# Kumppaniportaali

Kumppaniportaali on verkkoportaalin osa Rediaccin kumppaniohjelman jäsenille, osoitteessa **/account/partner**. Siellä liitytään ohjelmaan, hankitaan sertifikaatit, hallitaan asiakkaita ja testilisenssejä, rekisteröidään kauppoja ja laaditaan tarjouksia. Jos kuulut sekä ohjelmaan että tavalliseen tiliin, valitset jommankumman kirjautuessasi ja voit vaihtaa sivupalkista. Ohjelman ulkopuolisella tilillä näkyy ilmoitus, että sivut vaativat kumppanin käyttöoikeuden. Asiakkaat, kaupat ja tarjoukset kuvataan sivulla [Kumppanin asiakkaat, kaupat ja tarjoukset](/fi/docs/partner-portal-customers).

Suositteluohjelmalla ja myyntiedustajan roolilla on omat sivunsa osoitteessa **/account/partner-program**. Ne kuvataan kohdasta [Liity suositteluohjelmaan](#join-the-referral-program) alkaen. Nämä sivut näkyvät, kun ohjelma on auki.

## Liity ohjelmaan

1. Avaa kutsuviestissä oleva linkki. Se vie osoitteeseen **/account/partner/invite/accept**.
2. Linkki liittää sinut kumppaniorganisaatioon ja vie portaaliin.

Jos linkistä puuttuu tunnus tai linkki on vanhentunut tai jo käytetty, näet selityksen. Kumppanin ylläpitäjä voi lähettää uuden kutsun. Tämä kutsu kuuluu jälleenmyyjäohjelmaan. Suositteluohjelmaan liitytään portaalin sisällä.

## Koontinäyttö, tiimi ja profiili

| Sivu | Polku | Käyttö |
|---|---|---|
| Koontinäyttö | `/account/partner` | Eteneminen tasoilla ja seuraavan tason vaatimukset, varoitus, kun sertifikaatit vanhenevat 30 päivän kuluessa, viimeisimmät kaupat, saavutukset ja harjoitusputki |
| Tiimi | `/account/partner/team` | Jäsenet ja avoimet kutsut. Kumppanin ylläpitäjät voivat käyttää toimintoja **Kutsu jäsen** (työsähköpostiin), **Poista** (jäsen) ja **Peruuta** (kutsu). Muut jäsenet näkevät vain luettelon |
| Julkinen profiili | `/account/partner/profile` | Esittely julkisessa Etsi kumppani -hakemistossa. Näkyminen on vapaaehtoista. Kentät ovat näyttönimi, kuvaus, logon URL, maat, kielet ja palvelut. **Tallenna esittely** tallentaa ne |
| Sopimus | `/account/partner/agreement` | Jälleenmyyjäsopimus englanniksi ja saksaksi: lue, allekirjoita ja lataa. Sivu näkyy, kun Rediacc on avannut sen. Vain organisaation omistaja tai ylläpitäjä voi allekirjoittaa, eikä mikään pysähdy, vaikka allekirjoitus puuttuu |

Ylläpitäjä hyväksyy jokaisen esittelyn, ja minkä tahansa julkisen kentän muuttaminen lähettää sen uudelleen hyväksyttäväksi. Vain kumppanin ylläpitäjä voi muokata.

## Sertifioidu

1. Avaa **/account/partner/study**. Kolme opintopolkua (myynti, tekninen ja klusterointi) koostuu peräkkäisistä moduuleista.
2. Avaa moduuli. Sen oppitunnissa on vuorovaikutteisia tehtäviä, ja **Merkitse valmiiksi** avautuu, kun jokaista tehtävää on kokeiltu.
3. Kun polun moduulit on suoritettu, **Suorita koe** on seuraava vaihe.
4. Avaa **/account/partner/exam/:track** ja valitse **Aloita koe**. Kokeessa on 20 kysymystä ja aikaa 30 minuuttia. **Lähetä koe** pisteyttää sen.
5. Vähintään 10 pistettä läpäisee kokeen ja antaa vakiosertifikaatin. Vähintään 17 pistettä antaa Pro-sertifikaatin. Hylätyn kokeen jälkeen tulosnäkymä suosittelee kerrattavia moduuleja.

Päivän harjoitus osoitteessa **/account/partner/drill** on viisi kysymystä päivässä ilman ajastinta. Väärästä vastauksesta ei ole haittaa, jokaiseen vastaukseen saa selityksen, ja yhteenvedossa näkyvät nykyinen ja pisin putki.

## Sertifikaatit

Sivu **/account/partner/certificates** luettelee sertifikaatit: numero, haltija, opintopolku, päivämäärät ja tila. **Lataa PDF** tallentaa sertifikaatin, ja **Kopioi tarkistuslinkki** antaa linkin, jonka kuka tahansa voi avata. Koontinäytön varoitukset perustuvat uusimispäiviin.

Julkinen sivu **/account/verify** tarkistaa sertifikaatin numeron, ja **/account/verify/:certificateNumber** avaa tuloksen suoraan. Kirjautumista ei tarvita. Sivu näyttää haltijan, opintopolun, ohjelman, tilan ja päivämäärät tai kertoo, että numeroa ei löytynyt.

## Myyntituki

Hakemisto **/account/partner/enablement** kokoaa keskeiset viestit ja oppaat: mikä Rediacc on, hissipuhe, keskeiset ominaisuudet, opas ensitapaamiseen, vastaväitteiden käsittely, kilpailuasemointi, ratkaisuvalitsin, tuote vastaan palvelut ja hinnoittelun selitys. Jokainen aihe avautuu osoitteessa **/account/partner/enablement/:slug**.

## Liity suositteluohjelmaan

Kun ohjelma on auki, organisaatio voi ryhtyä suosittelukumppaniksi osoitteessa **/account/partner-program/join**. Vain organisaation omistaja tai ylläpitäjä voi hakea. Sivu vie viiden vaiheen läpi:

1. **Maa**: missä yritys on rekisteröity ja mistä maasta käsin kumppanin työtä pääasiassa tehdään sekä se, toimiiko kumppani itsenäisenä yrittäjänä vai yhtiönä. Molempien maiden on oltava avoinna. Sivu kertoo, jos jompikumpi ei ole, eikä silloin tallenneta mitään. Jotkin maat vaativat vahvistuksen tai rekisterinumeron. Sivu näyttää, mitä kyseisessä maassa vaaditaan, ja vastauksista tulee osa sopimusta.
2. **Yritys**: nimi, verkkosivusto sekä arvonlisäverotunniste tai rekisteröintinumero.
3. **Mitä ansaitset**: palkkiotaulukko, bonus, yläraja ja säännöt yhdellä sivulla, voimassa olevine summineen.
4. **Säännöt**: viisi lyhyttä kysymystä, joita voi yrittää niin monta kertaa kuin tarvitaan.
5. **Sopimus**: nimi, tehtävänimike ja vahvistus allekirjoitusoikeudesta. Portaali voi ensin pyytää henkilöllisyyden vahvistamista.

Sopimuksella on englanninkielinen ja saksankielinen teksti, ja valitsin näyttää jommankumman. Molemmat allekirjoitetaan yhdessä, ja yksi PDF sisältää molemmat. Englanninkielinen teksti on ratkaiseva. Jos saksankielinen teksti on kumppanille edullisempi, kumppani voi vedota siihen. Allekirjoituksen vieressä on yksi kysymys, joka ei ole osa sopimusta: saako [tulostaulukko](#leaderboard-and-leaving-it) näyttää nimen. Mitään ei ole valittu etukäteen, ja allekirjoittaa voi kummallakin vastauksella, Kyllä tai Ei.

Hakemus voi jäädä odottamaan, esimerkiksi ihmisen tekemää tarkastusta, vapaata kumppanipaikkaa tai arvonlisäverotunnisteen tarkistusta. Sivu kertoo syyn ja seuraavan vaiheen. Hylätyssä hakemuksessa näkyy, mitä käsittelijä kirjoitti ja milloin uuden hakemuksen voi tehdä. Allekirjoituksen jälkeen tervetulosivu näyttää henkilökohtaisen linkin ja koodin ja tarjoaa allekirjoitetun sopimuksen. Kumppani, jonka sopimus on päättynyt, voi liittyä uudelleen etusivulta. Tarkistukset tehdään uudelleen, ja jos Rediacc päätti aiemman sopimuksen tai sen historia vaatii tarkastelua, ihminen päättää asiasta ensin.

## Suosittelijan etusivu ja linkki

Sivu **/account/partner-program** on suosittelukumppanin etusivu. Se näyttää henkilökohtaisen linkin ja koodin kopiointipainikkeineen sekä valmiin viestin, jossa sanotaan avoimesti, että lähettäjälle maksetaan. Kumppani kertoo tämän aina, kun jakaa linkin tai koodin, eikä lähetä pyytämättömiä sähköposteja tai soita pyytämättömiä puheluita. Vain organisaation omistaja tai ylläpitäjä näkee tämän sivun. Palkkiot sekä irtisanomis- ja maksusäännöt tulevat allekirjoitetusta sopimusversiosta, joten uudet summat tulevat kumppanille voimaan vain uuden allekirjoituksen kautta. Ilmoituspalkki pyytää tätä allekirjoitusta, ja allekirjoitetut kappaleet voi ladata täältä.

Yritys lasketaan, kun se rekisteröityy linkin kautta tai syöttää koodin tilaussivullaan. Koodi hyväksytään portaalin siinä näyttämän ajan kuluessa, laskettuna kyseisen yrityksen ensimmäisestä rekisteröitymisestä, ja vain ennen sen ensimmäistä maksua. Yritys lasketaan yhdeksi asiakkaaksi, vaikka sillä olisi useita tilejä, joilla on esimerkiksi sama omistaja, yrityksen sähköpostin verkkotunnus tai arvonlisäverotunniste. Kun kaksi kumppania esittelee saman yrityksen, aiempi esittely ratkaisee. Asiakas näkee ilmoituksen, jossa kumppani nimetään. Esittelyjen luettelo näyttää tilan ja tähän mennessä kertyneen palkkion ilman asiakkaan yksityisiä tietoja.

| Tila | Merkitys |
|---|---|
| Rekisteröitynyt | Asiakkaalla on tili. Vielä ei ole ansaittu mitään |
| Ostanut | Tilaus on tehty. Palkkio tulee maksun jälkeen |
| Maksaa | Asiakas maksaa osissa, ja palkkio kasvaa jokaisen maksun myötä |
| Maksettu | Asiakas on maksanut |
| Ei lasketa | Ei palkkiota. Rivi kertoo syyn, esimerkiksi että toinen kumppani ehti ensin |

Keskeytetyn tai päättyneen kumppanitilin luettelo säilyy, ja sivu kertoo, mitä se merkitsee linkille.

Jotkin esittelyt eivät voi tuoda palkkiota, koska kumppanilla on velvollisuuksia myös asiakasta kohtaan. Siksi sivu esittää ennen ensimmäistä maksua muutaman kysymyksen, esimerkiksi päättääkö kumppani hankinnasta asiakkaan puolesta tai neuvooko se asiakasta maksua vastaan. Kyllä-vastaus ei ole syytös. Ihminen tarkastelee asiaa ja keskustelee kumppanin kanssa. Vastaukset voi antaa uudelleen, kun jokin muuttuu. Kerran vuodessa sivu kysyy myös, tuleeko suurin osa yrityksen tuloista Rediaccilta. Tämä vastaus ei vie mitään palkkiota.

## Ansiot ja tilitykset

Sivu **/account/partner-program/earnings** näyttää, mitä on ansaittu, mitä tulee seuraavaan tilitykseen, mitä siirretään eteenpäin ja mitä on maksettu, sekä seuraavan tilityksen päivämäärän. Tilityksiä on yksi kuukaudessa, ja rahat saapuvat viimeistään seuraavan kuukauden viimeisenä päivänä. Jokaisen tilityksen voi katsoa tai ladata PDF-tiedostona, ja korjaus näkyy perusteluineen.

Palkkiot lasketaan Yhdysvaltain dollareina ja maksetaan euroina. Tilitys käyttää Euroopan keskuspankin viimeisintä kurssia ennen tilityspäivää. Sen jälkeen euromäärä ei muutu.

Jos suosittelukumppanin palkkiot jäävät alle sivulla mainitun pienimmän maksettavan summan, ne siirretään eteenpäin eivätkä ne häviä. Ne maksetaan vähintään kerran vuodessa joulukuun tilityksen yhteydessä tai jo seuraavan tilityksen yhteydessä, jos kumppani pyytää sitä sivulla. Myyntiedustajalla pienintä summaa ei ole.

Kun asiakas saa rahaa takaisin, suosittelukumppanin palkkio voi pienentyä. Yhden asiakkaan kohdalla se ei koskaan ole enempää kuin kiinteä osuus rahasta, joka jää Rediaccille. Sopimuksessa mainitaan tämä osuus, ja pieni maksun palautus ei useinkaan muuta mitään. Tilityksestä näkyy, paljonko rahaa on saatu, palautettu ja jäänyt sekä kuinka suuri palkkio voi silloin enintään olla. Myyntiedustajan provisio pienenee vain, kun maksun palautuksen syy ei ollut Rediaccissa.

Jokainen tilitys on samalla lasku, ellei kumppani valitse Ansiot-sivulla lähettävänsä omat laskut. Seuraavasta tilityksestä alkaen kumppani lähettää laskun PDF-tiedostona osoitteeseen contact@rediacc.com ja syöttää sen numeron tilityssivulle. Maksu odottaa tätä numeroa.

Tilityksen **Jokin on vialla** -painikkeella voi lähettää lyhyen viestin, jonka lukee ihminen. Se on mahdollista sivulla näkyvään päivämäärään asti, myös maksun jälkeen. Se ei pysäytä tilitykseen merkityn summan maksua. Vain kyseenalaistettu osa odottaa vastausta.

**Vastusta laskua** on eri asia, eikä väärä summa vaadi sitä. Lain mukaan kumppani voi vastustaa tilityksen käyttämistä laskuna. Asiakirja lakkaa silloin heti olemasta lasku, eikä tätä voi sivulla perua. Summa maksetaan silti. Kumppani laatii oman laskun ja syöttää sen numeron tilityssivulle.

## Vero- ja maksutiedot

Ansiot-sivun kortti sisältää virallisen nimen, osoitteen ja maan, arvonlisäverotunnisteen tai veronumeron, tiedon siitä, peritäänkö ALV, tilinhaltijan, IBANin ja valinnaisen BIC-koodin. Maksu edellyttää, että nämä tiedot ovat täydelliset. Tallennettaessa pyydetään henkilöllisyyden vahvistamista. Sen jälkeen veronumerosta ja IBANista näytetään vain neljä viimeistä merkkiä, ja tyhjäksi jätetty kenttä säilyttää tallennetun arvon. Jokaisesta pankkitilin tai tilinhaltijan muutoksesta lähtee myös sähköposti organisaation omistajille ja ylläpitäjille.

Pankkitilin on oltava kumppanin omissa nimissä tai hänen yrityksensä nimissä. Jos tili on muissa nimissä, Rediaccin työntekijä tarkistaa sen ensin, ja kumppani saa sähköpostin. Rahat ovat edelleen kumppanin. Ensimmäinen maksu uudelle tilille odottaa vähintään kaksi ja enintään seitsemän päivää, ja Rediacc soittaa kumppanille ennen kuin maksu lähtee. Tämä suojaa kumppanin rahoja.

## Laskuri

Sivu **/account/partner-program/calculator** näyttää, kuinka paljon kumppani saa tilauksesta. Siihen valitaan paketti, lisenssien määrä, kuukausi- tai vuosilaskutus ja halutessa alennus. Tulos näyttää ensimmäisen vuoden hinnan, palkkion ja sen, kuinka paljon tilauksesta voidaan enintään maksaa. Suosittelukumppani näkee myös bonusportaat. Kumppani, jolla on molemmat roolit, valitsee, kumpi näytetään. Jälleenmyyjät hinnoittelevat omat tarjouksensa tarjoustyökalussa. Sopimuksen allekirjoittanut kumppani näkee allekirjoitetun sopimusversion summat. Esitellyn asiakkaan suuren tilauksen Rediacc myy suoraan ja siitä maksetaan korkein palkkio, ellei jälleenmyyjä ole rekisteröinyt asiakasta ensin.

## Myyntiedustajat

Myyntiedustajaksi liitytään kutsulla. Sivu **/account/partner-program/agent** näyttää nykyisen vaiheen:

1. **Hae**: ilmoita työntekijöiden määrä ja mistä sen voi tarkistaa, hakureitti (suosittelukumppani, jonka asiakkaat ovat maksaneet, tai vakiintunut yritys), kaksi maata kysymyksineen ja yrityksen tiedot, vastaa muutamaan kysymykseen kokemuksesta ja anna referenssit. Myyntiedustajat ovat yrityksiä, joilla on vähintään 3 työntekijää. Pienempi yritys ohjataan suositteluohjelmaan, eikä mitään tallenneta. Ihminen lukee jokaisen hakemuksen.
2. Osallistu [haastatteluun](#agent-interview).
3. Hyväksy kutsu näytettyyn päivämäärään mennessä lukemalla ja allekirjoittamalla sopimus. Sen jälkeen Rediacc allekirjoittaa myös, ja PDF-tiedoston voi ladata. Kaksi kieltä ja nimeä koskeva kysymys toimivat kuten [suositteluohjelmassa](#join-the-referral-program).

Aktiivinen myyntiedustaja näkee kortin, jossa ovat henkilökohtainen linkki ja koodi, ansiot, linkit tilityksiin ja laskuriin, asiakkaat, ennen asiakkaiden kanssa puhumista luettava aineisto ja sopimus. Allekirjoitetut kappaleet voi ladata. Kerran vuodessa lyhyt ilmoitus vahvistaa, että työ on edelleen itsenäistä. Sopimuksen uusi versio näytetään luettavaksi ja allekirjoitettavaksi.

Joskus asiakas tulee myyntiedustajan työn ansiosta mutta ilman linkkiä tai koodia, tai myös muut ovat osallistuneet. Myyntiedustaja voi ilmoittaa tällaisen asiakkaan samalla sivulla, myös sopimuksen päätyttyä. Sivu kysyy nimen, tilin sähköpostiosoitteen, ensimmäisen yhteydenoton päivän ja sen, mitä myyntiedustaja teki. Myyntiedustaja kertoo asiasta asiakkaan yhteyshenkilölle ennen ilmoituksen lähettämistä. Ihminen päättää ja perustelee päätöksen. Kun asiakas kuuluu toiselle kumppanille, myyntiedustaja voi saada osuuden.

## Myyntiedustajan haastattelu

Sivu **/account/partner-program/interview** on kutsutulle hakijalle, ja myyntiedustajan sivu linkittää siihen. Tervetulosivu kertoo, mitä tapahtuu, ja suostumusteksti näytetään ennen yhtäkään kysymystä. Vastaukset voi antaa puhuen tai kirjoittaen. Molemmissa tavoissa on samat kysymykset, ja ne lasketaan samalla tavalla.

Keskustelussa hakijan kanssa puhuu tekoäly, ei ihminen. Ensin testataan mikrofoni, ja keskustelun voi keskeyttää milloin tahansa ja jatkaa kirjoittamalla. Kirjoitettu luonnos tallentuu kirjoittaessa, eikä lähetettyjä vastauksia voi muuttaa.

Ihminen lukee vastaukset ja päättää. Pisteytystä ei ole. Vastaukset säilytetään tekstinä sivulla näkyvään päivämäärään asti, eikä ääntä säilytetä. Samalta sivulta ne voi ladata tai poistaa. Jos hakemusta ei ole vielä ratkaistu, se palaa ihmisen käsiteltäväksi, ja hän voi kutsua hakijan uuteen haastatteluun. Keskustelun jälkeen hakija voi päätökseen asti lukea kirjoitetun tekstin ja kertoa, mikä siinä on väärin.

## Irtisanominen

Kumpi tahansa osapuoli voi päättää allekirjoitetun sopimuksen. Omistaja tai ylläpitäjä irtisanoo sopimuksen portaalissa painikkeella **Irtisano** suosittelijan etusivulla tai myyntiedustajan sivulla. Portaali näyttää ensin päättymispäivän ja voi pyytää henkilöllisyyden vahvistamista. Myös kirjeellä tai sähköpostilla tehty irtisanominen kelpaa, ja Rediaccin työntekijä kirjaa sen. Päättymispäivään asti kaikki jatkuu ennallaan. Irtisanomisaika ja päättymisen jälkeistä aikaa koskevat säännöt ovat sopimuksessa, joka pysyy saatavilla PDF-tiedostona. Sopimuksensa irtisanova myyntiedustaja voi menettää sopimuksen lopussa maksettavan korvauksen, joten tuo kohta kannattaa lukea ensin.

Päättymisen jälkeen linkin ja koodin kautta ei enää lasketa uusia asiakkaita, esittelyjen luettelo säilyy näkyvissä ja ansaitut palkkiot säilyvät. Takaisin voi palata myöhemmin, ja joskus ihminen päättää asiasta ensin.

Tiliä ei voi sulkea niin kauan kuin sillä on sopimus, sille ollaan velkaa tai se voi vielä ansaita palkkion esitellystä asiakkaasta. Suosittelusopimuksen päätyttyä omistaja voi odottaa näitä palkkioita tai luopua niistä ja sulkea tilin heti. Luopumista ei voi perua. Myyntiedustajan provisiosta ei voi luopua, joten tili pysyy avoinna, kunnes provisiota ei voi enää tulla.

## Tulostaulukko ja siltä poistuminen

Sivu **/account/partner-program/leaderboard** näyttää oman edistymisen ja merkit. Kun mukana on riittävästi kumppaneita, se lisää vertailun, sitten yhteiset välitavoitteet ja myöhemmin kymmenen parasta kumppania, kunkin kohdalla asiakasmäärän vaihteluväli. Nimi näkyy vain, jos kumppani vastasi kyllä. Kaikki muut näkyvät nimellä ”Kumppani”. Tämä luettelo otetaan käyttöön vasta, kun siitä on ilmoitettu etukäteen ja näytetty esikatselu. Sivu ei koskaan näytä rahasummia eikä sitä, keitä asiakkaat ovat.

Nimeä koskeva kysymys esitetään allekirjoituksen yhteydessä. Kumppani valitsee näytettävän nimen, ja se voi poiketa yrityksen nimestä. Vastauksen voi muuttaa tällä sivulla milloin tahansa yhdellä napsautuksella, eikä se muuta mitään sopimuksessa tai maksuissa. Rediaccin työntekijä voi poistaa nimen, esimerkiksi jos se kuuluu toiselle yritykselle. Sivu näyttää silloin syyn, ja kumppani voi valita toisen nimen.

**Poistu tulostaulukosta** poistaa kumppanin muiden näkyvistä heti ja milloin tahansa. Sopimus ja palkkiot pysyvät samoina, ja **Palaa mukaan** liittää takaisin.

## Kumppanichat

Sivulla **/account/partner-program/chat** tekoäly vastaa tuotetta ja kumppaniohjelmaa koskeviin kysymyksiin julkisen dokumentaation ja myyntioppaiden pohjalta ja linkittää lähteisiinsä. Se voi erehtyä, joten linkitetyt sivut kannattaa tarkistaa. Kysymykset toimivat parhaiten englanniksi. Asiakkaiden nimet ja salaisuudet eivät kuulu chattiin, ja sivu kertoo, miten tekstiä käsitellään. Chat on aktiivisille kumppaneille.

## Suosittele ja ansaitse

Sivu **/account/refer** on yritysasiakkaille. Aktiivinen kumppani jakaa sen sijaan kumppanilinkin. Se kuvataan sivulla [Tilaus ja lisensointi](/fi/docs/subscription-licensing#refer-and-earn).

## Aiheeseen liittyvää

- [Kumppanin asiakkaat, kaupat ja tarjoukset](/fi/docs/partner-portal-customers)
- [Kumppanien hallinta](/fi/docs/admin-portal-partners)
- [Tilaus ja lisensointi](/fi/docs/subscription-licensing)
