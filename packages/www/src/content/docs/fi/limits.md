---
title: "Rajat ja kiintiöt"
description: "Viite Rediaccin säilöjä, palveluita, verkkoa ja tallennustilaa koskeviin rajoihin, enimmäismääriin ja kiintiöihin."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: fi
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Rajat ja kiintiöt

Tälle sivulle on koottu käyttöönottoon vaikuttavat rajat. Kolme niistä on ehdottomia eivätkä muutu laitteiston mukana: 61 palvelua säilöä kohden, Linux-ytimen vähimmäisversio 6.1 ja Let's Encryptin varmenneraja verkkotunnusta kohden. Kaikki muu on joustavaa ja kasvaa koneen mukana. Paketista riippuvat luvut (säilön koko, käyttäjät, säilöt, Rediaccin varmuuskopiotila) ovat [hinnastosivulla](/fi/pricing).

## Palvelut säilöä kohden

Säilössä voi olla käynnissä enintään **61 palvelua** kerrallaan. Jokainen palvelu saa oman yksityisen IP-osoitteen, ja säilön osoitelohkossa on 61 paikkaa. Rajan täyttyminen kertoo yleensä arkkitehtuuriongelmasta: siirrä apukontit ja valvonta-agentit erilliseen säilöön tai vähennä itsenäisten prosessien määrää.

## Säilöt ja haaraumat

Säilöjen määrälle konetta kohden ei ole ehdotonta rajaa. Levy, RAM ja CPU ratkaisevat:

| Resurssi | Vaikutus |
|---|---|
| Levy | Jokainen säilö salataan ja tallennetaan tietovaraston varantoon, ja kaikkien säilöjen on mahduttava sinne |
| RAM | Jokainen käynnissä oleva säilö käynnistää oman Docker-daemoninsa ja konttinsa |
| CPU | Rinnakkaiset käynnistykset, varmuuskopioinnit ja haarautukset lisäävät tilapäistä kuormaa |

Koneilla, joissa on 32 Gt RAM-muistia ja 500 Gt tallennustilaa, ajetaan tavallisesti 100 säilöä tai enemmän. Haaraumillakaan ei ole rajaa. Haarauma jakaa muuttumattomat tiedot lähteensä kanssa, sillä on omat osoitteensa ja oma Docker-daemoninsa, ja se käyttää levytilaa vain luomisen jälkeen kirjoitettuihin tietoihin.

## Tietovarasto ja säilön koko

Tietovarasto on kiinteän kokoinen varanto, joka luodaan koneen käyttöönotossa. Se ei koskaan kasva itsestään.

- Suositeltu vähimmäiskoko on 50 Gt, ja enimmäiskoko on levyn koko.
- [Kasvata varantoa](/fi/docs/setup-datastore#grow-a-datastore) käsin. Koneen käyttöönotossa luotu varanto kasvaa käytön aikana, paikallinen lisävaranto vain käytöstä poissa ollessaan.
- Varanto vaatii **Linux-ytimen 6.1 tai uudemman**.

Jokaisella säilöllä on luotaessa asetettu enimmäiskoko, oletuksena 10 Gt. Muuta sitä käsin komennolla `rdc repo resize` tai aseta [automaattinen kokokäytäntö](/fi/docs/repositories-storage#automatic-size-policy), jolloin kone kasvattaa säilöä käytön aikana asettamaasi ylärajaan asti. Vain säilöt kasvavat automaattisesti, varanto ei koskaan. Säilö vie tilaa vain sen verran kuin siihen on kirjoitettu, ja [`repo trim`](/fi/docs/repositories-storage#reclaim-space-with-trim) palauttaa vapautuneen tilan varantoon. Kiintiöiden summa voi ylittää varannon koon, joten seuraa [tallennustilan kuntoraporttia](/fi/docs/monitoring#storage-health).

## CLI

| Raja | Arvo |
|---|---|
| Samanaikaiset `rdc`-komennot konetta kohden | Rajoittamaton; jokainen avaa oman SSH-yhteytensä |
| Rinnakkaiset säilöjen käynnistykset (`repo up --all`) | Oletuksena 3, asetetaan valitsimella `--concurrency` |
| `rdc`-istunnon pituus | Ei aikakatkaisua |

## Aiheeseen liittyvää

- [Portit, reitit ja varmenteet](/fi/docs/limits-networking)
- [Varmuuskopioiden rajat ja kiintiö](/fi/docs/limits-backups)
- [Tuetut järjestelmät ja tarkistuspisteiden rajat](/fi/docs/limits-platform)
- [Vaatimukset](/fi/docs/requirements)
