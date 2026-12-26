---
title: "On-premise-lisensointi"
description: "Miten on-premise-palvelin lisensoidaan delegointivarmenteella ja miten varmenne otetaan käyttöön ja uusitaan ja sen ongelmat ratkaistaan."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: fi
sourceHash: "1b2e28f4417b433d"
---

# On-premise-lisensointi

On-premise-palvelin myöntää lisenssit paikallisesti ylemmän tason tilipalvelimen allekirjoittaman delegointivarmenteen nojalla. Varmenne valtuuttaa palvelimen oman allekirjoitusavaimen ja pitää sen tilauksen paketin rajoissa. Kryptografinen rakenne kuvataan sivulla [Lisenssiketju ja delegointi](/fi/docs/license-chain). Tällä sivulla käsitellään käytännön toimet.

## Yksi tilaus, yksi asennus

Tilauksella voi olla enintään yksi voimassa oleva delegointivarmenne. Jokainen asennus valvoo rajojaan omaa paikallista kirjanpitoaan vasten, joten toinen varmenne moninkertaistaisi kiintiön eikä sitä voisi täsmäyttää. Erilliset ympäristöt, kuten testiympäristö, katastrofipalautus tai toinen alue, tarvitsevat kukin oman tilauksensa. Toisen voimassa olevan varmenteen luominen evätään, ja viestissä nimetään olemassa oleva varmenne sekä valinta sen uusimisen (säilyttää ketjun) tai mitätöimisen ja uudelleenluomisen (nollaa ketjun) välillä.

## Miten varmenne saapuu

Asennus luo allekirjoitusavaimet koneella, ja kirjautuneena oleva tili myöntää varmenteen juuri sille avaimelle. Asennus tarvitsee kirjautumisen, jolla voi myöntää delegointivarmenteita. Vanhempaa kirjautumista tai jäsentä, jolta tämä oikeus puuttuu, pyydetään suorittamaan `rdc auth login` uudelleen omistajana tai ylläpitäjänä, jolla on kaksivaiheinen todennus (2FA) käytössä. Varmenteita voi luoda myös portaalissa kohdassa **Varmenteet**. Koneille, joilta ei ole reittiä tilipalvelimelle, katso [On-premise ilman verkkoyhteyttä ja CLI](/fi/docs/on-premise-offline).

## Varmenteen vaihtaminen tai uusiminen

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Komento antaa varmenteen käynnissä olevalle palvelimelle, joka todentaa sen ja vastaa. Palvelin, jolla on lähtevä HTTPS-yhteys tilipalvelimelle, uusii varmenteen automaattisesti vanhenemisen lähestyessä asennuksen aikana luodulla tunnuksella, joka kelpaa vain uusimiseen. Jos uusiminen epäonnistuu, nykyinen varmenne pysyy käytössä vanhenemiseensa asti ja uusimista yritetään myöhemmin uudelleen.

## Kun varmenne hylätään
<!-- proof: cert-at-boot, no-signing-without-cert, free-tier-relay -->

Palvelin hylkää varmenteen käynnistyksessä, kun se on virheellisesti muodostettu, myönnetty toiselle avaimelle tai muun kuin Rediaccin allekirjoittama. Palvelin siirtää sen tällöin syrjään, jatkaa toimintaansa eikä allekirjoita lisenssejä: lisenssipyyntöön vastataan 503 `DELEGATION_CERT_REFUSED`, ja `rdc server status` näyttää `cert REFUSED (reason)`. Tulosteessa näkyy myös maksuton taso, mutta tässä tilanteessa palvelin voi vain välittää maksuttomien lisenssien pyynnöt Rediaccille, mikä vaatii internetyhteyden. Korjaa tilanne suorittamalla `rdc server cert apply` kelvollisella varmenteella.

Vanhentunut varmenne pysyy ladattuna, mutta palvelin ei allekirjoita sillä lisenssejä. Lisenssipyyntöön vastataan 503 `DELEGATION_CERT_EXPIRED`. Koneet hylkäävät myös saman varmenteen nojalla aiemmin myönnetyt lisenssit. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` ja ajastetut varmuuskopiot pysähtyvät, kunnes kelvollinen varmenne otetaan käyttöön ja lisenssit uusitaan. `repo up`, `repo exec`, `repo down` ja automaattikäynnistys uudelleenkäynnistyksen jälkeen toimivat edelleen, ja käynnissä olevat palvelut jatkavat toimintaansa.

| Syy | Aiheuttaja |
|---|---|
| `malformed` | Tiedosto ei ole kelvollinen varmenne |
| `bad-signature` | Ei ole allekirjoitettu määritetyllä ylemmän tason avaimella |
| `wrong-key` | Myönnetty toiselle avaimelle kuin tämän palvelimen |
| `expired` | Voimassaolo on jo päättynyt |
| `not-newer` | Ei ole voimassa olevaa varmennetta uudempi |
| `other-subscription` | Kuuluu toiseen tilaukseen |
| `chain-ahead`, `chain-fork` | Ei vastaa palvelimen paikallista myöntämisten kirjanpitoa |
| `no-upstream-key` | Palvelimella ei ole ylemmän tason avainta todentamiseen |

## Turvallisuusominaisuudet

Delegointimalli suojaa väärennetyiltä lisensseiltä (palvelin allekirjoittaa vain paketin rajoissa), varmenteen jakamiselta asennusten kesken (uusittu varmenne sopii vain sitä pyytäneen palvelimen ketjuun), kiintiön kiertämiseltä usealla asennuksella (yksi varmenne tilausta kohti) ja ketjun palauttamiselta aiempaan tilaan. Uusimistunnus oikeuttaa vain uusimiseen.

Se ei suojaa on-premise-palvelimen vuotaneelta yksityiseltä avaimelta, jolla voi allekirjoittaa lisenssejä varmenteen vanhenemiseen asti. Mitätöi varmenne, myönnä uusi uudelle avaimelle ja pidä vanhalla avaimella allekirjoitettuja lisenssejä epäilyttävinä. Luottamuksen juuri on ylemmän tason pääavain.

## Aiheeseen liittyvää

- [On-premise-asennus](/fi/docs/on-premise)
- [On-premise ilman verkkoyhteyttä ja CLI](/fi/docs/on-premise-offline)
- [Lisenssiketju ja delegointi](/fi/docs/license-chain)
- [Tilaus ja lisensointi](/fi/docs/subscription-licensing)
