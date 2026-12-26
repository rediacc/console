---
title: "HIPAA-vaatimustenmukaisuus"
description: "Miten Rediaccin salaus- ja eristysarkkitehtuuri vastaa HIPAA:n suojatoimivaatimuksia terveystietojen suojaamiseksi."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: fi
sourceHash: "25d5c42c279aecac"
---

Health Insurance Portability and Accountability Act (HIPAA) asettaa Yhdysvaltain vaatimukset suojattujen terveystietojen (PHI) turvaamiselle, kun niitä säilyttävät lain piiriin kuuluvat toimijat ja niiden liikekumppanit. Koko teksti: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc tarjoaa teknisiä suojatoimia. HIPAA-vaatimustenmukaisuus edellyttää lisäksi käytäntöjä, riskianalyysia, koulutusta ja sopimuksia, joita mikään ohjelmisto ei tarjoa.

## Tekniset suojatoimet

| Vaatimus | Viite | Rediaccin ominaisuus |
|-------------|-----------|--------------------|
| Pääsynhallinta | 45 CFR 164.312(a) | SSH-avaintodennus, rajatut API-tunnukset IP-sidonnalla, säilöjen eristys toisistaan. |
| Auditointikontrollit | 45 CFR 164.312(b) | Auditointiloki kattaa todentamisen, API-tunnukset, konfiguraatiovaraston, lisensoinnin ja koneiden toiminnot, käyttäjä- ja tiimikohtaisella tarkastelulla ja JSON-viennillä. |
| Eheys | 45 CFR 164.312(c) | Haaraumat säilyttävät kopion alkuperäisestä datasta ennen muutosta. `rdc repo admin validate` tarkistaa salatun säilön, sen tiedostojärjestelmän ja sen konfiguraation. |
| Salaus | 45 CFR 164.312(a)(2)(iv) | Jokainen säilö on salattu levossa omalla avaimellaan. Konfiguraatiovarasto salataan asiakasohjelmassa. |
| Siirron turvallisuus | 45 CFR 164.312(e) | Etätoiminnot kulkevat SSH:n yli, ja varmuuskopioinnit siirtävät salattuja taltioita. |

## Hallinnolliset ja fyysiset suojatoimet

| Vaatimus | Rediaccin ominaisuus |
|-------------|--------------------|
| Henkilöstön pääsy | Rajatut API-tunnukset ja tiimiperusteinen pääsy, jossa tunnukset mitätöidään, kun jäsen poistetaan tiimistä. |
| Tietoturvapoikkeamat | Auditointiloki kirjaa, kuka teki mitä niissä toiminnoissa, jotka se kattaa. Maksullisten pakettien liikennetietueet, jotka näyttävät määrän ja kohteen eivätkä sisältöä, ovat suunnitteilla eivätkä vielä saatavilla Rediaccin ylläpitämillä tileillä. HIPAA-kohtaista raporttia ei tuoteta. |
| Valmiussuunnittelu | Salattu varmuuskopiointi useisiin kohteisiin komennoilla `rdc repo push` ja `rdc repo pull` sekä haaraumat toipumiseen. |
| Tilojen ja laitteiden turvallisuus | Asiakas hallitsee koneita. Irrotettu säilö on salattu taltio, jota ei voi lukea ilman tunnistetietoja. |

## Business Associate Agreement -sopimukset

Rediaccin ohjelmisto toimii asiakkaan infrastruktuurissa. Säilöjen data ei kulje Rediaccin järjestelmien läpi, lukuun ottamatta Rediaccin ylläpitämiä varmuuskopioita, jotka on salattu asiakkaan hallussa olevilla avaimilla, sekä sitä, mitä [Rediaccin ylläpitämä komentopalvelu](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja tekoälychat lukevat, kun asiakas käyttää niitä. Rediacc ei itse tarjoa BAA-sopimusta. Rediacc AI:ta ei saa käyttää terveystietojen kanssa. BAA tarvitaan tavallisesti infrastruktuurin tarjoajan kanssa, esimerkiksi pilvi- tai konesalipalvelun tarjoajan.

Valinnainen konfiguraatiovarasto synkronoi asiakasohjelmassa salatut konfiguraatiot Rediaccin tilipalvelimen kautta, joka ei pysty purkamaan niiden salausta. Se, tarvitseeko Rediaccin tilipalvelu BAA:n, riippuu siitä, mitä organisaatio siihen tallentaa. Pidä PHI poissa konfiguraatiomerkinnöistä, säilöjen nimistä ja tunnisteista, ja varmista tulkinta juristilta.

## Kehityskopiot

PHI:tä sisältävän säilön haarauma sisältää PHI:tä. Rediaccfilen `up()`-koukut voivat ajaa haaraumisen jälkeen organisaation omia skriptejä, jotka poistavat PHI:n ja tunnukset. Rediacc ei itse poista tunnistetietoja datasta, joten tarkista tulos ennen kuin kehittäjät käyttävät kopiota.

## Aiheeseen liittyvää

- [Vaatimustenmukaisuuden yleiskatsaus](/fi/docs/legal-overview)
- [Konfiguraatiovarasto](/fi/docs/config-storage)
- [Turvallisuusmalli](/fi/docs/security-model)
