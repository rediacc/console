---
title: "Organisaation suojaus"
description: "Katso, kenellä jäsenistä on kaksivaiheinen todennus, vaadi se koko organisaatiolta ja palauta keskeytetyn jäsenen käyttöoikeus."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: fi
sourceHash: "72a446ccf3fef951"
---

# Organisaation suojaus

Portaalin Organisaation suojaus -sivulla asetetaan suojaukset, jotka koskevat organisaation jokaista jäsentä. Tällä sivulla käsitellään jäsenten kaksivaiheisen todennuksen tila, koko organisaation kaksivaiheisen todennuksen vaatimus, portaali-istuntojen, tunnusten, agenttien valtuutusten ja valvomattomien aikaikkunoiden rajat, kutsuttavat verkkotunnukset, pakolliset tietoturvaviestit, kolme tietoturvatasoa, tarkistuslista, odottamaan jäävät muutokset ja vaatimustenmukaisuustietojen vienti.

## Jäsenten kaksivaiheisen todennuksen tila

Omistajat ja ylläpitäjät näkevät Jäsenet-sivulla 2FA-sarakkeen. Jokaisen jäsenen kohdalla lukee TOTP, Pääsyavain tai Ei mitään, ja suodatin Ilman 2FA:ta näyttää vain jäsenet, joilla ei ole kumpaakaan. Jäsen, joka ei ole omistaja eikä ylläpitäjä, ei näe saraketta, ja jäsenten haku jättää kentän pois.

Mihin tahansa jäsenen konfiguraatioidentiteettiin sidottu pääsyavain lasketaan kaksivaiheiseksi todennukseksi samoin kuin todennussovellus.

## Varakoodit

Kun kaksivaiheisen todennuksen määritys on näyttänyt varakoodit, painike **Olen tallentanut koodini** kirjaa, että jäsen on tallentanut ne. Vahvistus nollautuu, kun koodit luodaan uudelleen. Tietoturvan tarkistuslistan rivi Varakoodit on tallennettu muuttuu vahvistuksen mukana. Katso [Tilin turvallisuus ja API](/fi/docs/account-security).

## Vaadi kaksivaiheinen todennus

Omistaja tai ylläpitäjä ottaa Organisaation suojaus -sivulla käyttöön asetuksen Vaadi kaksivaiheinen todennus, tai vahvistaa sen pääsyavaimella [avustajan keskustelun](/fi/docs/ai-console#portal-settings-in-the-chat) kortilla. Muutos edellyttää kolmea asiaa:

- Tekijällä on kaksivaiheinen todennus käytössä. Muuten pyyntö hylätään.
- Korotettu istunto.
- Siirtymäaika 1–30 päivää, oletuksena 14. Siirtymäajan muuttaminen myöhemmin ei siirrä jo käynnissä olevaa määräaikaa.

Käyttöönotto asettaa määräajaksi käyttöönottohetken lisättynä siirtymäajalla, ja sivu näyttää päivän ennen kuin vahvistat muutoksen. Organisaatiossa, joka ei ole koskaan muuttanut asetusta, vaatimus ei ole käytössä.

Jokainen muutos kirjoittaa `org.security.setting_changed`-tapahtuman, jossa on vanha ja uusi arvo. Vaatimuksen käyttöönotto tai siirtymäajan lyhentäminen tulee voimaan heti. Vaatimuksen poistaminen tai siirtymäajan pidentäminen löysentää organisaation suojausta, joten muutos jää odottamaan hyväksyntää (katso [Odottamaan jäävät muutokset](#held-changes)).

## Siirtymäaika ja keskeyttäminen

Kun vaatimus on käytössä, jokainen jäsen on yhdessä kolmesta tilasta:

| Tila | Merkitys |
|---|---|
| Vaatimukset täyttävä | Jäsenellä on TOTP tai pääsyavain, tai hän on omistaja. |
| Siirtymäaika | Ei kumpaakaan, eikä määräaika ole vielä mennyt. |
| Keskeytetty | Ei kumpaakaan, ja määräaika on mennyt. |

Jäsen, joka liittyy vaatimuksen käyttöönoton jälkeen, saa koko siirtymäajan liittymispäivästään alkaen. Omistajia ei koskaan keskeytetä.

Keskeytys koskee vain tätä yhtä organisaatiota. Jäsenyys, tiimit ja data säilyvät, ja samalla henkilöllä on täysi käyttöoikeus organisaatioissa, jotka eivät vaadi kaksivaiheista todennusta. Keskeytetyn jäsenen jokainen organisaatiota koskeva pyyntö hylätään koodilla `ORG_TWO_FACTOR_REQUIRED`: portaalin sivut, konfiguraatiot, API-tunnukset ja agenttien valtuutukset. Sisäänkirjautuminen, tilin asetukset, kaksivaiheisen todennuksen määritys, organisaatioluettelo, organisaation vaihtaminen ja organisaatiosta poistuminen ovat edelleen käytettävissä.

Portaalissa keskeytetty jäsen näkee määritysnäkymän, josta on linkki tilin asetuksiin. CLI:ssä komento pysähtyy riviin, joka nimeää organisaation ja määrityksen URL-osoitteen.

## Muistutusviestit

Jäsenet, joilla ei ole kaksivaiheista todennusta, saavat viestin, kun vaatimus otetaan käyttöön, ja uudelleen 7, 3 ja 1 päivää ennen määräaikaa. Kun siirtymäaika on 7 päivää tai vähemmän, käyttöönottoviesti ja sitä edeltäville ajankohdille osuvat muistutukset jäävät pois: ensimmäinen viesti on se, jonka ajanjaksolle käyttöönotto osuu, eli 7 päivän muistutus, kun siirtymäaika on 4–7 päivää, 3 päivän muistutus, kun se on 2–3 päivää, ja 1 päivän muistutus, kun se on 1 päivä. Määräajan jälkeen lähetetään yksi ilmoitus keskeyttämisestä. Omistajat ja ylläpitäjät saavat määräajan kohdalla yhden koosteen, jossa keskeytetyt jäsenet on nimetty. Jokainen viesti lähetetään kerran.

## Palauta käyttöoikeus

Keskeytetty jäsen ottaa TOTP:n käyttöön tai lisää pääsyavaimen tilin asetuksissa. Käyttöoikeus palautuu seuraavalla pyynnöllä ilman uutta sisäänkirjautumista. Myös kyseisen jäsenen tunnukset ja agenttien valtuutukset alkavat toimia samalla hetkellä.

Kaksivaiheista todennusta vaativan organisaation omistaja ei voi poistaa omaa kaksivaiheista todennustaan käytöstä. Poista ensin vaatimus käytöstä.

Vaatimuksen poistaminen käytöstä poistaa määräajan.

## Istunnon rajat

Kortti Portaali-istunnon rajat rajaa, kuinka kauan portaali-istunto on voimassa:

- **Toimettomuuden aikakatkaisu.** 15–10 080 minuuttia ilman näppäinpainallusta tai osoittimen liikettä. Avoimen välilehden taustakyselyt eivät ole toimintaa.
- **Istunnon enimmäiskesto.** 1–8 760 tuntia sisäänkirjautumisesta, olitpa aktiivinen tai et.

Molemmat rajat ovat oletuksena pois käytöstä, ja tyhjä kenttä poistaa rajan käytöstä. Useaan organisaatioon kuuluvaa jäsentä sitoo niistä kaikista tiukin raja.

Portaali uusii istuntoaan enintään 15 minuutin välein, ja jokainen uusiminen tarkistaa molemmat rajat. Rajan ylittänyt istunto päättyy, sisäänkirjautumissivu kertoo syyn (toimettomuus tai enimmäiskesto), ja `auth.session.expired`-tapahtuma kirjoitetaan. CLI-kirjautumiset ovat API-tunnuksia, joten niitä sitoo alla oleva tunnusraja.

## Tunnusten, valtuutusten ja valvomattoman käytön rajat

Kortti Tunnusten, valtuutusten ja valvomattoman käytön rajat asettaa, kuinka kauan kukin tunnistetieto saa enintään olla voimassa organisaatiossa:

| Raja | Vaihteluväli | Oletus |
|---|---|---|
| API-tunnuksen enimmäisaika | 1–365 päivää | 365 päivää |
| Jokaisen API-tunnuksen on vanhennuttava | päällä tai pois | pois |
| Agentin valtuutuksen enimmäisaika | 1–30 päivää | 30 päivää |
| Valvomattoman aikaikkunan enimmäisaika | 0–24 tuntia, 0 tarkoittaa pois käytöstä | 24 tuntia |

Rajan ylittävä pyyntö hylätään koodilla `ORG_TTL_FLOOR`, joka kertoo enimmäisarvon: liian kauan voimassa oleva API-tunnus, vanhenematon tunnus, kun vanheneminen vaaditaan, liian kauan voimassa oleva agentin valtuutus tai enimmäisaikaa pidempi valvomaton aikaikkuna. Uusi agentin valtuutus on voimassa 7 päivää tai enimmäisajan, jos se on lyhyempi. Enimmäisarvo 0 tuntia hylkää kaikki valvomattomat aikaikkunat. CLI-kirjautumisen tunnus päättyy viimeistään API-tunnuksen enimmäisajan kohdalla.

Rajan laskeminen lyhentää myös jo myönnettyjä. Jokainen pidempi API-tunnus ja agentin valtuutus päättyy uuden enimmäisajan kuluttua tästä hetkestä, ja avoin valvomaton aikaikkuna päättyy, kun sen alusta on kulunut uusi enimmäisaika. Vanhenemisen vaatiminen antaa jokaiselle vanhenemattomalle tunnukselle päättymisajan enimmäisajan päähän tästä hetkestä. Mitään ei koskaan pidennetä.

## Kutsuttavat verkkotunnukset

Kortti Kutsuttavat verkkotunnukset rajaa, kuka voi liittyä. Kun luettelo on asetettu, kutsu sen ulkopuoliseen osoitteeseen hylätään, samoin kutsun hyväksyminen tällaisella osoitteella, kummassakin koodilla `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` sallii vain osoitteet verkkotunnuksessa example.com.
- `*.example.com` sallii aliverkkotunnukset, kuten `eu.example.com`, mutta ei itse verkkotunnusta example.com eikä sitä muistuttavaa osoitetta, kuten `example.com.evil.io`.
- Vertailu ei erottele isoja ja pieniä kirjaimia.

Tyhjä luettelo sallii kaikki verkkotunnukset, ja se on oletus. Luettelon ulkopuoliset nykyiset jäsenet pysyvät jäseninä, eikä kumppanikutsuja tarkisteta.

## Pakolliset tietoturvaviestit

Viisi tietoturvaviestiä on jokaiselle käyttäjälle valinnaisia: kirjautuminen uudella laitteella, laitekoodin hyväksyminen, API-tunnuksen luominen, lukitus epäonnistuneiden kirjautumisten takia ja istunnon mitätöinti. Organisaatio voi tehdä minkä tahansa niistä pakolliseksi. Viestin pois päältä ottanut jäsen saa silti pakollisen viestin, ja Ilmoitusasetukset-sivu näyttää sen kytkimen lukittuna sekä viestin vaativan organisaation nimen. Käyttäjä, joka ei kuulu mihinkään tällaiseen organisaatioon, pitää oman valintansa.

## Tietoturvatasot

Tietoturvataso-kortti tarjoaa kolme valmista tasoa. Perustaso on se, mikä organisaatiolla on ennen kuin se muuttaa mitään, paitsi että kaksivaiheisen todennuksen siirtymäaika on aluksi 14 päivää. Kovennettu ja Tiukka asettavat kumpikin tiukemman vähimmäistason alla oleville asetuksille. Arvot näytetään niin kuin vaatimustenmukaisuustietojen vienti ne kirjoittaa: `off` tarkoittaa, ettei rajaa ole, `none` on tyhjä luettelo ja `≤ 60` on yläraja minuutteina.

| Asetus | Viennin avain | Perustaso | Kovennettu | Tiukka |
|---|---|---|---|---|
| Vaadi kaksivaiheinen todennus | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Kaksivaiheisen todennuksen siirtymäaika (päivää) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Istunnon toimettomuuskatkaisu (minuuttia) | `session.idleMinutes` | `off` | `720` | `60` |
| Istunnon enimmäiskesto (tuntia) | `session.absoluteHours` | `off` | `168` | `24` |
| API-tunnuksen enimmäisaika (päivää) | `token.apiMaxDays` | `365` | `90` | `30` |
| API-tunnusten on vanhennuttava | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Agentin valtuutuksen enimmäisaika (päivää) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Valvomattoman aikaikkunan enimmäisaika (tuntia) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Pakolliset tietoturvaviestit | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Varaston toimettomuuslukon enimmäisaika (minuuttia) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Hyväksyntäikkunan enimmäisaika (minuuttia) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Dangerously allow -tila | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Kutsu uudelleen avaimen vaihdon jälkeen | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Lisävahvistuksen vähimmäistaso | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Estetyt tekoälytilat | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| SSH-kulkuluvan aikaraja (päivää) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Säilön siirtyminen toiselle organisaatiolle | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Säilön siirtymisen asetus määrää, miten toinen maksullinen organisaatio voi ottaa haltuunsa säilön, joka on sidottu tähän organisaatioon: todistamalla säilön avaimen, minkä jälkeen on 7 tai 30 päivää aikaa vastustaa, tai vain omistajan tai tuen hyväksynnällä. Haltuunotto avaimen todistuksella ei ole vielä käytettävissä, joten tällä hetkellä siirto vaatii tämän hyväksynnän jokaisella tasolla.

Kovennettu ja Tiukka taso tekevät lisäksi joitakin tietoturvaviestejä pakollisiksi. Konfiguraatiovaraston asetukset koskevat vain organisaatiota, jolla on sellainen. Valmis taso ei koskaan koske tarkistuslistan suojauksiin, kuten pääsyavainvaatimukseen tai tietoturvayhteyshenkilöön.

## Mukautettu ja täytetty taso

Kortti näyttää nykyisen nimityksen ja sen, minkä tason organisaatio täyttää. Täytetty taso on korkein taso, jonka jokaisen vähimmäisvaatimuksen nykyiset arvot täyttävät. Nimitys on käyttöön otettu taso niin kauan kuin sen jokainen vähimmäisvaatimus täyttyy. Jos asetus muutetaan käyttöön otetun tason vähimmäisvaatimusta löysemmäksi, nimitykseksi tulee Mukautettu, kun taas asetuksen kiristäminen tasoa tiukemmaksi säilyttää nimityksen. Mukautettu-tilassa jokaista asetusta voi muuttaa erikseen.

Organisaatioon, joka ei ole koskaan ottanut tasoa käyttöön, merkitään kerran se taso, jonka se täyttää. Mikään sen itse asettama ei muutu.

## Esikatsele ja ota käyttöön

Tason valitseminen näyttää esikatselun ennen kuin mikään muuttuu: jokaisen muuttuvan asetuksen vanhan ja uuden arvon sekä vaikutukset:

- jäsenet, joilla ei ole kaksivaiheista todennusta, ja siirtymäaika, jonka he saavat;
- istunnot, jotka päättyvät seuraavassa uusimisessa, ja niiden jäsenet;
- lyhennettävät API-tunnukset ja agenttien valtuutukset sekä päättyvät valvomattomat aikaikkunat;
- jäsenet, joiden pois päältä ottamat viestit muuttuvat pakollisiksi;
- jäsenten toimettomuuslukon valinnat, jotka rajataan.

Vahvistaminen ottaa käyttöön täsmälleen esikatsellun suunnitelman ja edellyttää korotettua istuntoa. Jos jokin arvo on muuttunut esikatselun jälkeen, käyttöönotto hylätään koodilla `LEVEL_PREVIEW_STALE`, ja tarvitaan uusi esikatselu. Jokainen suunnitelman kiristämä asetus tulee voimaan heti. Sen löysentämät asetukset jäävät yhdessä odottamaan yhtenä muutoksena. Lisävahvistuksen vähimmäistaso ja tekoälytilojen luettelo kuuluvat sinetöityyn konfiguraatiokäytäntöön, jota palvelin ei voi kirjoittaa, joten käyttöönotto jättää ne odottamaan, kunnes ne tallennetaan avatusta konfiguraatiovarastosta. Taso kirjataan vasta, kun se on otettu kokonaan käyttöön: niin kauan kuin jokin vaihe odottaa tai muutos odottaa hyväksyntää, nimitys seuraa edelleen aiemmin kirjattua tasoa (katso [Mukautettu ja täytetty taso](#custom-and-meets)), ja tason ottaminen uudelleen käyttöön sen jälkeen, kun puuttuva osa on tullut voimaan, kirjaa sen.

## Tietoturvan tarkistuslista

Kortti Tietoturvan tarkistuslista luettelee suojaukset, joita valmis taso ei koskaan aseta. Jokaisella on tila ja, niin kauan kuin kohta on avoin, korjauslinkki:

- konfiguraatiovaraston avaaminen vaatii pääsyavaimen;
- erillinen hyväksyntäavain;
- tiimien eristys ja sen valvonta koneella;
- tietoturvayhteyshenkilö;
- omistajuuden palautus: toinen omistaja tai ylläpitäjä tai omistajan hallussa oleva palautussarjan avainpaikka;
- varakoodit tallennettu omistajalla ja jokaisella ylläpitäjällä, joka käyttää todennussovellusta;
- kaksivaiheinen todennus jokaisella omistajalla ja ylläpitäjällä;
- kutsuttavat verkkotunnukset asetettu.

Rivi on joko tehty, tekemättä, ei vielä saatavilla (suojaus, jota Rediacc ei toistaiseksi tarjoa, kuten sallittujen IP-osoitteiden luettelo tai auditoinnin vienti) tai ei sovellettavissa (konfiguraatiovaraston rivi organisaatiossa, jolla ei ole konfiguraatiovarastoa, tai tiimien eristys organisaatiossa, joka ei ole koskaan siirtynyt siihen, koska siirtyminen ei ole käytettävissä tässä versiossa). [Kertakirjautuminen](/fi/docs/single-sign-on), SCIM ja vahvistetut verkkotunnukset ovat valinnaisia: kukin on tehty, kun se on käytössä, sitä ennen ei sovellettavissa, eikä se muuta pistemäärää. Pistemäärä on täytettyjen kohtien paino jaettuna sovellettavien kohtien painolla, asteikolla, jonka enimmäisarvo on 100, kaikkien rivien ja jokaisen tason asetuksen yli. Tason asetus lasketaan täytetyksi, kun se on Kovennetun vähimmäisvaatimuksen mukainen tai tiukempi.

## Odottamaan jäävät muutokset

Tason asetusta löysentävä muutos ei tule voimaan heti, tehtiinpä se millä sivulla tahansa: organisaation asetuksissa, konfiguraatiovaraston istunto-, hyväksyntä- ja SSH-kulkulupa-asetuksissa, asetuksessa Dangerously allow, uudelleenkutsun kytkimessä, käytäntötietueessa tai tason käyttöönotossa. Samalla tavalla jäävät odottamaan myös kahdenlaiset asetukset, joilla ei ole tasoa: yhdistettyjen tekoälyjen tekemiä poistoja estävä kytkin ja rajat sille, kuka pääsee sovelluksiin. Vastaus on HTTP 202 arvot ennallaan, ja kortti Odottavat tietoturvamuutokset näyttää muutoksen.

- Toinen omistaja tai ylläpitäjä, ei muutoksen ehdottaja, hyväksyy sen kaksivaiheisella todennuksella ja korotetussa istunnossa, ja se tulee voimaan heti.
- Organisaatiossa, jossa ei ole toista omistajaa tai ylläpitäjää, muutos tulee voimaan 24 tunnin kuluttua, ellei omistaja tai ylläpitäjä peruuta sitä ensin.
- Odottamaan jäänyt muutos vanhenee 7 päivän kuluttua eikä muuta mitään.

Kiristys tulee voimaan heti. Pääsyavainvaatimus, erillinen hyväksyntäavain ja kutsuttavat verkkotunnukset tulevat voimaan heti kumpaankin suuntaan. Minkä tahansa muutoksen ehdottaminen vaatii ehdottajan oman kaksivaiheisen todennuksen.

## Poikkeamahälytykset

Kun löysennys tulee voimaan tai nimitys vaihtuu Mukautetuksi, `org.security.posture_drift`-tapahtuma kirjaa vanhan ja uuden nimityksen, asetukset, tekijän ja hyväksyjän. Jokainen omistaja saa ilmoituksen, ja jokainen omistaja sekä tietoturvayhteyshenkilö saavat viestin. Hälytys on pakollinen: mikään ilmoitusasetus ei poista sitä käytöstä.

## Vaatimustenmukaisuustietojen vienti

Kortti Vaatimustenmukaisuustietojen vienti lataa omistajille ja ylläpitäjille JSON- tai CSV-tiedoston: yksi rivi asetusta kohden, jossa ovat nykyinen arvo, arvo kullakin tasolla, nimitys ja täytetty taso, SOC 2- ja ISO 27001 -kontrollit sekä viimeisin muutos tekijöineen ja hyväksyjineen, sen jälkeen tarkistuslistan rivit ja pistemäärä. Jokainen lataus kirjoittaa `org.security.exported`-tapahtuman. Sivut [SOC 2](/fi/docs/legal-soc2) ja [ISO 27001](/fi/docs/legal-iso27001) yhdistävät jokaisen viennin avaimen sen kontrolleihin.
