---
title: "Salaisuudet, peittäminen ja haaraumat tekoälyagenteille"
description: "Miten --current-ennakkoehto, peitettyjen arvojen korvikkeet ja säilökohtaiset salaisuudet estävät tekoälyagenttia lukemasta tai korvaamasta tunnistetietoja, ja mitä haarauma silti perii."
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: fi
sourceHash: "3b6944cdcea76b02"
---

Arkaluonteiset muutokset noudattavat `passwd(1)`-sääntöä: salaisuuden voi vaihtaa vain todistamalla, että tietää nykyisen arvon. Ihmiset ja agentit kulkevat saman portin kautta, eikä sitä voi ohittaa näppäimistöllä. Salaisuudet myös peitetään luettaessa, joten agentti voi seurata arvoa näkemättä sitä.

## `--current`-ennakkoehto

1. Kutsuja antaa nykyisen selväkielisen arvon valitsimella `--current -` stdinin kautta.
2. CLI laskee siitä tiivisteen ja vertaa sitä tallennetun arvon tiivisteeseen.
3. Jos ne täsmäävät, muutos kirjoitetaan. Jos eivät, pyyntö hylätään ja siitä jää auditointimerkintä.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` lukee arvon stdinistä, jolloin se ei päädy komentotulkin historiaan eikä prosessiluetteloon. Yksi kutsu lukee yhden arvon, joten ensin vanha arvo poistetaan, ja sitten `--current null` kertoo, ettei arvoa ole. Säilökohtaisen salaisuuden kohdalla nämä kaksi komentoa ovat `rdc repo secret unset <repo> --key <KEY> --current -` ja `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Agentti, jolla ei ole koskaan ollut vanhaa arvoa, ei läpäise porttia. Portti estää huomaamattoman vaihtamisen, estää selväkielisen arvon onkimisen (tiivistevastaus ei sisällä sitä) ja huomaa tilanteen, jossa testiarvoa yritetään asettaa tuotannon komentotulkista.

Kun arvo pitää vaihtaa ilman vanhaa arvoa, ihminen ajaa vuorovaikutteisessa päätteessä komennon `rdc config field rotate --pointer <pointer> --new -` tai antaa komennolle `rdc repo secret set` valitsimen `--rotate-secret`. Agentit ja skriptit, joilla ei ole päätettä, tarvitsevat edelleen valitsimen `--current`.

Saat luettelon kentistä, joita kutsujan on käsiteltävä arkaluonteisina, komennolla `rdc config field list --sensitive --output json`. Se palauttaa jokaisen osoitinmallin ja sen lajin (`secret`, `credential`, `pii` tai `identifier`).

### Vihjeet seuraavaan toimeen

Epäonnistunut ennakkoehto palauttaa JSON-kuoressa `errors[].next`-objektin. Agentti välittää kohdan `next.options[].run` ihmiselle sanasta sanaan eikä keksi omaa komentoa. Vaihtovaihtoehto on tarkoitettu ihmisen ajettavaksi, ja agentilta se evätään. Kenttien rakenne on kuvattu sivulla [JSON-tuloste](/fi/docs/ai-agents-json-output#structured-next-action-hints).

## Peittäminen

Lukukomennot, kuten `config show`, `config field get` ja `config edit --dump --redacted`, palauttavat salaisten kenttien tilalla korvikearvot:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

8 merkin pääte on lyhyt tiiviste. Sen avulla kaksi arvoa erottaa toisistaan, eikä sitä voi kääntää takaisin. `--reveal` toimii vain ihmiselle vuorovaikutteisessa päätteessä. Agenteilta se evätään, ja jokainen myöntäminen ja epääminen kirjataan auditointilokiin.

Myös [verkkoportaalin keskustelu](/fi/docs/ai-console) peittää salaisuudet työkalujen tulosteista ennen kuin malli lukee ne. Peittäjä tuntee tarkat arvot niistä salaisuuksista, jotka keskustelu on avannut (lajien `secret` ja `credential` konfiguraatiokentät sekä rekisteröidyt säilön salaisuudet), laajennettuina tavallisiin kirjoitusasuihinsa. Lisäksi se peittää arvot, jotka vastaavat tunnettuja salaisuuksien malleja, kuten avain-arvo-pareja, komentorivin valitsimia ja URL-osoitteisiin sisältyviä tunnistetietoja. Malli lukee jokaisen arvon tilalla paikanpitimen.

Toinen tarkistus käy koko lähtevän kehotteen läpi tunnettujen arvojen varalta. Ensimmäisen peiton läpi päässyt arvo korvataan siinä, ja tapahtuma lasketaan merkinnällä `secret_redacted_late`.

Keskustelua lukeva ihminen näkee edelleen oikean tulosteen. Jokainen peitetty arvo piirretään merkkinä, jossa lukee ”Piilotettu tekoälyltä: ” ja sen perässä salaisuuden nimi. Kun merkkiä napsauttaa, arvo näkyy siinä kohdassa. Arvo tulee tulosteen kopiosta, joka sivulla jo on, eikä sitä haeta erillisellä pyynnöllä.

Keskustelu kertoo itse rajoituksen: tunnetut salaisuudet piilotetaan tekoälyltä, mutta se ei ole lupaus siitä, että jokainen salaisuus piilotetaan. Salaisuus, jonka arvoa tai mallia peittäjä ei tunne, päätyy mallille selväkielisenä. Pidä siksi tunnistetiedot mahdollisuuksien mukaan poissa tiedostoista ja komentojen tulosteista ([säilökohtaiset salaisuudet](/fi/docs/repositories-secrets)). Alle kuuden merkin pituisia salaisuuksia ei aina peitetä.

## Mitä Rediacc ei eristä

Haarauma on aluksi tarkka kopio emosäilöstä. Koodi, data ja `.env`-tiedostot ovat haaraumassa samat. Säilössä oleva kolmannen osapuolen palvelun pitkäikäinen tunnistetieto (maksuavain, pilvipalvelun käyttöavain) on siis haaraumassa työskentelevän agentin luettavissa, eikä kolmannen osapuolen palvelu pysty erottamaan haaraumaa tuotannosta.

| Raja | Vastuussa |
|---|---|
| Säilön data, käyttöoikeuden laajuus, agenttien suojaukset, auditointiloki, salaisuuksien syöttö käyttöönoton yhteydessä | Rediacc |
| Salaisuuksia käyttävä sovelluskoodi ja levykuvaan leivotut tunnistetiedot | Säilön kehittäjä |

Sisäänrakennettu suojakeino ovat [säilökohtaiset salaisuudet](/fi/docs/repositories-secrets). Ne ovat erillään säilön levystä eikä niitä kopioida haaraumaan, joten haarauma käynnistyy tyhjällä salaisuuskartalla. Sama `--current`-portti suojaa niitä. Yhden säilön compose-tiedosto ei voi viitata toisen säilön salaisuuksiin.

Kaksi käytäntöä paikkaa jäljelle jäävät aukot:

1. Pidä tuotannon tunnistetiedot poissa säilön omista tiedostoista. Levykuvaan viety `.env` tai `up()`-vaiheessa taltiolle kirjoitettu tunnistetieto kopioituu jokaiseen haaraumaan. Siirrä olemassa olevat säilökohtaisiin salaisuuksiin.
2. Rajoita haarauman lähtevää verkkoliikennettä, jos sovellus sen sallii. Uusi haarauma saa `registry`-käytännön: haarauma itse ei tavoita mitään ulkopuolista, ja vain sen Docker-daemon lataa levykuvia. Haarauma itse voi silti selvittää nimiä koneensa nimipalvelimien kautta, ja `none` lopettaa senkin. `rdc repo policy set <fork> --egress` kaventaa sen arvoon `none` tai laajentaa sen isäntäluetteloon ([Haarauman lähtevä liikenne](/fi/docs/repositories-limits#fork-egress)).

## Aiheeseen liittyvää

- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
- [Auditointiloki](/fi/docs/ai-agents-safety-audit)
- [Salattu konfiguraatiovarasto](/fi/docs/config-storage)
