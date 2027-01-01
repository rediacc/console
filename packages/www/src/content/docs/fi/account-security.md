---
title: "Tilin turvallisuus ja API"
description: "Kirjautumistavat, API-tunnukset, istunnot, käyttöoikeusmalli ja CLI:n todennus."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: fi
sourceHash: "a28aac8898e51ee2"
---

# Tilin turvallisuus ja API

Rediacc todentaa ihmiset portaalissa, skriptit ja agentit API-tunnuksilla ja CLI:n laitekoodilla. Se, mitä kukin saa tehdä, ratkeaa kolmessa käyttöoikeuskerroksessa.

## Kirjautumistavat

![Todennuksen kulku](/img/account-auth-flow.svg)

- **Salasana.** Sähköpostiosoite ja salasana.
- **Kirjautumislinkki.** Sähköpostiin lähetettävä salasanaton linkki, joka on voimassa 15 minuuttia.
- **Kaksivaiheinen todennus.** Todennussovellus (TOTP) ja varakoodit. Kun 2FA on käytössä, kirjautumiseen tarvitaan salasana tai kirjautumislinkki ja 6-numeroinen koodi.
- **Linkitetyt tilit.** Kohdassa **Asetukset** linkitetyllä Google-, GitHub-, Microsoft- tai GitLab-tilillä voi kirjautua sisään ilman salasanaa. Näin alkaneen istunnon on osoitettava paikallinen todennustekijä, esimerkiksi todennussovelluksen koodi, ennen kuin se voi muuttaa kirjautumistietoja. Katso [Kertakirjautuminen ja linkitetyt tilit](/fi/docs/single-sign-on).

Hallitse profiilia, salasanaa ja 2FA:ta sivulla [Tapahtumat, istunnot ja asetukset](/fi/docs/account-security-activity).

Kun kaksivaiheisen todennuksen käyttöönotto on näyttänyt varakoodit, painike **Olen tallentanut koodini** kirjaa, että ne ovat tallessa. Saman voi tehdä myöhemmin tilin asetusten painikkeella **Vahvista varakoodit**. Vahvistus nollautuu, kun koodit luodaan uudelleen, ja tietoturvan tarkistuslistan rivi Varakoodit on tallennettu muuttuu sen mukana. Organisaation omistajat ja ylläpitäjät näkevät jäsenten kaksivaiheisen todennuksen tilan sivulla [Organisaation suojaus](/fi/docs/organization-security).

## API-tunnukset

API-tunnuksilla todennetaan koneiden väliset toiminnot, kuten lisenssin aktivointi ja tilan tarkistukset.

![API-tunnuksen elinkaari](/img/account-api-token-lifecycle.svg)

1. Avaa portaalissa **Tunnukset** ja valitse **+ Luo tunnus**.
2. Valitse käyttöalueet ja halutessasi tiimi.
3. Kopioi tunnus. Arvo näytetään vain kerran.

Tunnus sidotaan ensimmäisen pyyntönsä IP-osoitteeseen, sen voi rajata yhteen tiimiin, ja se mitätöidään, kun sen luoja poistuu organisaatiosta.

### Kun IP-osoite muuttuu

Tunnus hylätään muista osoitteista kuin omastaan, esimerkiksi sen jälkeen kun internetpalveluntarjoaja on antanut uuden osoitteen.

- **Vuorovaikutteinen pääte, 2FA käytössä.** CLI pyytää 6-numeroisen koodin, siirtää tunnuksen uuteen osoitteeseen ja toistaa komennon. Varakoodit eivät kelpaa siirtoon.
- **Skriptit ja CI.** Komento epäonnistuu ja nimeää kaksi korjaustapaa: aja mikä tahansa `rdc`-komento kerran vuorovaikutteisessa päätteessä, esimerkiksi `rdc auth status`, ja anna koodi, tai aja `rdc auth login`.
- **2FA pois käytöstä.** Tunnusta ei voi siirtää. `rdc auth login` antaa uuden.
- **Väärät koodit.** 5 väärää koodia 15 minuutin sisällä lukitsee siirron ensin 5 minuutiksi ja sen jälkeen joka kerta kaksi kertaa pidemmäksi ajaksi, enintään 1 tunniksi. 4 lukituksen jälkeen tunnusta ei voi siirtää ennen seuraavaa `rdc auth login` -komentoa.

Jokainen siirto näkyy portaalin tapahtumalokissa, vanha ja uusi osoite mukaan lukien.

## Kirjaudu CLI:hin

```bash
rdc auth login
```

Komento tulostaa koodin ja osoitteen, esimerkiksi `/account/authorize`. Kirjautuminen valmistuu, kun koodi hyväksytään selaimessa, joten tämä toimii myös näytöttömillä koneilla. Automaatiossa anna tunnus komennolla `rdc auth login --token -` tai aseta `REDIACC_TOKEN`.

[Konfiguraatiovarasto](/fi/docs/config-storage) käyttää erillistä hyväksyntää, joka on sidottu sisään kirjautuneeseen tiliin ja vanhenee 10 minuutin kuluttua. [Turvallisuusmalli](/fi/docs/security-model) kertoo, kuka näkee mitä.

## Istunnot

| Istunto | Voimassaoloaika | Uusiminen |
|---|---|---|
| Käyttöistunto (access) | 15 minuuttia | Automaattisesti päivitysistunnon kautta |
| Päivitysistunto (refresh) | 7 päivää | Vaihdetaan jokaisella käyttökerralla |
| Korotettu istunto | 10 minuuttia | Vaatii uudelleentodennuksen |

Korotetut istunnot suojaavat arkaluonteisia toimintoja: salasanan ja sähköpostiosoitteen vaihtoa, 2FA:n käyttöönottoa, omistajuuden siirtoja ja tietoja tuhoavia ylläpitotoimia.

## Käyttöoikeuskerrokset

![Käyttöoikeuksien kulku](/img/account-permission-flow.svg)

1. **Järjestelmärooli.** Pääsy järjestelmän ylläpitoon.
2. **Organisaatiorooli.** Omistaja, ylläpitäjä tai jäsen.
3. **Tiimirooli.** Tiimin ylläpitäjä tai jäsen. Organisaation omistajat ja ylläpitäjät ohittavat tiimitarkistukset.

Tiimin resurssiin kohdistuvan pyynnön on läpäistävä jokainen sitä koskeva kerros.

## Tekoälyagentit

`rdc` luokittelee jokaisen kutsun ihmisen tai agentin tekemäksi ympäristön merkkien ja prosessien periytymisketjun perusteella. Agentit saavat suppeammat oikeudet, ja jokainen päätös kirjoitetaan CLI:n paikalliseen auditointilokiin, joka on tiedosto sillä koneella, jolla `rdc` ajetaan. Tarkista loki komennolla `rdc config audit verify`. Koko taulukko on sivulla [Tekoälyagenttien turvallisuus ja suojakaiteet](/fi/docs/ai-agents-safety).

## Aiheeseen liittyvää

- [Tilin hallinta](/fi/docs/account-management)
- [Tapahtumat, istunnot ja asetukset](/fi/docs/account-security-activity)
- [Kertakirjautuminen ja linkitetyt tilit](/fi/docs/single-sign-on)
- [Turvallisuusmalli](/fi/docs/security-model)
- [Julkaisukanavat](/fi/docs/release-channels)
