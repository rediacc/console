---
title: Turvallisuusmalli
description: Kuka näkee mitäkin konfiguraatiovarastossa, miten avaimet rajataan, miten vaaralliset komennot hyväksytään ja mitä voidaan palauttaa.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: fi
sourceHash: "3b5fc7f8d9da3501"
---

# Turvallisuusmalli

Tällä sivulla kerrotaan, mitä konfiguraatiovarasto suojaa, mikä avain avaa mitä, miten vaaralliset komennot hyväksytään ja mitä voidaan palauttaa. Käyttöönotto kuvataan sivulla [Konfiguraatiovarasto](/fi/docs/config-storage); istunnot ja tunnukset sivulla [Tilin turvallisuus ja API](/fi/docs/account-security).

## Sääntö

Yksi organisaation avain salaa kaikkien tiimien konfiguraatiot, tai tiimikohtainen avain, kun [tiimien eristys](/fi/docs/config-storage#team-isolation) on päällä. Palvelin tallentaa vain salatekstiä. Sillä ei koskaan ole mitään näistä avaimista, jäsenen avaussalaisuutta eikä jäsenen yksityistä avainta, joten se ei voi purkaa konfiguraation salausta. Rediaccin ylläpitämä komentopalvelu avaa työnsä aikana konfiguraation osia työmuistiinsa. Tekoälychattia varten se on koko konfiguraatio, mutta tekoälypalveluntarjoajien avaimista vain käytössä oleva. [Mitä se avaa ja kuinka pitkäksi aikaa](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Kuka näkee mitäkin

![Avainhierarkia](/img/security-key-hierarchy.svg)

![Kuka näkee konfiguraation sisällön](/img/security-who-can-see.svg)

| Hyökkääjällä on | Näkee konfiguraation sisällön | Miksi |
|---|---|---|
| Vain tietokannan kopio | Ei | Konfiguraatiotietoja ei tallenneta tietokantaan |
| Tietokanta ja objektitallennus | Ei | Palvelimen omat kerrokset eivät riitä ilman jäsenen avausavainta |
| Koko palvelin murrettuna | Ei tallennettujen tietojen perusteella | Palvelimella ei ole organisaation avainta, avaussalaisuutta eikä yksityistä avainta. Muutettua verkkosovellusta tarjoava palvelin voi käyttää avainta sinä aikana, kun konfiguraation lukitus on avattu ([Mitä mikään rakenne ei voi estää](/fi/docs/security-model-console#what-no-design-can-stop)) |
| Poistetun jäsenen laite | Sen, mitä oli jo noudettu | Seuraava avaimen vaihto ei anna hänelle mitään |
| Vuotanut agentin tunnistetieto | Enintään yhden konfiguraation kyseisenä käyttäjänä | Katso [Turvallisuusmalli: agentit ja käytäntö](/fi/docs/security-model-agents) |

Palvelin näkee silti metatiedot (konfiguraatioiden tunnisteet, tiimit, versiot, aikaleimat, koot) ja voi evätä tai viivästää pyyntöjä ja poistaa konfiguraatioita. Jokainen tallennettu blob on sidottu varastoonsa, konfiguraatioonsa, tiimiinsä ja versioonsa, joten palvelin ei voi vaihtaa tai muokata sitä niin, ettei sitä havaittaisi, ja CLI hylkää version, joka on vanhempi kuin jo nähty.

## Avainten rajaus

![Avainten rajaus](/img/security-key-scope.svg)

- Oletuksena yksi konfiguraatiovarasto ja yksi organisaation avain organisaatiota kohti. Tiimit ovat silloin palvelinpuolen pääsynvalvontaa, eivät erillisiä avaimia. Kun [tiimien eristys](/fi/docs/config-storage#team-isolation) on käytössä, jokaisella tiimillä on oma varasto ja oma avain.
- Jokaisella jäsenellä on henkilökohtainen avain, jolla pääsee organisaation avaimeen, ja jokainen jäsenen avaustavoista, avausavain tai palautuskoodi, avaa sen.
- Jokaisella konfiguraatiolla on oma sisältöavaimensa, joten yhden konfiguraation valtuutus ei avaa muita.
- Konesalaisuus rekisteröi yhden näytöttömän koneen ja toimii sen luoneen jäsenen nimissä.

## Hyväksynnät ja pääsyavaimet

Jokainen vaarallinen komento vaatii yhden hyväksyntäavaimen kosketuksen, ja organisaatio voi sallia määräaikaisia poikkeuksia. Roolit ja tilat kuvataan sivulla [Turvallisuusmalli: hyväksynnät, avaimen vaihto ja palautus](/fi/docs/security-model-approvals). Jokainen jäsen säilyttää palautuskoodin. Erillistä hyväksyntäavainta toisella laitteella suositellaan.

## Käytäntö

Organisaation käytäntö, jota tiimin käytäntö rajaa, on yläraja sille, mitä agentti saa tehdä. Se tallennetaan salattuna, joten palvelin ei voi lukea sitä. Vain omistajat ja ylläpitäjät (sekä tiimien ylläpitäjät omalle tiimilleen) voivat kirjoittaa sen, ja siihen vaaditaan kaksivaiheinen todennus (2FA), korotettu istunto ja hyväksyntä. Lisätietoja on sivulla [Turvallisuusmalli: agentit ja käytäntö](/fi/docs/security-model-agents#policy).

## Agentit ja etä-MCP

Etä-MCP:n URL-osoite nimeää valtuutuksen eikä sisällä avainta. Tunnistetieto kulkee otsakkeessa, ja URL-osoitteessa oleva tunnistetieto hylätään. Valtuutus vanhenee oletuksena 7 päivän kuluttua. Vuotanut tunnistetieto toimii kyseisenä käyttäjänä tuossa yhdessä konfiguraatiossa, kunnes valtuutus vanhenee tai mitätöidään. Lisätietoja on sivulla [Turvallisuusmalli: agentit ja käytäntö](/fi/docs/security-model-agents#agents-and-remote-mcp).

## Avaimen vaihto

Organisaation avaimen vaihtaminen salaa jokaisen konfiguraation uudella avaimella, eivätkä poistetut jäsenet saa mitään ([lisätietoja](/fi/docs/security-model-approvals#key-change)).

## Mitä voidaan palauttaa

Kadonnut laite tai kadonnut avausavain voidaan korvata palautussarjalla. Omistaja tai ylläpitäjä lisää uudelleen jäsenen, joka on menettänyt kaiken. Jos viimeinen avaimen haltija menettää kaiken, mitään ei voida palauttaa. Katso [palautus](/fi/docs/security-model-approvals#what-is-recoverable).

## Aiheeseen liittyvää

- [Turvallisuusmalli: agentit ja käytäntö](/fi/docs/security-model-agents)
- [Turvallisuusmalli: hyväksynnät, avaimen vaihto ja palautus](/fi/docs/security-model-approvals)
- [Turvallisuusmalli: konsoli, koneet ja selain](/fi/docs/security-model-console)
- [Konfiguraatiovarasto](/fi/docs/config-storage)
- [Tilin turvallisuus ja API](/fi/docs/account-security)
