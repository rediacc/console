---
title: "Turvallisuusmalli: hyväksynnät, avaimen vaihto ja palautus"
description: "Miksi jotkin komennot vaativat pääsyavaimen kosketuksen, miten ne sallitaan enintään 8 tunniksi, mitä avaimen vaihto tekee ja mitä voi palauttaa."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: fi
sourceHash: "5d78d032166fbd28"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Turvallisuusmalli: hyväksynnät, avaimen vaihto ja palautus

Tällä sivulla käsitellään lukituksen avaavat ja hyväksyvät pääsyavaimet, vaarallisten komentojen hyväksyntätilat, avaimen vaihto ja palautus. Laajempi malli kuvataan sivulla [Turvallisuusmalli](/fi/docs/security-model).

## Pääsyavainten roolit

| Rooli | Pääsyavain | Tarkoitus |
|---|---|---|
| Avausavain | PRF-pääsyavain: turva-avain, puhelin, iCloud Keychain, Google Password Manager, 1Password | Avaa konfiguraation |
| Hyväksyntäavain | Mikä tahansa pääsyavain, myös Bitwarden | Allekirjoittaa hyväksynnät; ei koskaan avaa konfiguraatiota |

Oletuksena yksi pääsyavain hoitaa molemmat, kun sillä voi avata lukituksen. Jäsen tai organisaatio voi vaatia erillisen hyväksyntäavaimen. Jokainen jäsen säilyttää palautuskoodin. Erillistä hyväksyntäavainta toisella laitteella suositellaan.

## Hyväksynnät

- **Turvallinen tila (oletus).** Yksi kosketus vaarallista komentoa kohti. Jokainen hyväksyntä allekirjoittaa täsmälleen kyseisen komennon ja on voimassa kerran.
- **Dangerously allow.** Organisaatio ottaa sen käyttöön (oletuksena pois päältä). Jäsen kytkee sen päälle vähintään 15 minuutiksi ja enintään 8 tunniksi. Sinä aikana vaaralliset komennot suoritetaan ilman kosketusta, lukuun ottamatta alla olevia poikkeuksia. Ilmoituspalkki näkyy sen ollessa päällä, ja se päättyy, kun konfiguraatio lukittuu.
- **Ei kuulu tilan piiriin.** Alkuperäisiin säilöihin kohdistuvat toimet ja kokonaisen säilön poistot kysytään myös silloin, kun Dangerously allow on päällä, eikä Dangerously allow kata tekoälyn ehdottamia komentoja. Tekoäly kysyy jäseneltä ennen joitakin vaiheita, ja muut vaiheet voidaan suorittaa kysymättä.
- **Ajastetut rutiinit.** Turvallisuustarkistukset, varmuuskopiot ja kuntotarkistukset tekevät vain ylläpitäjän ennalta hyväksymät korjaustyypit hyväksytyillä koneilla ja säilöissä. Kaikki muu odottaa ihmistä.

## Mitkä komennot pyytävät pääsyavainta

Verkkokonsolissa nämä komennot pyytävät pääsyavainta. Kaikki muut komennot suoritetaan ilman sitä. Esikatselu (`--dry-run` tai komento, joka vain esikatselee, kunnes `--apply` annetaan) ei muuta mitään eikä tarvitse pääsyavainta.

| Alue | Komennot |
|---|---|
| Säilöt | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Varmuuskopiot | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Koneet | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Klusterit ja tietovarastot | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfiguraatio ja holvi | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Muut | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Jotkin komennot pyytävät sitä vain tietyissä tapauksissa:

- **Alkuperäisessä säilössä, ei kopiossa:** `repo merge` ja `repo pull`.
- **Valitsimella, joka ostaa koneen:** `repo push --provision` ja `repo migrate --provision`.
- **Valitsimella, joka hävittää tietoja:** `ops up --discard-snapshots` ja `ops up --discard-disks`.
- **Valitsimella, joka antaa konetta koskevan komennon tehdä enemmän:** `machine repair --with-backup`, `machine repair --window-override` ja `machine restart-services --include-docker`.
- **Salasanalla koneen ensimmäistä kirjautumista varten:** `machine add --password`.

Luettelo kertoo, miten komento vahvistetaan, ei sitä, että jokaisen komennon voi suorittaa verkkokonsolissa.

### rdc päätteessä

Organisaatio voi asettaa `rdc`:n pyytämään pääsyavainta myös päätteessä. Asetus on **Pyydä pääsyavainta päätteessä** Organisaation suojaus -sivulla. Versiosta 5.0.0 lähtien luoduissa organisaatioissa se on aluksi käytössä, ja vanhemmissa se on aluksi pois käytöstä. Omistaja tai ylläpitäjä ottaa sen käyttöön vahvistettuaan henkilöllisyytensä ja poistaa sen käytöstä pääsyavaimella.

Kun asetus on käytössä:

- `rdc` pyytää pääsyavainta samoissa komennoissa kuin verkkokonsoli ja lisäksi silloin, kun komento näyttää salaisuuden (`--reveal`) tai liittää konfiguraation konesalaisuudella (`vault enable --machine-secret`).
- `rdc` tulostaa linkin ja täsmäytyskoodin. Avaa linkki selaimessa tai puhelimessa, vertaa koodia ja vahvista pääsyavaimella. Sen jälkeen komento jatkuu.
- Vain holvista tuleva konfiguraatio pyytää pääsyavainta. Konfiguraatio, joka on pelkkä tiedosto tietokoneella, ei pyydä sitä koskaan.
- Skripti, aikataulu ja konesalaisuudella liitetty tietokone eivät voi suorittaa näitä komentoja, koska kukaan ei ole vastaamassa. `rdc` pysähtyy heti virheeseen. Niille ainoa keino on poistaa asetus käytöstä koko organisaatiolta.
- Henkilö, jolla ei ole pääsyavainta, saa heti virheen. Hän lisää pääsyavaimen Holvi-sivulla ja suorittaa komennon uudelleen. Jos joku on organisaation ainoa omistaja eikä hänellä ole pääsyavainta, hän tekee ensin samoin, myös poistaakseen asetuksen käytöstä.

Asetus suojaa virheiltä. Se ei pysäytä sitä, jolla on hallussaan varastettu laite: versiota 5.0.0 vanhempi `rdc` ei pyydä pääsyavainta, ja muokattu versio voi jättää kysymyksen pois. Suojaa laitteet levyn salauksella ja näytön lukituksella, ja poista kadonnut laite heti.

## Avaimen vaihto

Organisaation avaimen vaihtamisella on neljä vaikutusta:

1. Jokainen nykyinen jäsen, jonka koodia ylläpitäjä on verrannut, saa uuden avaimen.
2. Jokainen konfiguraatio ja sen historia salataan uudella avaimella.
3. Palvelimen oma salaisuus korvataan.
4. Poistetut jäsenet eivät saa mitään.

Kahta koodia verrataan puhelussa tai kasvotusten: ylläpitäjä kirjoittaa kunkin jäsenen koodin, ja kukin jäsen kirjoittaa holvin koodin ennen uuden avaimen käyttöä. Palvelin ei näytä kumpaakaan koodia. Vaihtoehtoisesti organisaatio voi kutsua jokaisen jäsenen uudelleen avaimen vaihdon jälkeen.

## Mitä voidaan palauttaa

![Lukituksen avaamisen ja palautuksen reitit](/img/security-unlock-recovery.svg)

| Tilanne | Palautus |
|---|---|
| Kadonnut avausavain, erillinen hyväksyntäavain käsillä | Avaa lukitus palautussarjalla, poista kadonnut avain hyväksyntäavaimella ja lisää sitten uusi avausavain |
| Kadonnut avausavain, ei hyväksyntäavainta | Avaa lukitus palautussarjalla ja ilmoita avain kadonneeksi **Avainpaikat**-sivulla. Sen voi poistaa 3–7 päivän kuluttua, lisää sitten uusi avausavain |
| Kadonnut palautussarja | Luo se uudelleen toimivalla avausavaimella; vanha tuloste lakkaa toimimasta |
| Kaikki kadonnut | Omistaja tai ylläpitäjä lisää jäsenen uudelleen |
| Viimeinen avaimen haltija menettää kaiken | Ei voi palauttaa, minkä vuoksi pyydetään palautussarjaa ja toista avaimen haltijaa |
| Jäsen poistettu | Hänen avaimensa ja tunnuksensa poistuvat heti |

Palvelin epää avausavaimen poistamisen, jäsenen poistamisen tai jäsenen lähtemisen, jos sen jälkeen jäljelle jäisi alle kaksi avaimen haltijaa eikä palautuskoodia olisi.

## Aiheeseen liittyvää

- [Turvallisuusmalli](/fi/docs/security-model)
- [Tietoturvatiedotteet](/fi/docs/security-advisories#approvals)
- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
