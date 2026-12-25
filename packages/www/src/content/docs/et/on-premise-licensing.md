---
title: "Kohapealne litsentsimine"
description: "Kuidas kohapealset serverit delegeerimissertifikaadiga litsentsitakse ning kuidas seda rakendada, uuendada ja tõrkeid otsida."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: et
sourceHash: "1b2e28f4417b433d"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Kohapealne litsentsimine

Kohapealne server väljastab litsentse kohapeal ülesvoolu allkirjastatud delegeerimissertifikaadi all. Sertifikaat volitab serveri enda allkirjastamisvõtit ja hoiab selle tellimuse paketipiirangute sees. Krüptograafiline disain on lehel [Litsentsiahelad ja delegeerimine](/et/docs/license-chain). See leht katab toimingud.

## Üks tellimus, üks paigaldus

Tellimusel on kõige rohkem üks aktiivne delegeerimissertifikaat. Iga paigaldus jõustab oma piire oma kohaliku pearaamatu vastu, seega korrutaks teine sertifikaat kvooti ilma ühitamise võimaluseta. Eraldi keskkonnad, näiteks vaheetapp, avariitaaste või teine regioon, vajavad igaüks ühte tellimust. Teise aktiivse sertifikaadi loomisest keeldutakse, nimetades olemasoleva sertifikaadi ja valiku uuendada (mis säilitab ahela) või tühistada ja uuesti luua (mis lähtestab selle).

## Kuidas sertifikaat saabub

Paigaldus genereerib allkirjastamisvõtmed masinas ja sisselogitud konto väljastab täpselt selle võtme sertifikaadi. Paigaldus vajab sisselogimist, mis saab delegeerimissertifikaate välja anda. Vanemat sisselogimist või liiget ilma selle ulatuseta juhendatakse käivitama `rdc auth login` uuesti omaniku või administraatorina kaheastmelise autentimisega. Sertifikaate saab luua ka portaalis jaotises **Sertifikaadid**. Masinate puhul, millel pole teed kontoserverini, vaata [Kohapealne võrguühenduseta ja CLI](/et/docs/on-premise-offline).

## Sertifikaadi asendamine või uuendamine

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Käsk annab sertifikaadi töötavale serverile, mis kontrollib selle üle ja vastab. Server, millel on väljuv HTTPS kontoserverini, uueneb aegumise lähenedes automaatselt, kasutades paigaldamisel loodud ainult uuendamiseks mõeldud tokenit. Ebaõnnestunud uuendus hoiab praegust sertifikaati kuni aegumiseni ja proovib hiljem uuesti.

## Kui sertifikaadist keeldutakse

Server keeldub käivitamisel sertifikaadist, mis on vigane, väljastatud teisele võtmele või mida Rediacc ei ole allkirjastanud. Seejärel paneb server selle kõrvale, töötab edasi ega allkirjasta litsentse: litsentsi taotlusele vastatakse 503 `DELEGATION_CERT_REFUSED` ja `rdc server status` näitab `cert REFUSED (reason)`. Olek näitab ka tasuta taset, kuid selles seisundis saab server ainult edastada Rediaccile tasuta litsentside taotlusi, milleks on vaja internetiühendust. Paranda see, käivitades `rdc server cert apply` kehtiva sertifikaadiga.

Aegunud sertifikaat jääb laadituks, kuid server ei allkirjasta sellega litsentse. Litsentsi taotlusele vastatakse 503 `DELEGATION_CERT_EXPIRED`. Masinad lükkavad tagasi ka varem sama sertifikaadi alusel väljastatud litsentsid. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` ja ajastatud varukoopiad seisavad, kuni rakendatakse kehtiv sertifikaat ja litsentsid on uuendatud. `repo up`, `repo exec`, `repo down` ja automaatkäivitus pärast taaskäivitust töötavad endiselt ning töötavad teenused jätkavad.

| Põhjus | Tekitaja |
|---|---|
| `malformed` | Fail pole kehtiv sertifikaat |
| `bad-signature` | Pole allkirjastatud seadistatud ülesvoolu võtmega |
| `wrong-key` | Väljastatud teise võtme jaoks kui selle serveri oma |
| `expired` | Kehtivus juba möödas |
| `not-newer` | Pole kehtivast sertifikaadist uuem |
| `other-subscription` | Kuulub teisele tellimusele |
| `chain-ahead`, `chain-fork` | Ei vasta serveri kohalikule väljastuste pearaamatule |
| `no-upstream-key` | Serveril pole ülesvoolu võtit, millega kontrollida |

## Turvaomadused

Delegeerimismudel kaitseb võltsitud litsentside eest (server allkirjastab ainult paketipiirides), sertifikaadi jagamise eest paigalduste vahel (uuendatud sertifikaat sobib ainult seda taotlenud serveri ahelaga), mitme paigalduse kvoodi möödaminemise eest (üks sertifikaat tellimuse kohta) ja ahela tagasipööramise eest. Uuendustoken annab ainult uuendamisõiguse.

See ei kaitse lekkinud kohapealse privaatvõtme eest, millega saab litsentse allkirjastada kuni sertifikaadi aegumiseni. Tühista sertifikaat, väljasta uus uue võtme jaoks ja pea vana võtmega allkirjastatud litsentse kahtlasteks. Ülesvoolu peavõti on usaldusjuur.

## Seotud

- [Kohapealne paigaldus](/et/docs/on-premise)
- [Kohapealne võrguühenduseta ja CLI](/et/docs/on-premise-offline)
- [Litsentsiahelad ja delegeerimine](/et/docs/license-chain)
- [Tellimus ja litsentsid](/et/docs/subscription-licensing)
