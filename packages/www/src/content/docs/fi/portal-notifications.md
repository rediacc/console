---
title: Portaalin ilmoitukset ja sähköposti-ilmoitukset
description: Lisenssi-, varmuuskopio- ja tilihälytysten Ilmoitukset-sivu sekä Ilmoitusasetukset-sivu, jolla määrätään, mitä sähköposteja portaali lähettää.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: fi
sourceHash: "bb35d442e0f794b3"
---

# Portaalin ilmoitukset ja sähköposti-ilmoitukset

Portaali kertoo tapahtumista kahdessa paikassa. Ilmoitukset on portaalin sisäinen luettelo lisenssi-, varmuuskopio- ja tilihälytyksistä. Ilmoitusasetukset-sivu määrää, mitkä näistä tapahtumista tulevat myös sähköpostiin.

## Portaalin ilmoitukset

Ilmoitukset-sivulta osoitteessa **/account/notices** näet, mikä vaatii huomiota, ilman että odotat sähköpostia: lisenssi lähellä päivityksen määräaikaa, epäonnistunut varmuuskopiointi tai pian vanheneva varmenne. Ilmoituksia säilytetään 180 päivää. Portaalin ylätunnisteen kellokuvake näyttää lukemattomien määrän ja avaa muutaman uusimman, ja Näytä kaikki vie koko sivulle.

Tärkeimmät toiminnot:

- **Merkitse luetuksi** merkitsee yhden ilmoituksen luetuksi. Kellokuvakkeen **Merkitse kaikki luetuiksi** merkitsee kaikki.
- **Ohita** poistaa ilmoituksen luettelosta.
- **Näytä tiedot** avaa ilmoituksen, johon on koottu useita säilöjä tai lisenssejä. Säilöjen nimet näkyvät, kun konfiguraatiovaraston lukitus on avattu. Siihen asti jokaisesta kohteesta näkyvät sen GUID-tunnuksen 8 ensimmäistä merkkiä.
- **Avaa aikajana** näkyy forensiikan poikkeavuusilmoituksessa ja vie kyseisen säilön aikajanalle.
- **Seuraava** siirtyy historiassa taaksepäin sivu kerrallaan.

Lisenssi-ilmoituksessa luetellaan jokaisen lisenssin päivityksen määräaika ja lopullinen vanhenemispäivä. `rdc plan status` näyttää tarkan komennon, jolla kukin niistä uusitaan. Lisenssi, jonka säilöä ei enää ole, poistetaan komennolla `rdc plan retire <guid>` tai Paketti-sivun painikkeella Ohita.

### Ponnahdusikkunat

Uusi ilmoitus näkyy myös ponnahdusikkunana portaalin oikeassa alakulmassa, yhdessä selaimen välilehdessä kerrallaan. Ilmoitukset, jotka olivat olemassa ennen ensimmäistä käyntiä selaimessa, eivät ponnahda esiin.

- **Merkitse luetuksi** merkitsee ilmoituksen luetuksi ja päivittää kellokuvakkeen lukumäärän.
- **Sulje** piilottaa ponnahdusikkunan ja jättää ilmoituksen lukemattomaksi.
- Tiedotus- ja varoitustason ponnahdusikkunat katoavat 10 sekunnin kuluttua. Aika pysähtyy, kun osoitin tai kohdistus on ikkunan päällä. Kriittiset ponnahdusikkunat pysyvät, kunnes niihin reagoidaan.
- Enintään kolme näkyy yhtä aikaa, ja `+N more` avaa kellokuvakkeen.

Ponnahdusikkunat voi poistaa käytöstä Ilmoitusasetukset-sivun kohdassa **Portaalissa** kytkimellä **Näytä uudet ilmoitukset ponnahdusikkunoina**. Kellokuvake toimii entiseen tapaan.

## Ilmoitusasetukset

Ilmoitusasetukset-sivulla osoitteessa **/account/notifications** valitaan, mitä sähköposteja portaali lähettää. Asetukset ovat jäsenkohtaisia, ja jokainen kytkin vaikuttaa heti.

Sivulla on kolme ryhmää:

- **Turvallisuus.** Salasanan, sähköpostiosoitteen ja kaksivaiheisen todennuksen muutoksista lähetetään viesti aina, ja niissä on merkintä Pakollinen. Uudelta laitteelta kirjautumisen, CLI-laitteiden hyväksynnät, API-tunnusten luonnin, epäonnistuneiden kirjautumisten aiheuttamat lukitukset ja mitätöidyt istunnot voi poistaa käytöstä.
- **Organisaatio ja tuote.** Hyväksytyt kutsut, roolien ja tiimien muutokset, säilöjen päivitys- ja vanhenemismuistutukset, lisenssien uusimismuistutukset, varmuuskopioiden kunto, varmenteiden, testilisenssien ja delegointivarmenteiden vanheneminen sekä forensiikan poikkeavuusvaroitukset. Tapahtumasta lähetetään viesti vain, kun se koskee jäsentä hänen roolinsa vuoksi.
- **Uutiskirje.** Tilaa- ja Lopeta tilaus -painikkeet ohjaavat tuotepäivityksiä ja uutiskirjeitä yllä olevista tiliviesteistä riippumatta.
