---
title: "Lisenssien uusiminen koneilla"
description: "Miten koneet uusivat omat lisenssinsä valvomattomia varmuuskopioita varten ja miten estetyn varmuuskopion syy selviää."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: fi
sourceHash: "eae778938efb6be3"
---

# Lisenssien uusiminen koneilla

Ajastetut varmuuskopiot ajetaan ilman valvontaa, ja ne vaativat lisenssin, joka ei ole vanhentunut. Haarauman lisenssi on voimassa enintään 7 päivää, eikä koneilla ole tilin tunnistetietoja. Itseuusiminen ratkaisee tämän: kone uusii lisenssin omalla asennetulla lisenssillään ilman tunnusta ja kirjautumista.

## Miten uusiminen toimii

Jokaiseen lisenssiin on kirjattu sen allekirjoittaneen tilipalvelimen osoite. Kone esittää asennetun lisenssinsä tälle palvelimelle, joka todentaa oman allekirjoituksensa ja palauttaa uuden lisenssin uudella voimassaololla. Kone asentaa sen ja tarkistaa sen uudelleen. Jos kone käyttää kahta tilipalvelinta, se uusii lisenssit kummankin kanssa. Uusiminen myös sitoo lisenssin uudelleen koneeseen virtuaalikoneen siirron jälkeen.

Jokainen ajastettu varmuuskopio yrittää ensin uusimista. Yritys tehdään parhaan mukaan, joten kieltäytyminen, verkko-ongelma tai vanhempi Rediacc-agentti ei koskaan estä itse varmuuskopiota. Lisenssit voi päivittää myös käsin työasemalta:

```bash
rdc plan refresh -m <machine>
```

Kun olet kirjautunut, komento hakee koneen lisenssit uudelleen tililtä. Ilman kirjautumista kone uusii itse ne omat lisenssinsä, joiden uusiminen on ajankohtaista, kuten ennen varmuuskopiota.

Yksi rauennut säilö ei estä saman koneen muita.

## Miksi uusiminen evätään

| Syy | Korjaus |
|---|---|
| Tilaus on rauennut, keskeytetty tai ylittänyt lisäaikansa | Hoida laskutus kuntoon. Uusiminen jatkuu, kun tilaus on voimassa |
| Delegointivarmenne on vanhentunut tai mitätöity | Varmenne on uusittava on-premise-palvelimella |
| Koneen tunnus ei enää täsmää ja 40 päivän siirtymäaika on kulunut | Myönnä uudelleen nykyiseltä koneelta |

Uusimista ei koskaan evätä koneiden määrän takia eikä siksi, että kone on poistettu.

Evätty uusiminen jättää asennetun lisenssin ennalleen, ja kone toimii sillä, kunnes se vanhenee lopullisesti.

## Selvitä estetty varmuuskopio

Kun lisensointi estää varmuuskopion, kone kirjaa sen. Tarkista komennolla:

```bash
rdc machine status <machine> --licenses
```

Sarakkeessa `backups` lukee `BLOCKED` ja syy, ja sama teksti tulostetaan taulukon alle virheenä. Sarakkeessa `renewed` näkyy viimeisimmän valvomattoman uusimisen tulos, mukaan lukien palvelimen kieltäytymiskoodi, joka erottaa laskutusongelman varmenneongelmasta. Onnistunut uusiminen tai tarkistuksensa läpäisevä varmuuskopio poistaa merkinnän. Mitään ei tarvitse kuitata.

## Aiheeseen liittyvää

- [Mitä kukin toiminto vaatii](/fi/docs/subscription-licensing-operations)
- [Koneet ja klusterit](/fi/docs/subscription-licensing-slots)
- [Lisenssiketju ja delegointi](/fi/docs/license-chain)
