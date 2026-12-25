---
title: "PCI DSS vastavus"
description: "Kuidas Rediacci krüptimine, hoidlapõhine eraldatus ja auditilogi vastavad PCI DSS nõuetele."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: et
sourceHash: "9b62d022863d0938"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

PCI DSS v4.0.1 kehtib igale organisatsioonile, mis salvestab, töötleb või edastab kaardiomaniku andmeid. Viide: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc on infrastruktuuritööriist ja pole PCI-sertifitseeritud teenus. Selle hoidlaeraldatus ja krüptimine võivad kitsendada kaardiomaniku andmeid hoidvaid süsteeme. Ulatuse määramine, tõendid ja hindamine jäävad organisatsiooni tööks koos selle hindajaga.

## Nõuete vastendus

| Nõue | Rediacci võimekus |
|-------------|--------------------|
| Nõue 1, võrguturvakontrollid | Iga hoidla töötab oma Dockeri deemonis ja võrgus ning erinevate hoidlate konteinerid omavahel ei suhtle. |
| Nõue 2, turvalised konfiguratsioonid | Rediaccfile'i elutsükli konksud teevad konfiguratsiooni korratavaks. Krüptimismandaadid luuakse juhuslikult. |
| Nõue 3, salvestatud kontoandmete kaitse | Iga hoidla on puhkeolekus krüptitud oma võtmega. |
| Nõue 4, edastatavate andmete kaitse | Kaugtoimingud töötavad SSH kaudu ja varukoopiad edastavad krüptitud köiteid. |
| Nõue 6, turvaline arendus | Hargnemine annab testkeskkonna ilma ühenduseta tootmisega. Hargnemine hoiab endiselt tootmisandmeid, seega puhasta see või käsitle seda ulatusse kuuluvana. |
| Nõue 7, ligipääsu piiramine | Ligipääs ühele hoidlale ei anna ligipääsu teisele. SSH-võtmega autentimine. |
| Nõue 8, tuvastamine ja autentimine | SSH-võtmed, IP-ga seotud ulatatud API tokenid, valikuline kaheastmeline autentimine. |
| Nõue 9, füüsiline ligipääs | Masinaid kontrollib klient. Krüptitud köited on ilma mandaatideta loetamatud. |
| Nõue 10, logimine ja jälgimine | Auditilogi salvestab autentimise, API tokenid, konfiguratsioonisalve, litsentsimise ja masinatoimingud, filtreeritavad kasutaja, meeskonna, tüübi ja kuupäeva järgi, JSON-ekspordiga. |
| Nõue 12.8, kolmanda osapoole pakkujad | Rediacc ei töötle hoidla andmeid, välja arvatud majutatud varukoopiad, mida see salvestab krüptitult, ja see, mida [majutatud käsuteenus](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja AI-vestlus loevad, kui organisatsioon neid kasutab. |

## Võrgu segmenteerimine

Eraldatus on igal hoidlal vaikimisi, mitte tulemüürireeglite komplekt, mida hooldada. Maksetöötluse hoidlal on oma Dockeri deemon ja võrk, eraldi teistest samas masinas olevatest rakendustest.

See, kas selline segmenteerimine täidab nõude 1 konkreetse kaardiomaniku andmete keskkonna jaoks, on hindaja otsus. Hosti tasemel kontrollid, masina enda tulemüür ja ligipääs masinale jäävad väljapoole hoidla piiri.

## Ulatus

Isehostimine võib ulatust vähendada järgmistel viisidel:

- Ükski pilvepakkuja ei asu Rediacci kaudu kaardiomaniku andmete voos.
- Krüptimismandaate hoitakse kliendi konfiguratsioonis.
- Füüsilist turvalisust haldab klient.

Rediacci kontoteenus käsitleb konto- ja litsentsiandmeid, mitte hoidla sisu. Hoia kaardiomaniku andmed konfiguratsioonisalve kirjetest, hoidlate nimedest ja siltidest väljas.

## Seotud

- [Vastavuse ülevaade](/et/docs/legal-overview)
- [Arhitektuur](/et/docs/architecture)
- [Konto turvalisus ja API ülevaade](/et/docs/account-security)
