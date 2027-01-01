---
title: "GDPR-vaatimustenmukaisuus"
description: "Miten Rediaccin itse ylläpidettävä arkkitehtuuri vastaa GDPR:n tietosuojaa ja yksityisyyttä koskevia vaatimuksia."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: fi
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Yleinen tietosuoja-asetus (GDPR) säätelee, miten EU:ssa olevien henkilöiden henkilötietoja kerätään, käsitellään ja säilytetään. Koko teksti: [Asetus (EU) 2016/679](https://gdpr-info.eu/).

Rediacc on itse ylläpidettävä, joten säilöjen data pysyy asiakkaan koneilla ja asiakas päättää, mitä se sisältää. Tällä sivulla kuvataan, miten asiaankuuluvat artiklat näkyvät tuotteen toiminnassa. Oikeudellinen vastuu säilyy rekisterinpitäjällä.

## Artiklat ja toiminnot

| Artikla | Vaatimus | Rediaccin ominaisuus |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), periaatteet | Tietojen minimointi, eheys, luottamuksellisuus | Haaraumat tehdään samalla koneella ilman verkkosiirtoa. Jokainen säilö on salattu levossa omalla avaimellaan. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), poistaminen | Henkilötietojen poistaminen pyynnöstä | `rdc repo delete` pysäyttää sovelluksen, ja sen kone poistaa levyn aikaisintaan 7 päivän kuluttua, tai heti, kun ihminen lisää valitsimen `--now`. Katso alla oleva kohta Poistaminen. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), sisäänrakennettu tietosuoja | Oletusarvoinen yksityisyys | Salaus on aina päällä. Säilöt on eristetty toisistaan. Konfiguraatiovarasto salataan asiakasohjelmassa. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), henkilötietojen käsittelijä | Käsittely kolmannella osapuolella | Haaraumat ja kloonit pysyvät asiakkaan koneilla. Varmuuskopiot menevät asiakkaan valitsemiin kohteisiin. Rediaccin ylläpitämä varasto toimii yhdysvaltalaisen Cloudflaren palvelussa ja vastaanottaa ne salattuina. Rediacc on käsittelijä siltä osin, mitä Rediaccin ylläpitämä komentopalvelu ja tekoälychat lukevat. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), seloste | Seloste käsittelytoimista | Auditointiloki kattaa todentamisen, API-tunnukset, konfiguraatiovaraston toiminnot, lisensoinnin ja koneiden toiminnot, ja sen voi viedä JSON-muodossa portaalin tapahtumasivulta. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), turvallisuus | Asianmukaiset tekniset toimenpiteet | Salaus levossa, säilökohtainen eristys, koneille pääsy vain SSH:lla, rajatut API-tunnukset ja valinnainen kaksivaiheinen todennus. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), loukkauksesta ilmoittaminen | Ilmoitus 72 tunnin kuluessa | Poikkeaman määräaikalaskuri laskee 72 tuntia siitä, kun poikkeama tuli tietoon, ja vaiheittaisten raporttien kentät vastaavat artiklan 33(3) kohtia. |

## Poistaminen

Pyyntö koskee yleensä yhtä henkilöä. Poista kyseisen henkilön tietueet itse sovelluksessa. Aiemmin tehdyt kopiot sisältävät ne edelleen: haaraumat, varmuuskopiot ja alla luetellut levyt.

`rdc repo delete` pysäyttää sovelluksen, ja sen kone säilyttää salatun taltion vähintään 7 päivää, jotta virhe voidaan kumota. Jos sovellus halutaan hävittää ilman tätä odotusta, ihminen ajaa päätteellä komennon `rdc repo delete <repo>@<machine> --now`. Sama komento päättää jo poistetun sovelluksen odotuksen. Haarauman taltio poistetaan heti.

Nämä jäävät jäljelle taltion jälkeen, ellei niitä hoideta:

- **Pilvivarmuuskopiot** vanhenevat jonkin ajan kuluttua poistosta, jos ihminen on hyväksynyt poiston. Jos poistolta puuttuu tämä hyväksyntä, esimerkiksi kun sen tekee skripti tai tekoäly, ne säilyvät, kunnes ihminen poistaa ne komennolla `rdc backup purge`. Jos ne halutaan poistettaviksi aiemmin, ihminen lisää `--now --purge-backups`: poistaminen alkaa, kun tiliä koskeva [poistojen viive](/fi/docs/backup-restore-retention#delayed-destruction) päättyy, oletuksena 7 päivän kuluttua. Jos viive on 0, poistaminen alkaa heti.
- **Konfiguraatiomerkinnät.** Poistetun sovelluksen tai haarauman konfiguraatiomerkintä säilyy yhdessä sen varmuuskopiot avaavan levyavaimen kanssa, kunnes se siivotaan pois, esimerkiksi komennolla `rdc repo admin archive purge <name>`. Valitsimen `--now` jälkeen komento näyttää, miten myös avain hävitetään.
- **Vanhat levyt siirron jälkeen.** `rdc repo migrate` jättää vanhan levyn vanhalle koneelle vähintään 7 päiväksi, ja valitsimella `--keep-source` siihen asti, että ihminen poistaa sen. `rdc repo deleted list` näyttää jokaisen säilytettävän levyn ja sen aikaisimman poistoajan.
- **Syrjään siirretyt kopiot.** Kopio, jonka lähetys tai haku [siirsi syrjään](/fi/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer), säilyy, kunnes ihminen poistaa sen.

Muiden koneiden kopiot, muissa kohteissa olevat varmuuskopiot ja viennit jäävät asiakkaan poistettaviksi.

## Loukkauksesta ilmoittaminen

Maksullisissa paketeissa Poikkeamiin reagointi käynnistää 24 tunnin ja 72 tunnin määräaikalaskurit, kun poikkeama ilmoitetaan järjestelmään. Loppuraportin kuukauden määräaika lasketaan viranomaiselle tehdystä poikkeamailmoituksesta. Valittujen säilöjen verkkoliikennetietueet ovat suunnitteilla eivätkä vielä saatavilla Rediaccin ylläpitämillä tileillä. Ne näyttävät liikenteen määrän ja kohteen, eivät sisältöä. Rekisterinpitäjä arvioi itse, onko loukkauksesta ilmoitettava ja mitä ilmoitetaan. Katso [Poikkeamaraportit](/fi/docs/incident-reports).

## Kopiot tuotannon ulkopuolella

Tuotannon haarauma sisältää tuotannon datan. Rediaccfilen `up()`-koukku voi ajaa haaraumisen jälkeen puhdistusskriptejä, jotka esimerkiksi poistavat henkilötiedot tietokannoista ja tunnukset istunnoista, jolloin kehityskopioissa on rakenne ilman henkilöllisyyksiä. Rediacc ei aja tällaisia skriptejä automaattisesti. Ne ovat asiakkaan omia.

## Rekisterinpitäjä ja henkilötietojen käsittelijä

Säilöjen datan osalta asiakas on sekä rekisterinpitäjä että käsittelijä. Siltä osin kuin [Rediaccin ylläpitämä komentopalvelu](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja tekoälychat lukevat tietoja säilöistä, Rediacc on käsittelijä. Jos organisaatio on hyväksynyt Rediacc AI:ta koskevan tekstin, Anthropic Ireland, Limited vastaa keskusteluun Rediaccin alikäsittelijänä, ja Cloudflare, Inc. välittää sen eteenpäin. Rediacc ylläpitää tilipalvelua, joka käsittelee tilitietoja, kuten jäsenten sähköpostiosoitteita, lisensointitietoja ja auditointitapahtumia, ja säilyttää konfiguraatioita ja ylläpitämiään varmuuskopioita, jotka on salattu asiakkaan hallussa olevilla avaimilla. Palvelu toimii yhdysvaltalaisen Cloudflaren palvelussa, ellei asiakas aja sitä omalla palvelimellaan. Aluevalinta on pysyvä: katso [Data-alueet](/fi/docs/data-regions).

## Aiheeseen liittyvää

- [Vaatimustenmukaisuuden yleiskatsaus](/fi/docs/legal-overview)
- [Tietosuvereniteetti](/fi/docs/legal-data-sovereignty)
- [Konfiguraatiovarasto](/fi/docs/config-storage)
