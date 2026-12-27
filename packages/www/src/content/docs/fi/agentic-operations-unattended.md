---
title: Valvomaton aikaikkuna ja koneavain
description: "Anna agentin jatkaa työtä yön yli, kun kukaan ei ole paikalla: 8, 12 tai 24 tunnin aikaikkuna tai koneavain, ja kummankin riskit."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: fi
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Oletuksena tiimin koneilla ei tapahdu mitään, kun kukaan ei ole paikalla. Tiimin ylläpitäjä voi antaa agentin jatkaa työskentelyä ilman valvontaa määräajan, ja organisaation omistaja voi sen sijaan ottaa käyttöön koneavaimen, joka toimii enintään 30 päivää. Kumpikin koskee vain automaattisesti turvallisia korjauksia ([Agenttitoiminnot](/fi/docs/agentic-operations#findings)).

## Avaa aikaikkuna

1. Lukitusta avatessaan tiimin ylläpitäjä valitsee **Anna agentin työskennellä, kun kukaan ei ole paikalla**.
2. Valitse 8, 12 tai 24 tuntia.
3. Lue alla oleva varoitus ja rastita sen valintaruutu. Ruutu on aluksi tyhjä, ja ikkuna avautuu vasta, kun se on rastitettu. Hyväksynnästä kirjataan tekstin versio, aika, käyttäjä ja organisaatio. Uusi tekstiversio on hyväksyttävä uudelleen ennen seuraavaa käyttöä.

Aikaikkunan aikana:

- Suorittaja avaa työmuistiinsa hyväksytyt koneet ja säilöt sekä konfiguraation SSH-avaimen ja asetukset ([lisätiedot](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Hyväksyntä on sinetöitynä tilipalvelimella, kunnes se vanhenee.
- Se ajaa tarkistukset tiimin aikavälein ja tekee vain automaattisesti turvalliset korjaukset.
- Kaikki muut korjaukset ja kaikki valinnat, joissa tietoja voisi menettää, odottavat kysymyskortteina automaattisessa keskustelussa, ja tiimin ylläpitäjät saavat ilmoituksen ja hälytyksen.
- Suorittaja raportoi 2 minuutin välein. Jos ikkuna on hiljaa 10 minuuttia, se merkitään pysähtyneeksi, avataan löydös agentin pysähtymisestä, ja ikkunan avanneelle ylläpitäjälle ja tiimin ylläpitäjille lähetetään hälytys.

## Ikkunan päättyminen

Suorittaja ei aloita uutta työtä ja pyytää ikkunan avannutta ylläpitäjää valitsemaan toisen kahdesta vaihtoehdosta. **Jatka, kunnes nykyinen tehtävä valmistuu (enintään 2 tuntia)** antaa käynnissä olevan tehtävän jatkua, kunnes se on valmis, kuitenkin enintään hyväksynnän vanhenemiseen asti, ja poistaa sitten kontin. **Poista kontti nyt** poistaa sen heti. Kun työ on päättynyt, suorittaja poistaa muistista konfiguraation avatut osat. Agentin keskusteluhistoria säilytetään.

## Riskit

Kun kukaan ei valvo, agentti voi pysäyttää palvelun, poistaa tietoja, joihin korjaus vaikuttaa tai tehdä väärän muutoksen. Rediacc käyttää tekoälyä, ja tekoäly voi tehdä virheitä. Rediaccin käyttöehdot koskevat kaikkea, mitä agentti tekee ikkunan aikana.

Aikaikkuna, lupa tai valtuutus ei koskaan kata vaiheita, joissa tietoja voi menettää. Jokainen niistä esittää oman kysymyksensä, kun se suoritetaan. Tila pysyy kaikissa asennuksissa pois käytöstä, kunnes Rediacc on merkinnyt voimassa olevan suostumustekstin tarkastetuksi, ja siihen asti valinta on poistettu käytöstä tästä syystä.

## Koneavain

Organisaation omistaja voi ottaa käyttöön avaimen, joka on koneen hallussa, valvomattomia tarkistuksia varten ilman aikaikkunaa. Se avaa hyväksytyt koneet ja säilöt sekä konfiguraation SSH-avaimen ja asetukset, eikä sillä ole hallussaan organisaation avainta. Sillä on sama automaattisesti turvallisten korjausten rajaus ja sama tarkastusehto.

Vaaraa koskeva teksti on tiukempi: siihen asti, kun avain mitätöidään tai se vanhenee (enintään 30 päivän kuluttua), koneella oleva avain voi avata hyväksytyt koneet ja säilöt salaisuuksineen. Hyväksyntä kirjataan erikseen, ja avain näkyy luettelossa **Mitätöi**-painikkeen kanssa. Varastettu avain on tietoturvaloukkaus, ja omistajalle ilmoitetaan siitä tietoturvaloukkauksen ilmoituksella. Ota se käyttöön vain koneella, johon luotetaan fyysisesti ja hallinnollisesti.

## Aiheeseen liittyvää

- [Agenttitoiminnot](/fi/docs/agentic-operations)
- [Tietoturvatiedotteet](/fi/docs/security-advisories)
- [Turvallisuusmalli](/fi/docs/security-model)
