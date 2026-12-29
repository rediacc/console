---
title: Verkkokonsoli
description: Käytä koko rdc-CLI:tä selaimesta lomakkeiden, resurssivalitsimien, hyväksyntöjen ja ajohistorian avulla
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: fi
sourceHash: "e6ce3d4fb23bbd02"
---

# Verkkokonsoli

Verkkokonsoli on `rdc`-CLI:n selainkäyttöliittymä osoitteessa `/account/console`. Se muodostetaan CLI:n komentoluettelosta, joten jokaisella komennolla on lomake, jossa on syötteiden tarkistus ja resurssivalitsimet, ja uudet komennot ilmestyvät automaattisesti. Jokaisella komennolla, jonka [voi suorittaa välityspalvelimen kautta](/fi/docs/proxy-and-executor#what-can-run-through-a-proxy), on lisäksi Aja-painike.

Konsoli on maksullinen ominaisuus, joka on piilotettu Free-paketissa, ja sen näkyvyys rajataan roolien mukaan, joten organisaation ylläpitäjä päättää, kuka sen näkee.

## Konfiguraation avaaminen

Konsoli lukee koneet, säilöt ja muut resurssit salatusta [konfiguraatiovarastosta](/fi/docs/config-storage) ja purkaa niiden salauksen selaimessa.

- **Lukittuna** komentoluetteloa ja kaikkia lomakkeita voi selata.
- **Avattuna** komentoja voi ajaa ja valitsimet täyttyvät konfiguraatiosta. Avaa avausavaimella tai palautuskoodilla.

Yksi avaus riittää kaikille avoimille välilehdille, ja sivun uudelleenlatauksen jälkeen konfiguraatio pysyy avattuna. Salaisuudet näkyvät peitettyinä, ja yksi arvo kerrallaan paljastetaan 2 minuutiksi. Konfiguraatio lukittuu pyynnöstä, uloskirjautumisen yhteydessä tai jäsenen valitseman toimettomuusajan jälkeen (5 minuutista 4 tuntiin, oletuksena 30 minuuttia). Organisaatio voi rajata sen enimmäispituuden. Kun tiimillä on useita konfiguraatioita, konsoli avaa tiimin oletuskonfiguraation. Katso [Tiimikohtaiset konfiguraatiot](/fi/docs/config-storage#configs-per-team).

## Komennon ajaminen

1. Etsi komento luettelosta tai komentopaletista (Cmd-K tai Ctrl-K).
2. Täytä lomake. Valitsimet listaavat koneet, säilöt, tietovarastot, tallennuskohteet, klusterit, pilvipalveluntarjoajat ja varmuuskopiointistrategiat, ja myös käsin kirjoitettu arvo hyväksytään.
3. Napsauta **Aja**. Jos komento kysyy ensin, kysymys näkyy sivulla lomakkeen alla ([Hyväksynnät](#approvals)). Komento ja avaimet niihin konfiguraation osiin, jotka palvelu avaa sitä varten, siirtyvät komentopalveluun salattuina, ja tuloste virtaa takaisin. Katso, [mitä Rediaccin ylläpitämä komentopalvelu avaa ja kuinka pitkäksi aikaa](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Kopioi lomakkeella näkyvä vastaava CLI-komentorivi päätteeseen tai skriptiin.

Ajo näytetään korttina, jossa vaiheet ja tulos ovat välilehdellä **Ajo** ja tulostettu teksti välilehdellä **Tuloste**. Pitkä komento jatkuu taustalla, ja sivulta voi poistua. Jos konfiguraatio lukittuu sillä välin, kortti pyytää avaamaan lukituksen ja jatkaa sitten.

Valitsimet vaikuttavat toisiinsa: koneen valitseminen rajaa säilövalitsimen siihen, ja viittausrakentaja muodostaa muodon `name:tag@machine`. Osa valitsimista suorittaa komennon reaaliajassa, esimerkiksi koneen konttien hakemiseksi.

Monet konfiguraatiota muuttavat komennot, kuten `config set` tai `machine add`, ajetaan myös komentopalvelussa. Palvelu palauttaa muutoksen, ja selain tarkistaa ja tallentaa sen. Komennot, joita siellä ei voi ajaa, kuten `config edit`, ohjataan konsolin konfiguraatioeditoriin, jossa muutos salataan ja lähetetään. Se, mitkä komennot ajetaan etänä, kerrotaan sivulla [Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor).

## Komennon kirjoittaminen

Avustajan tekstikenttä ottaa vastaan myös komentoja sekä omalla sivullaan että paneelissa jokaisen muun sivun vieressä. Rivi, joka alkaa sanalla `rdc`, ajetaan suoraan, eikä yhdeltäkään mallilta kysytä. Kun kirjoitat `/`, avautuu valikko, jossa ovat komennot ja reseptit. Katso [Komennot tekstikentässä](/fi/docs/ai-console#commands-in-the-text-box).

## Reseptit

Resepti vie tehtävän läpi yksi kysymys kerrallaan, esimerkiksi ensimmäinen palvelin, sovelluksen kopio tai varmuuskopio testeineen. Reseptit ovat kaikkien komentojen luettelon yläpuolella, kohdassa **Aloita**, tyhjässä keskustelussa ja valikossa, jonka `/` avaa.

1. Valitse resepti. Kortti kertoo, mitä se tekee, mitkä komennot se ajaa täällä ja mitä jää jäljelle.
2. Vastaa jokaiseen kysymykseen **Kyllä** tai **Ei nyt**. Vain tästä järjestelmästä puuttuva kysytään, ja jokainen komento pyytää ne hyväksynnät, jotka se aina tarvitsee.
3. Lopuksi resepti tarjoaa tekemiensä asioiden poistamista tai säilyttämistä.

Resepti jatkuu, kun toinen sivu avataan. **Ei nyt** päättää sen ja nimeää, mitä siihen mennessä on tehty.

## Hyväksynnät

Vaarallinen komento muuttaa tai poistaa tietoja koneella tai säilössä ja vaatii hyväksynnän.

- **Turvallinen tila (oletus).** Konsoli näyttää koko komennon ja pyytää yhden hyväksyntäavaimen kosketuksen, joka kelpaa vain kyseiseen komentoon kerran. Jotakin tuhoava komento pyytää lisäksi kohteensa nimen käsin kirjoitettuna.
- **Dangerously allow.** Kun organisaatio sallii sen, jäsen voi ottaa sen käyttöön vähintään 15 minuutiksi ja enintään 8 tunniksi. Ilmoituspalkki näyttää päättymisajan, ja tila päättyy aiemmin, jos konfiguraatio lukittuu.
- **Ei kuulu tilan piiriin.** Alkuperäisiin säilöihin kohdistuvat toimet ja kokonaisen säilön poistot kysytään myös silloin, kun Dangerously allow on päällä, eikä Dangerously allow kata tekoälyn ehdottamia komentoja. Tekoäly kysyy jäseneltä ennen joitakin vaiheita, ja muut vaiheet voidaan suorittaa kysymättä.

Oletuksena avaukseen käytettävä pääsyavain myös hyväksyy. Katso [Avausavaimet ja hyväksyntäavaimet](/fi/docs/config-storage#unlock-keys-and-approval-keys).

## Koneen lisääminen

Komentopalvelu muodostaa yhteyden vain koneisiin, joille on kirjattu isäntäidentiteetti. Uuden koneen kohdalla konsoli näyttää sormenjäljen, ja ylläpitäjä vahvistaa sen kerran. Muuttunut isäntäavain torjutaan, kunnes ylläpitäjä vahvistaa uuden.

## Liikkuminen

- Valikon **Komennot** sisältää reseptit, yhden ruudun kutakin resurssilajia kohden ja kaikki komennot.
- **Resurssisivut** listaavat koneet, säilöt ja työt, ja komennot on liitetty niihin toimintoina.
- **[Ajot](/fi/docs/portal-runs)** säilyttää viimeisten 30 päivän komennot, jotta tulosta voi tarkastella ja komennon voi ajaa uudelleen.

## Aiheeseen liittyvää

- [Konfiguraatiovarasto](/fi/docs/config-storage)
- [Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor)
- [Turvallisuusmalli](/fi/docs/security-model)
