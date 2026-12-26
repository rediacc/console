---
title: "Tietosuvereniteetti"
description: "Miten Rediaccin itse ylläpidettävä arkkitehtuuri tukee tietojen sijaintia ja suvereniteettia koskevia vaatimuksia eri lainkäyttöalueilla."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: fi
sourceHash: "3326dac0ddf1fdf6"
---

Monet maat edellyttävät, että henkilötiedot tallennetaan ja käsitellään maan rajojen sisäpuolella, tai rajoittavat tietojen siirtoa ulkomaille. Rediaccissa säilöjen tiedot pysyvät asiakkaan valitsemilla koneilla, joten kun koneet sijoitetaan vaaditulle lainkäyttöalueelle, tiedot pysyvät siellä. Haaraumat tehdään samalla koneella, ja varmuuskopiot menevät Rediaccin ylläpitämään varmuuskopiovarastoon tai asiakkaan määrittämiin kohteisiin.

Tällä sivulla luetellaan asiaan liittyvät lait. Se, täyttääkö tietty käyttöönotto lain vaatimukset, riippuu koneiden ja varmuuskopiokohteiden sijainnista, josta asiakas päättää.

## Mitä itse ylläpitäminen muuttaa

| Ominaisuus | Isännöity SaaS | Itse ylläpidettävä Rediacc |
|----------|-------------|---------------------|
| Säilöjen tietojen sijainti | Palveluntarjoajan datakeskukset | Asiakkaan koneet |
| Säilöjen tietojen siirto rajan yli | Riippuu palveluntarjoajasta | Käytössä olevia tietoja ei siirretä, lukuun ottamatta sitä, mitä [Rediaccin ylläpitämä komentopalvelu](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja tekoälychat lukevat. Rediacc AI:ta käytettäessä keskustelut menevät Anthropicille. Se voi käsitellä niitä Yhdysvalloissa, Euroopassa, Aasiassa ja Australiassa, ja se tallentaa tiedot Yhdysvalloissa. Varmuuskopiot menevät tilin alueelle tai asiakkaan valitsemaan kohteeseen |
| Salauksen tunnistetiedot | Usein palveluntarjoajan hallinnassa | Säilytetään asiakkaan konfiguraatiossa |
| Testikopiot | Voivat päätyä asiakkaan hallinnan ulkopuolelle | Haarauma samalla koneella |

## Mikä ei ole paikallista

Rediaccin tilipalvelua (portaali, lisensointi, auditointiloki, valinnainen konfiguraatiovarasto) ylläpitää Rediacc alueella, joka valitaan rekisteröityessä. Siellä on tilitiedot, salatut konfiguraatioblobit ja, kun Rediaccin varmuuskopiotila on käytössä, salatut varmuuskopiot. Se ei pysty lukemaan niissä olevia säilöjen tietoja. [Rediaccin ylläpitämä komentopalvelu](/fi/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja tekoälychat ovat erilaisia: työnsä aikana ne käsittelevät komentoja, niiden tulostetta ja lukemaansa luettavassa muodossa. Kunkin tietotyypin sijainti ja se, mitkä sijoittelut taataan ja mitkä toteutetaan parhaan kyvyn mukaan, kerrotaan sivulla [Data-alueet](/fi/docs/data-regions).

Palvelu toimii yhdysvaltalaisen Cloudflare-yhtiön alustalla, ellei asiakas käytä sitä omalla palvelimellaan. EU-alueella konfiguraatiot, Rediaccin ylläpitämät varmuuskopiot ja auditointitiedostot tallennetaan EU:hun. Konfiguraatiot ja varmuuskopiot salataan asiakkaan hallussa olevilla avaimilla; tilitiedot ovat Cloudflarella luettavissa. Jokaisessa paketissa, johon kuuluu tili, tilipalvelua voi sen sijaan käyttää omalla palvelimella: katso [On-premise-asennus](/fi/docs/on-premise). Tällainen palvelin tarvitsee Rediaccin allekirjoittaman varmenteen. Kun varmenne on vanhentunut, koneet eivät hyväksy tältä palvelimelta uusia eivätkä uusittuja lisenssejä. Myös säilöjen kopiointi ja siirtäminen odottavat, kunnes varmenne on uusittu. Käynnissä olevat sovellukset jatkavat toimintaansa.

## Lainkäyttöalueet

Jokaisella rivillä on laki ja sen sääntötyyppi, johon itse ylläpitäminen vastaa. Tarkista voimassa oleva teksti ennen kuin tukeudut siihen.

| Lainkäyttöalue | Laki | Keskeinen sääntö |
|--------------|-----|---------------|
| Euroopan unioni | [GDPR](https://gdpr-info.eu/) | Siirrot EU:n/ETA:n ulkopuolelle vaativat siirtoperusteen. Katso [GDPR-vaatimustenmukaisuus](/fi/docs/legal-gdpr). |
| Kiina | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Rajat ylittävät siirrot voivat edellyttää turvallisuusarviointia. |
| Brasilia | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Turvatoimet ja rajoitetut kansainväliset siirrot. |
| Intia | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Hallitus voi rajoittaa siirtoja nimeämiinsä maihin. |
| Turkki | [KVKK](https://kvkk.gov.tr/en/) | Kansainvälisiä siirtoja on rajoitettu. |
| Etelä-Korea | [PIPA](https://www.pipc.go.kr/eng/index.do) | Henkilötietojen salaus tallennettaessa ja siirrettäessä. |
| Japani | [APPI](https://www.ppc.go.jp/en/legal/) | Siirrot vaativat riittävän suojan vastaanottajalla. |
| Australia | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 tietojen luovuttamisesta ulkomaille ja APP 11 turvallisuudesta. |
| Yhdistyneet arabiemiirikunnat | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Turvatoimet ja rajoitetut siirrot. |
| Saudi-Arabia | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Siirtorajoitukset ja odotukset tietojen säilyttämisestä maassa. |
| Singapore | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Kohtuullinen turvallisuus ja siirtorajoitukset. |
| Venäjä | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Venäjän kansalaisten henkilötiedot tallennetaan Venäjällä oleville palvelimille. |

Lakeihin, jotka edellyttävät salausta tai turvatoimia, Rediacc tarjoaa teknisiksi toimenpiteiksi säilökohtaisen salauksen levossa ja säilökohtaisen eristyksen.

## Tietojen pitäminen lainkäyttöalueella

1. Käytä koneita vaaditussa maassa tai vaaditulla alueella.
2. Ohjaa varmuuskopiokohteet saman lainkäyttöalueen tallennustilaan. Katso [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations).
3. Valitse lakisääteistä vaatimusta vastaava tilin alue. Valinta on pysyvä.

## Aiheeseen liittyvää

- [Vaatimustenmukaisuuden yleiskatsaus](/fi/docs/legal-overview)
- [Data-alueet](/fi/docs/data-regions)
- [GDPR-vaatimustenmukaisuus](/fi/docs/legal-gdpr)
