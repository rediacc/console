---
title: "Atbilstība PCI DSS"
description: "Kā Rediacc šifrēšana, repozitoriju izolācija un audita žurnāls ir saistīti ar PCI DSS prasībām."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: lv
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 attiecas uz jebkuru organizāciju, kas glabā, apstrādā vai pārsūta karšu turētāju datus. Uzziņa: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc ir infrastruktūras rīks, nevis PCI sertificēts pakalpojums. Tā repozitoriju izolācija un šifrēšana var sašaurināt sistēmu loku, kurās ir karšu turētāju dati. Tvēruma noteikšana, pierādījumi un novērtēšana joprojām ir organizācijas un tās vērtētāja darbs.

## Prasību sasaiste

| Prasība | Rediacc iespēja |
|-------------|--------------------|
| 1. prasība, tīkla drošības kontroles | Katrs repozitorijs darbojas savā Docker dēmonā un tīklā, un dažādu repozitoriju konteineri savstarpēji nesazinās. |
| 2. prasība, droša konfigurācija | Rediaccfile dzīves cikla āķi padara konfigurāciju atkārtojamu. Šifrēšanas piekļuves dati ir nejauši ģenerēti. |
| 3. prasība, glabāto konta datu aizsardzība | Katrs repozitorijs glabāšanā ir šifrēts ar savu atslēgu. |
| 4. prasība, datu aizsardzība pārsūtīšanas laikā | Attālās darbības notiek, izmantojot SSH, un, veidojot rezerves kopijas, pārsūta šifrētus sējumus. |
| 6. prasība, droša izstrāde | Atzarojums dod testa vidi bez savienojuma ar produkcijas vidi. Atzarojumā tomēr ir produkcijas vides dati, tāpēc attīriet tos vai iekļaujiet atzarojumu tvērumā. |
| 7. prasība, piekļuves ierobežošana | Piekļuve vienam repozitorijam nedod piekļuvi citam. Autentifikācija notiek ar SSH atslēgu. |
| 8. prasība, identificēšana un autentificēšana | SSH atslēgas, API pilnvaras ar ierobežotu tvērumu un IP piesaisti, neobligāta divu faktoru autentifikācija. |
| 9. prasība, fiziskā piekļuve | Klients kontrolē ierīces. Šifrētus sējumus bez piekļuves datiem nevar nolasīt. |
| 10. prasība, žurnālēšana un uzraudzība | Audita žurnālā reģistrē autentifikāciju, API pilnvaru, konfigurāciju krātuves, licencēšanas un ierīču darbības; to var filtrēt pēc lietotāja, komandas, veida un datuma, ar JSON eksportu. |
| 12.8. prasība, trešo pušu pakalpojumu sniedzēji | Rediacc repozitoriju datus neapstrādā, izņemot mitinātās rezerves kopijas, ko tas glabā šifrētas, un to, ko nolasa [mitinātais komandu pakalpojums](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) un MI tērzēšana, kad organizācija tos izmanto. |

## Tīkla segmentācija

Izolācija ir noklusējums katram repozitorijam, nevis ugunsmūra noteikumu kopa, kas jāuztur. Maksājumu apstrādes repozitorijam ir savs Docker dēmons un tīkls, kas nošķirts no citām lietotnēm tajā pašā ierīcē.

Vai šī segmentācija konkrētai karšu turētāju datu videi izpilda 1. prasību, lemj vērtētājs. Resursdatora līmeņa kontroles, pašas ierīces ugunsmūris un piekļuve ierīcei ir ārpus repozitorija robežas.

## Tvērums

Pašmitināšana var samazināt tvērumu šādi:

- Karšu turētāju datu plūsmā caur Rediacc nav mākoņpakalpojumu sniedzēja.
- Šifrēšanas piekļuves dati glabājas klienta konfigurācijā.
- Fizisko drošību pārvalda klients.

Rediacc konta pakalpojums apstrādā konta un licencēšanas datus, nevis repozitoriju saturu. Neierakstiet karšu turētāju datus konfigurāciju krātuves ierakstos, repozitoriju nosaukumos un birkās.

## Saistītās lapas

- [Ko patiesībā prasa atbilstība](/lv/docs/legal-overview)
- [Arhitektūra](/lv/docs/architecture)
- [Konta drošība un API](/lv/docs/account-security)
