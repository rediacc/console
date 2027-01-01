---
title: "Lisenssiketju ja delegointi"
description: "Miten Rediacc tekee lisenssien myöntämisestä peukaloinnin paljastavaa ja miten delegoitu allekirjoittaminen toimii on-premise-asennuksissa."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: fi
sourceHash: "b022967ff67ec012"
---

# Lisenssiketju ja delegointi

Jokainen tilipalvelimen myöntämä lisenssi kirjataan kirjanpitoon, johon merkintöjä voi vain lisätä, ja jokainen merkintä on kryptografisesti linkitetty edelliseen. Peukalointi, vanhojen lisenssien toistaminen ja lisenssien jakaminen voidaan havaita suoraan koneella. On-premise-asennukset laajentavat tätä delegointivarmenteella, jonka avulla paikallinen palvelin voi allekirjoittaa lisenssejä tilauksen rajoissa.

## Miltä ketju suojaa

- **Ohitetut tai järjestykseltään muutetut merkinnät.** Järjestysnumerot kasvavat tilausta kohti aina samaan suuntaan.
- **Muutettu historia.** Jokainen merkintä sitoutuu kaikkiin sitä edeltäviin merkintöihin, joten menneen lisenssin muuttaminen tekee kaikista sen jälkeisistä kelpaamattomia.
- **Palvelimen palauttaminen aiempaan tilaan.** Kunkin palvelimen Rediacc-agentti muistaa suurimman säilökohtaisesti näkemänsä järjestysnumeron, joten ajassa taaksepäin siirtynyt palvelin hylätään.

Kone hylkää lisenssin, joka ei läpäise jotakin näistä tarkistuksista, ja ilmoittaa syyn. Jo asennetun lisenssin uudelleentarkistus hyväksytään, joten säilöt käynnistyvät normaalisti joka kerta.

## Mitä kone tarkistaa

| Tarkistus | Epäonnistuminen tarkoittaa |
|---|---|
| Allekirjoitus on kelvollinen | Lisenssi on väärennetty tai muutettu |
| Järjestysnumero ei ole pienempi kuin viimeksi nähty | Palvelin palautti ketjun aiempaan tilaan |
| Toistuvassa järjestysnumerossa on sama ketjun tiiviste | Haarautunut ketju käytti numeron uudelleen |
| Ketjun tiiviste vastaa lisenssin sisältöä | Ketjun merkintää on muutettu |

Vain täydellä tasolla tarkistavat toiminnot lukevat tai edistävät tallennettua ketjun tilaa. Säilön käynnistäminen ei koskaan siirrä sitä. Katso [Mitä kukin toiminto vaatii](/fi/docs/subscription-licensing-operations).

## Miten lisenssi myönnetään ja uusitaan

Työasema pyytää lisenssiä todennetulla yhteydellä, ja palvelin allekirjoittaa sen seuraavalla järjestysnumerolla. Uusiminen suoritetaan koneelta, jolla ei ole tilin tunnistetietoja: asennettu lisenssi itsessään on todiste oikeudesta. Uusiminen säilyttää säilön identiteetin ja saa uudet voimassaoloajat. Uusimista ei koskaan evätä koneiden määrän vuoksi, mutta uusi lisenssi voidaan evätä. Katso [Lisenssien uusiminen koneilla](/fi/docs/subscription-licensing-renewal).

Uusiminen voidaan evätä jollakin näistä koodeista. Epääminen ei muuta asennettua lisenssiä.

| Koodi | Merkitys |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Allekirjoitus tai ketjun tiiviste ei vastaa palvelimen tietoja |
| `INVALID_LICENSE_PAYLOAD` | Lisenssi on virheellisesti muodostettu |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Liitetty delegointivarmenne ei kelpaa, on vanhentunut tai on mitätöity |
| `LICENSE_IDENTITY_MISMATCH` | Kone ei ole lisensoitu kone, ja 40 päivän lisäaika on kulunut |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Tilaus vaatii huomiota |
| `MACHINE_REMOVED` | Kone on poistettu tililtä. Katso [Miksi uusiminen evätään](/fi/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Säilö kuuluu toiseen tilaukseen |
| `LICENSE_RENEWAL_FAILED` | Mikä tahansa muu virhe |

## Delegointi on-premise-asennuksissa
<!-- proof: delegated-key, one-active -->

On-premise-palvelin allekirjoittaa lisenssit omalla avaimellaan, jonka ylemmän tason tilipalvelimen delegointivarmenne valtuuttaa. Rediacc-agentti todentaa molemmat tasot: ensin varmenteen Rediaccia vasten ja sitten lisenssin varmennetta vasten. Kone hylkää lisenssin, joka ylittää varmenteessa määritetyn paketin, säilön koon tai myöntämisten kokonaismäärän tai jota käytetään varmenteen vanhennuttua. On-premise-palvelin laskee itse koneet ja kuukausittaiset myöntämiset. Jokaisella tilauksella on yksi voimassa oleva varmenne, ja asiakkaat hallinnoivat sitä portaalissa osoitteessa **/account/delegation-certs**.

Voimassaolo, pakettien oletukset, yhden voimassa olevan varmenteen valvonta ja portaalin työnkulku kuvataan sivulla [Delegointivarmenteet](/fi/docs/license-chain-delegation). Uusiminen ilman yhteyttä, haarautumisen havaitseminen ja auditoinnit kuvataan sivulla [Verkosta eristetty uusiminen ja auditointi](/fi/docs/license-chain-air-gapped).

## Aiheeseen liittyvää

- [Delegointivarmenteet](/fi/docs/license-chain-delegation)
- [Verkosta eristetty uusiminen ja auditointi](/fi/docs/license-chain-air-gapped)
- [On-premise-asennus](/fi/docs/on-premise)
- [Tilaus ja lisensointi](/fi/docs/subscription-licensing)
- [Julkaisukanavat](/fi/docs/release-channels)
