---
title: "Mitä vaatimustenmukaisuus todella edellyttää"
description: "Miten Rediaccin itse ylläpidettävä arkkitehtuuri vastaa keskeisiä vaatimustenmukaisuuden viitekehyksiä ja missä vastuu jää asiakkaalle."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: fi
sourceHash: "3ac5b816ec5cb564"
---

Rediacc toimii asiakkaan omilla koneilla. Säilöjen data pysyy näillä koneilla haarauttamisen ja käyttöönottojen aikana, ja asiakas on sekä sen rekisterinpitäjä että käsittelijä. Rediacc on käsittelijä siltä osin, mitä [Rediaccin ylläpitämä komentopalvelu](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja tekoälychat lukevat, kun asiakas käyttää niitä. Rediaccin ylläpitämät varmuuskopiot tallennetaan salattuina, ja avaimet ovat asiakkaalla. Tämän osion sivut yhdistävät Rediaccin tekniset ominaisuudet tiettyihin säädöksiin ja linkittävät virallisiin teksteihin.

Sivut kuvaavat, miten arkkitehtuuri tukee vaatimusta. Mikään niistä ei ole oikeudellista neuvontaa eikä sertifiointi. Käytännöt, menettelyt, koulutus ja ulkopuoliset auditoinnit ovat edelleen asiakkaan työtä.

## Viitekehykset

| Viitekehys | Soveltamisala | Sivu |
|-----------|-------|------|
| GDPR | EU:n tietosuoja | [GDPR](/fi/docs/legal-gdpr) |
| SOC 2 | Trust Services -kriteerit | [SOC 2](/fi/docs/legal-soc2) |
| HIPAA | Terveystiedot Yhdysvalloissa | [HIPAA](/fi/docs/legal-hipaa) |
| CCPA | Kalifornian tietosuojaoikeudet | [CCPA](/fi/docs/legal-ccpa) |
| ISO 27001 | Tietoturvan hallintakeinot | [ISO 27001](/fi/docs/legal-iso27001) |
| PCI DSS | Maksukorttitiedot | [PCI DSS](/fi/docs/legal-pci-dss) |
| NIS2 ja DORA | EU:n kyberturvallisuus ja finanssialan häiriönsietokyky | [NIS2 ja DORA](/fi/docs/legal-nis2-dora) |
| Tietojen sijaintia koskevat lait | PIPL, LGPD, KVKK, PIPA ja muut | [Tietosuvereniteetti](/fi/docs/legal-data-sovereignty) |

## Yhteinen perusta

Jokainen viitekehyssivu pohjautuu samoihin ominaisuuksiin.

- **Salaus levossa.** Jokainen säilö salataan levossa omalla avaimellaan. Säilöjen tunnistetietoja säilytetään asiakkaan konfiguraatiossa.
- **Eristys.** Jokainen säilö toimii omassa Docker-daemonissaan, jolla on oma verkko, joten eri säilöjen kontit eivät viesti keskenään.
- **Paikalliset haaraumat.** `rdc repo fork` tekee samalle koneelle kopion sekunneissa ilman verkkosiirtoa.
- **Salattu varmuuskopiointi.** `rdc repo push` ja `rdc repo pull` siirtävät salattuja taltioita SSH:n yli. Katso [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations).
- **Auditointiloki.** Todennus, API-tunnukset, konfiguraatiovaraston toiminnot, lisensointi ja CLI:n konetoiminnot kirjataan. Organisaation ylläpitäjät lukevat ne portaalin Tapahtumat-sivulla. Vienti toimitetaan pyynnöstä tuen kautta.
- **Valinnainen konfiguraatiovarasto.** Konfiguraatiot salataan asiakaspäässä ennen lähettämistä, ja palvelimella on vain salattua dataa. Katso [Konfiguraatiovarasto](/fi/docs/config-storage).
- **Näyttö poikkeamista.** Maksullisissa paketeissa on lisäksi poikkeamien määräajat. Säilökohtaiset liikennetietueet ovat suunnitteilla eivätkä vielä saatavilla Rediaccin ylläpitämillä tileillä. Katso [Poikkeamiin reagointi](/fi/docs/incident-response).

## Mitä tämä ei kata

Tilipalvelua (portaali, lisensointi, auditointiloki, konfiguraatiovarasto) ylläpitää Rediacc Cloudflaren alustalla (Cloudflare on yhdysvaltalainen yritys), ja palvelu käsittelee tilitietoja, kuten jäsenten sähköpostiosoitteita ja auditointitapahtumia. Valittu alue määrää, missä nämä tiedot sijaitsevat: katso [Data-alueet](/fi/docs/data-regions).

## Ehtojen hyväksyminen

Käyttöehdot-sivu osoitteessa **/account/terms** tallentaa sen, että jäsen on hyväksynyt voimassa olevat käyttöehdot. Se tulee näkyviin, kun uusi versio astuu voimaan. Jos tili on jo hyväksynyt ehdot, sivulla näkyy hyväksytty versio ja **Jatka**-painike.

- **Hyväksy ja jatka** tallentaa voimassa olevan version hyväksynnän ja palaa pyydetylle sivulle.
- **Tarkista** avaa julkaistut Käyttöehdot ja Tietosuojaselosteen. Painike on päivitysilmoituksessa ja tilin asetusten kortilla Oikeudelliset tiedot. Kortilla luetellaan myös kaikki julkaistut versiot ja päivämäärä, jolloin jäsen on hyväksynyt ehdot.

## Aiheeseen liittyvää

- [Arkkitehtuuri](/fi/docs/architecture)
- [Säilöt](/fi/docs/repositories)
- [Tilin turvallisuus ja API](/fi/docs/account-security)
