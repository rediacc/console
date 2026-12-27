---
title: "Mitä kukin toiminto vaatii"
description: "Mitkä säilötoiminnot vaativat voimassa olevan lisenssin, mikä toimii edelleen tilauksen päätyttyä ja miten lisensointivirheistä toivutaan."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: fi
sourceHash: "2aae94fb62c6febe"
---

# Mitä kukin toiminto vaatii

Säilölisenssi sitoo yhden säilön yhteen koneeseen ja yhteen tilaukseen. Toiminnot tarkistetaan yhdellä neljästä tasosta, ja taso ratkaisee, minkä vanhentunut lisenssi tai rauennut tilaus pysäyttää.

| Taso | Toiminnot | Vanheneminen tarkistetaan |
|---|---|---|
| Luonti | `repo create`, `repo fork`, `repo commit` | Kyllä, ja lisenssi myönnetään ensin |
| Täysi | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, ajastetut varmuuskopiot | Kyllä |
| Käyttö | `repo up`, `repo up --all`, `repo exec`, automaattikäynnistys uudelleenkäynnistyksessä | Ei |
| Ei mitään | `repo down`, `repo delete`, luettelointi ja vain lukevat komennot | Lisenssiä ei tarvita |

Allekirjoitukset, sidonta koneeseen ja sidonta säilöön tarkistetaan joka tasolla. Vain aikarajoja väljennetään käyttötasolla, joten vanhentunut lisenssi ei voi koskaan estää säilöä käynnistymästä tai sammumasta.

Kone, joka ylittää paketin rajan, ei ota uutta työtä; käynnissä oleva jatkuu. Katso [Koneet ja klusterit](/fi/docs/subscription-licensing-slots).

## Tilauksen päätyttyä

Käynnissä olevat säilöt toimivat edelleen. Kaikkeen muuhun pätee kaksi sääntöä:

- **Tilipalvelinta vaativat toiminnot** pysähtyvät heti, koska palvelin kieltäytyy allekirjoittamasta: `create`, `fork` ja kaikki lisenssin päivittäminen tai uusiminen.
- **Toiminnot, jotka vaativat vain asennetun voimassa olevan lisenssin**, jatkuvat, kunnes lisenssi vanhenee lopullisesti: `resize`, `expand` ja varmuuskopioiden siirto. Säilön lisenssi vanhenee lopullisesti 60 päivää tilauksen päättymispäivän jälkeen. Haarauman lisenssi on voimassa enintään 7 päivää, joten paljon haaraumia käyttävät koneet ovat [itseuusimisen](/fi/docs/subscription-licensing-renewal) varassa.

Rauennut tilaus pysäyttää siis konekannan kasvun heti ja olemassa olevien säilöjen kasvun 60 päivän kuluttua.

## Offline-koneet

Tarkistus tehdään koneella, joten komentojen ajaminen ei vaadi yhteyttä tilipalvelimeen. Allekirjoituksen todentamista ei voi poistaa käytöstä. Vanhentunut lisenssi on korvattava ennen `resize`- tai `expand`-komentoa joko työasemalta tai niin, että kone uusii sen itse.

## Virtuaalikoneen siirto

Koneen tunnus johdetaan laitteiston tunnisteista, ja se muuttuu, kun palveluntarjoaja siirtää virtuaalikoneen. Lisenssi hyväksytään 40 päivää sen myöntämispäivästä, myös silloin, kun koneen tunnus ei enää täsmää. Tänä aikana tehty päivitys sitoo sen uuteen tunnukseen. Maksutta annetussa paketissa organisaatiolle, joka ei ole koskaan maksanut, tämä siirtymäaika on 72 tuntia. Tänä aikana säilöt toimivat edelleen ilman käsin tehtäviä toimia, ja päivityksen jälkeen siirretty kone lasketaan [koneiden määrässä](/fi/docs/subscription-licensing-slots) samaksi koneeksi. Tarkista komennolla `rdc machine status <machine> --system --licenses`.

## Toipuminen virheistä

| Tulos | Toiminta |
|---|---|
| `missing` | `rdc` hakee tarvittaessa valtuutuksen, päivittää lisenssit ja yrittää kerran uudelleen. Tavallista ensimmäisellä käyttökerralla juuri haarautetussa tietovarastossa |
| `expired` | `rdc` päivittää lisenssit ja yrittää kerran uudelleen |
| `machine_mismatch` | Epäonnistuu; myönnä uudelleen nykyiseltä koneelta |
| `repository_mismatch` | Epäonnistuu; päivitä lisenssit erikseen komennolla `rdc plan refresh` |
| `identity_mismatch` | Epäonnistuu; säilö ei vastaa asennettua lisenssiä, esimerkiksi toisesta tietovarastosta kopioitu tiedosto |
| `invalid_signature`, `sequence_regression` | Epäonnistuu eheysongelmana |
| `cert_expired` | Kaikki tasojen Luonti ja Täysi toiminnot epäonnistuvat, mutta `repo up` ja automaattikäynnistys toimivat edelleen. Delegointivarmenne on uusittava |
| `cert_invalid` | Epäonnistuu; myönnä varmenne uudelleen, kun ylitetty raja on korjattu |

Epäonnistuvat tapaukset eivät kuluta tilin päivitys- tai myöntämiskutsuja.

## Aiheeseen liittyvää

- [Tilaus ja lisensointi](/fi/docs/subscription-licensing)
- [Lisenssiketju ja delegointi](/fi/docs/license-chain)
- [Säilöt](/fi/docs/repositories)
