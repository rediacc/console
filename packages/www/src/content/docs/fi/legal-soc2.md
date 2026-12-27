---
title: "SOC 2 -vaatimustenmukaisuus"
description: "Miten Rediaccin auditointiloki, muutosten työnkulku ja käyttöoikeuksien hallinta tukevat SOC 2 Trust Services Criteria -näyttöä."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: fi
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 on AICPA:n varmennuskehys. Tarkastaja testaa, toimivatko organisaation kontrollit viittä Trust Services Criteria -osa-aluetta vasten: turvallisuus, saatavuus, käsittelyn eheys, luottamuksellisuus ja tietosuoja. Viite: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediaccilla ei ole SOC 2 -raporttia itse ylläpidettäville työkaluille, eikä se voi tehdä organisaatiosta vaatimustenmukaista. Se tarjoaa tekniset kontrollit ja näytön, josta tarkastaja voi ottaa otoksia.

## Kriteerien vastaavuus

| Kriteeri | Rediaccin ominaisuus |
|----------|--------------------|
| Turvallisuus (CC6) | Säilökohtainen levossa olevan datan salaus, SSH-avaimeen perustuva pääsy koneille, yksi Docker-daemon ja verkko säilöä kohti. Tunnistetietoja säilytetään asiakkaan konfiguraatiossa. |
| Saatavuus (A1) | Salatut varmuuskopiot komennoilla `rdc repo push` ja `rdc repo pull` sekä haaraumat, joiden avulla voi palata aiempaan. Katso [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations). |
| Käsittelyn eheys (PI1) | Rediaccfilen `up`- ja `down`-koukut tekevät käyttöönotoista toistettavia. `rdc repo admin validate` tarkistaa säilön eheyden. |
| Luottamuksellisuus (C1) | Säilökohtainen salaus ja eristys. Konfiguraatiovarasto salataan asiakasohjelmassa, ja palvelimella on vain salattua dataa. |
| Tietosuoja (P1-P8) | Säilöjen tiedot pysyvät asiakkaan koneilla, lukuun ottamatta Rediaccin ylläpitämiä varmuuskopioita, jotka on salattu, ja sitä, mitä [Rediaccin ylläpitämä komentopalvelu](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja tekoälychat lukevat. Salauksen tunnistetietoja säilytetään asiakkaan konfiguraatiossa. |

## Kirjausketju

Auditointiloki tallentaa:

- **Todennus.** Sisään- ja uloskirjautuminen, salasanan vaihdot, kaksivaiheisen todennuksen muutokset ja istuntojen mitätöinti.
- **Valtuutus.** API-tunnusten luonti ja mitätöinti, roolimuutokset ja tiimijäsenyydet.
- **Konfiguraatio.** Konfiguraatiovaraston lähetykset ja haut, jäsenten hallinta ja epäonnistuneet käyttöyritykset.
- **Lisensointi.** Lisenssien myöntäminen ja jatkuvien tilausten muutokset.
- **Konetoiminnot.** Säilön luonti, käynnistys, pysäytys ja poisto, haarauttaminen, varmuuskopion lähetys ja haku, tiedostojen synkronointi ja pääteistunnot.

Organisaation ylläpitäjät suodattavat tyypin ja päivämäärän mukaan portaalin tapahtumasivulla ja vievät JSON-tiedot omiin työkaluihinsa. Katso [Tilin turvallisuus ja API](/fi/docs/account-security).

## Muutostenhallinta

Haarauma antaa tarkastettavan muutospolun tuotannon tilasta.

1. Haarauta tuotantosäilö komennolla `rdc repo fork`.
2. Tee muutos haaraumaan ja testaa se siellä.
3. Ylennä haarauma komennolla `rdc repo promote`.

Konetoiminnot kirjataan auditointilokiin aikaleiman ja toimijan identiteetin kanssa. Hyväksyntä- ja katselmointivaiheet ovat organisaation omaa prosessia, koska loki näyttää, mitä tehtiin, ei sitä, hyväksyttiinkö se.

## Käyttöoikeuksien hallinta

- **Koneet.** Todennus SSH-avaimilla.
- **API-tunnukset.** Rajatut oikeudet ja valinnainen IP-sidonta. Tunnukset mitätöidään, kun jäsen poistuu tiimistä.
- **Säilöt.** Pääsy yhteen säilöön ei anna pääsyä toiseen samalla koneella.
- **Konfiguraatiovarasto.** Vaihtuvat tunnukset ja jäsenen käyttöoikeuden välitön peruminen. Katso [Konfiguraatiovarasto](/fi/docs/config-storage).

## Organisaation suojausasetukset
<!-- proof: settings-controls -->

Omistajat ja ylläpitäjät asettavat nämä kontrollit koko organisaatiolle portaalin Organisaation suojaus -sivulla. Sivun vaatimustenmukaisuustietojen vienti luettelee jokaisen asetuksen sekä sen nykyisen arvon, arvon kullakin tietoturvatasolla ja alla olevat kriteerit, joten tarkastaja voi ottaa viennistä otoksia tätä taulukkoa vasten. Katso [Organisaation suojaus](/fi/docs/organization-security).

| Asetus | Viennin avain | SOC 2 -kriteerit |
|---|---|---|
| Vaadi kaksivaiheinen todennus | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Kaksivaiheisen todennuksen siirtymäaika (päivää) | `identity.twoFactorGraceDays` | CC6.1 |
| Istunnon toimettomuuskatkaisu (minuuttia) | `session.idleMinutes` | CC6.1 |
| Istunnon enimmäiskesto (tuntia) | `session.absoluteHours` | CC6.1 |
| API-tunnuksen enimmäisaika (päivää) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API-tunnusten on vanhennuttava | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Agentin valtuutuksen enimmäisaika (päivää) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Yhdistetyt tekoälyt eivät saa pyytää alkuperäisten poistamista | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Valvomattoman aikaikkunan enimmäisaika (tuntia) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Pakolliset tietoturvaviestit | `notice.mandatorySecurityMails` | CC7.2 |
| Kutsuttavat verkkotunnukset | `membership.inviteDomains` | CC6.2 |
| Varaston toimettomuuslukon enimmäisaika (minuuttia) | `config.maxIdleLockMinutes` | CC6.1 |
| Hyväksyntäikkunan enimmäisaika (minuuttia) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Dangerously allow -tila | `config.dangerousAllow` | CC6.3, CC8.1 |
| Kutsu uudelleen avaimen vaihdon jälkeen | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Lisävahvistuksen vähimmäistaso | `config.stepupMinimum` | CC6.1 |
| Estetyt tekoälytilat | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSH-kulkuluvan aikaraja (päivää) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Säilön siirtyminen toiselle organisaatiolle | `repository.takeover` | CC6.2, CC6.3 |
| Avoimin tila, jossa sovelluksen kopio voi käynnistyä | `exposure.copiesStart` | CC6.1, CC6.6 |
| Jokaisen sovelluksen automaattinen sulkeminen kriittisen aukon takia | `exposure.autoClose` | CC6.6, CC7.3 |
| Sovelluksen avoimin tila (ei vielä tarjolla) | `exposure.appState` | CC6.6 |
| Vaadi pääsyavain avaamiseen | `config.requirePasskey` | CC6.1 |
| Erillinen hyväksyntäavain | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Tiimien eristys | `config.teamIsolation` | CC6.1, CC6.3 |
| Tietoturvayhteyshenkilö | `notice.securityContact` | CC7.3 |

## Aiheeseen liittyvää

- [Vaatimustenmukaisuuden yleiskatsaus](/fi/docs/legal-overview)
- [Turvallisuusmalli](/fi/docs/security-model)
- [Säilöt](/fi/docs/repositories)
