---
title: Tekoäly verkkoportaalissa
description: "Portaalin tekoälykeskustelu: mitä se osaa, milloin se kysyy ennen muutosta ja milloin ei, tekoälypalveluntarjoajat sekä käyttö ja krediitit."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: fi
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Verkkoportaalissa on kolme tekoälysivua: avustajan keskustelu, keskustelun käyttämä palveluntarjoajien luettelo ja sivu, joka raportoi mallien käytön ja Rediacc AI -krediittien saldon. Keskustelu lukee tekoälyprofiilinsa salatusta konfiguraatiosta, joten lähettäminen ei ole käytössä, kun konfiguraatio on lukittu ([Konfiguraatiovarasto](/fi/docs/config-storage)).

**Muuttaako keskustelu asioita kysymättä?** Joitakin asioita kyllä. Se kysyy ennen joitakin vaiheita ja tekee muita muutoksia kysymättä, kuten varmuuskopioiden tilannevedoksia, haaraumia ja muutoksia haarauman sisällä. Säännöt ovat kohdassa [Avustajan keskustelu](#assistant-chat).

## Avustajan keskustelu

Osoitteessa **/account/console/ai** keskustelet mallin kanssa, joka voi lukea ja käyttää organisaation infrastruktuuria samoilla komennoilla kuin [verkkokonsoli](/fi/docs/web-console). Se vastaa esimerkiksi siihen, mitkä säilöt ovat käynnissä, milloin kukin varmuuskopio viimeksi ajettiin tai onko jokin epäkunnossa, ja toimii sen mukaan.

1. Avaa keskustelu ja kirjoita kysymys tai ohje. Pysäytä-painike keskeyttää vastauksen, jota vielä kirjoitetaan. [Komennot](#commands-in-the-text-box) kirjoitetaan samaan kenttään.
2. Jos et halua nimetä resurssia, avaa keskustelu koneen tai säilön sivulta, jolloin se liitetään kontekstiksi.
3. Valitse halutessasi malli ja panostus. Molempien oletus tulee palveluntarjoajan profiilista, ja ne koskevat seuraavaa viestiä.
4. Tarkista jokainen komento, jonka keskustelu pitää odottamassa hyväksyntää. Keskustelu näyttää koko komennon, ja hyväksyntä suorittaa kyseisen komennon kerran. Jotkin hyväksynnät vaativat pääsyavaimen kosketuksen. Dangerously allow ei kata tekoälyn ehdottamia komentoja ([Hyväksynnät](/fi/docs/config-storage#approvals)).

Tekoäly voi erehtyä. Se kysyy ennen joitakin vaiheita, ja muut vaiheet voidaan suorittaa kysymättä: se lukee lokeja ja tiedostoja, ottaa varmuuskopioiden tilannevedoksia, tekee haaraumia ja tekee haaraumaan muutoksia, jotka voi kumota. Haaraumassa sallittu komentotulkin komento voi poistaa siellä tiedostoja. Varmista ennen aloittamista, että sinulla on testattu varmuuskopio.

Muokattu viesti säilyttää aiemman version, ja versionuolilla siirrytään haarasta toiseen. Keskustelut luetellaan viimeisimmän käytön mukaan, ja niitä voi kiinnittää, avata uudelleen ja poistaa. Tallennetun keskustelun avaaminen edellyttää, että konfiguraation lukitus on avattu. Vastauksen vieressä olevat tokenlaskurit näyttävät syöte- ja tulostetokenit, ja krediittimerkki näyttää saldon, kun palveluntarjoaja on Rediacc AI.

## Komennot tekstikentässä

Keskustelun tekstikenttä ottaa vastaan sanojen lisäksi komentoja. Komento ajetaan suoraan, eikä yhdeltäkään mallilta kysytä. Tämä toimii myös siellä, missä tekoälypalvelun tarjoajaa ei ole määritetty.

1. Kirjoita `rdc` ja välilyönti. Kenttä muuttuu komentoriviksi, joka antaa ehdotuksia. Tai kirjoita `/`, niin saat valikon siitä, mitä keskustelussa voi tehdä, kuten komennot, reseptit, ajot, uuden keskustelun ja ohjeen. Kun jatkat kirjoittamista, löytyy myös vastaava komento.
2. Aja rivi painamalla Enter. Hyväksyntää vaativa komento kysyy ensin, kuten kaikkialla konsolissa. Riviä, josta puuttuu jotakin, ei ajeta, ja **Täytä lomakkeena** avaa sen lomakkeen paikallaan.
3. Liitä useita rivejä, joista jokainen alkaa sanalla `rdc`, niin saat yhden luettelon. Se näyttää jokaisen vaiheen ja sen esteet ennen kuin ensimmäinen ajetaan, ja ensimmäinen epäonnistuva pysäyttää loput.
4. Palauta viimeisin komento painamalla ylänuolta tyhjässä kentässä.

Tunnettua komentoa ilman sanaa `rdc` vain tarjotaan komentona. Enter lähettää sen avustajalle sanoina. **Kysy sen sijaan avustajalta** tekee saman riville, joka alkaa sanalla `rdc`.

**Lukeeko avustaja nämä komennot?** Seuraavan viestin mukana kyllä: komento ja enintään 4 000 merkkiä sen tulosteesta lähetetään tekoälypalvelun tarjoajalle. Jokainen komento kertoo tämän, ja yksi painallus piilottaa sen avustajalta. Keskustelun asetusvalikon **Pidä komentoni piilossa avustajalta** tekee näin kaikille yhden henkilön komennoille. Omistajat ja ylläpitäjät voivat tehdä saman kaikille jäsenille tekoälypalvelujen tarjoajien sivulla.

Komennot, jotka ajetaan, kun yhtään keskustelua ei ole auki, ovat kohdassa **Omat komennot**. Avustaja ei koskaan lue niitä.

**Mitä on käynnissä?** Kun jokin komento on käynnissä, on epäonnistunut kenenkään huomaamatta tai odottaa vastausta, lähetyspainikkeen vieressä oleva pieni merkki kertoo siitä. Merkin painaminen tai `/runs` tyhjässä kentässä avaa kentän yläpuolelle lyhyen luettelon, josta jokaisen ajon voi avata. Muilla sivuilla merkki on avustajan painikkeen vieressä. Kaikki viimeisten 30 päivän ajot löytyvät kohdasta [Ajot](/fi/docs/portal-runs).

## Portaalin asetukset keskustelussa

Keskustelu voi auttaa myös itse portaalin kanssa. Se vastaa painikkeilla ja korteilla, jotka sivu piirtää, eikä mitään avata tai muuteta ennen napsautusta.

1. **Etsi asetus.** Kysy, missä jokin asetus on, esimerkiksi ”Missä lisään jäsenen?”. Vastauksessa on **Näytä**-painike, joka avaa sivun ja kehystää asetuksen hetkeksi. Kun jokin rooli ei voi avata sivua, keskustelu kertoo, kuka voi.
2. **Pyydä turvallisuusvinkkejä.** Kysy ”Mikä parantaisi turvallisuuttamme?”. Omistajat ja ylläpitäjät näkevät enintään kolme avointa kohtaa [tietoturvan tarkistuslistasta](/fi/docs/organization-security), ja jokaisen vieressä on painike sen sivulle. Listan laatii selain, eikä tekoäly näe sitä.
3. **Muuta henkilökohtaista asetusta.** Pyydä portaalille toista kieltä, tummaa tai vaaleaa ulkoasua tai ponnahdusilmoituksia päälle tai pois. Kortti näyttää vanhan ja uuden arvon. **Muuta** asettaa sen, ja **Kumoa** palauttaa vanhan arvon.
4. **Tiukenna sääntöä.** Omistajat ja ylläpitäjät voivat vaatia kaksivaiheisen todennuksen kaikilta tai asettaa lyhyemmän toimettomuusajan. Kortti kertoo ensin, keihin sääntö vaikuttaa, ja jokainen muutos vaatii pääsyavaimen. Sääntöä voi löysentää vain sen omalla sivulla.

Keskustelu ei muuta jäseniä, rooleja, paketteja, maksuja, salasanoja eikä holvia. Se nimeää sivun, jolla ihminen tekee sen. Älä kirjoita keskusteluun salasanoja, avaimia tai palautuskoodeja, koska keskustelu tallennetaan.

## Tekoälypalveluntarjoajat

Luettelo osoitteessa **/account/console/ai-providers** päättää, mitä malleja avustaja voi käyttää. Palveluntarjoaja on profiili: esiasetus (kuten Anthropic tai oma päätepiste), perus-URL, malli, tulosteen enimmäiskoko ja valinnainen oletuspanostus. Avaimet kirjoitetaan salattuun konfiguraatioon, ja tilipalvelin tallentaa ne vain salatussa muodossa. Chattia varten Rediaccin ylläpitämä komentopalvelu avaa työmuistiinsa vain käytössä olevan palveluntarjoajan avaimen ([mitä se avaa ja kuinka pitkäksi aikaa](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Itse ylläpidetyn komentopalvelun kanssa Rediacc ei pysty avaamaan niitä.

1. Valitse **Lisää palveluntarjoaja**, täytä profiili ja tallenna. Muokkaa-painikkeella muutat olemassa olevaa profiilia, ja tyhjäksi jätetty avain säilyttää tallennetun.
2. Valitse **Testaa**. Todellisen kutsun on käytettävä testityökalua ja vastattava. Tulos näyttää onnistumisen tai epäonnistumisen syineen, HTTP-tilan, viiveen ja havaitut ominaisuudet (suoratoisto, työkalut).
3. Valitse **Aseta oletukseksi**, niin avustaja aloittaa tällä profiililla. **Poista** poistaa sen konfiguraatiosta.

Palveluntarjoajat on rajattu konfiguraatioon. Organisaation palveluntarjoajat koskevat jokaista tiimiä, jolla ei ole omia, ja tiimin omat menevät kyseisen tiimin kohdalla edelle. Omistajat ja ylläpitäjät hallinnoivat organisaation palveluntarjoajia, ja tiimin ylläpitäjät hallinnoivat tiiminsä palveluntarjoajia. Saman sivun mallikäytäntöosio rajoittaa, mitä malleja jäsenet voivat käyttää.

Jokaisen viestin mukana avustaja lähettää mallille portaalin kielen ja kirjoittajan roolin. Omistaja tai ylläpitäjä voi ottaa käyttöön sen, että myös kyseisen henkilön nimi, hänen tiimiensä nimet ja organisaation nimi lähetetään. Aluksi tämä ei ole käytössä. Sen ottaminen käyttöön vaatii pääsyavaimen. Sähköpostiosoitteita ei lisätä. Malli voi toistaa nämä tiedot vastauksessa, ja vastaukset tallennetaan keskustelun mukana.

## Rediacc AI

Rediacc AI on suunnitteilla Enterprise-pakettiin eikä vielä saatavilla. Sitä käytettäessä organisaatio ei tarvitse omaa palveluntarjoajan avainta. Rediacc valitsee mallin, ja pyynnöt maksetaan krediiteillä. Sitä tullaan tarjoamaan Enterprise-paketin kanssa niissä maissa, jotka mallin palveluntarjoaja sallii.

1. Kun se on saatavilla, omistaja tai ylläpitäjä avaa sivun **/account/ai-credits** ja hyväksyy organisaation puolesta Rediacc AI:ta koskevan tekstin. Jäsenet voivat lukea tekstin.
2. Suostumuksen voi peruuttaa samalla sivulla tai sähköpostilla osoitteeseen [contact@rediacc.com](mailto:contact@rediacc.com). Sen jälkeen Rediacc AI lakkaa toimimasta organisaatiolle.

Anthropic Ireland, Limited vastaa keskusteluun, ja Cloudflare, Inc. välittää sen eteenpäin. Ne ovat Rediaccin alikäsittelijöitä, ja [tietojenkäsittelysopimus](/fi/data-processing-agreement) nimeää ne. Tunnetut salaisuudet peitetään ensin; tuntemattomia salaisuuksia ja henkilötietoja ei peitetä. Alle kuuden merkin pituisia salaisuuksia ei aina peitetä. Älä käytä Rediacc AI:ta erityisiin henkilötietoryhmiin kuuluvien tietojen (esimerkiksi terveystietojen) tai salassapitovelvollisuuden alaisten tietojen kanssa. [Tietosuojaseloste](/fi/privacy-policy) kertoo, kuinka kauan tekstiä ja tietueita säilytetään.

## Tekoälyn käyttö ja krediitit

Sivu osoitteessa **/account/ai-credits**, joka näkyy tilin asetusten Tekoäly-välilehtenä, raportoi mallien käytön ja Rediacc AI -krediittien saldon.

1. Valitse ajanjakso. Se rajaa jokaisen taulukon.
2. Lue käyttö päivittäin, malleittain ja jäsenittäin: kutsut, epäonnistuneet kutsut sekä syöte-, tuloste- ja välimuistitokenit. Omistajat ja ylläpitäjät näkevät kaikki jäsenet, ja jäsenet näkevät vain oman käyttönsä.
3. Valitse **Vie CSV**, niin voit ladata ajanjakson.

Paketeissa, joihin Rediacc AI sisältyy, krediittierät näyttävät, mitä on myönnetty, milloin kukin erä vanhenee ja mikä sen tila on (aktiivinen, vanhentunut tai maksu palautettu). Vähäisestä saldosta ilmoitetaan, ja krediittejä lisätään tuen kautta. Sivu kertoo, kun Rediacc AI on poissa käytöstä organisaatiolta tai keskeytetty kaikilta. Myös organisaation omilla palveluntarjoaja-avaimilla tehty käyttö näkyy täällä.

## Aiheeseen liittyvää

- [Agenttitoiminnot](/fi/docs/agentic-operations)
- [Verkkokonsoli](/fi/docs/web-console)
- [Konfiguraatiovarasto](/fi/docs/config-storage)
