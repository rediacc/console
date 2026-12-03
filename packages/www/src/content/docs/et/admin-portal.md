---
title: Haldusportaal
description: Milleks on Rediacci haldusportaali ainult juurkasutajale mõeldud lehed, töölauast ja tellimustest klientide, AI krediitide ja arveteni.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: et
sourceHash: "baa85db010a4abe1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Haldusportaal

Haldusportaal on veebiportaali ainult juurkasutajale mõeldud osa, aadressil **/account/admin**. See on kontoserveri operaatorile: Rediaccile hostitud teenuse puhul või kohapealse juurutuse juurele, mis serveerib samu lehti. Kliendid ja partnerid seda kunagi ei näe. See leht katab paigalduse, tellimuste ja klientide halduse. Partnerite haldusel ning kontakti, tagasiside ja uudiskirja lehtedel on oma lehed.

## Paigaldus ja tellimused

| Leht | Tee | Kasutus |
|---|---|---|
| Töölaud | `/account/admin` | Kliendid, tellimused ja masinad, tellimused plaani ja oleku järgi ning viimased masinaaktiveerimised. Esimene peatuspaik teenuse tervise kontrollimiseks |
| Tegevus | `/account/admin/activity` | Kogu paigalduse sündmuste logi. Filtreeri kategooria, tüübi, kliendi ID ja tellimuse ID järgi ning ava sündmuse jaoks **View details** |
| Tellimused | `/account/admin/subscriptions` | Iga tellimus koos kliendi, plaani, oleku, masinate arvu ja aegumisega. Otsi, filtreeri, **View**, **Create New** ja kustuta |
| Uus tellimus | `/account/admin/subscriptions/new` | Väljasta tellimus käsitsi väljaspool kassat suletud tehingu jaoks: kliendi e-post või ID, tüüp (tellimus, prooviperiood või püsiv), maksimaalsed aktiveerimised ja valikuline aegumine |
| Tellimuse üksikasjad | `/account/admin/subscriptions/:id` | Plaan, funktsioonid, ressursipiirangud, kuised väljastuste loendurid ja aktiveeritud masinad viimase kontaktiga. **Edit** muudab piiranguid, **Delete** eemaldab tellimuse |

## Kliendid ja tugi

Kliendileht aadressil **/account/admin/customers/:id** näitab registreerimisandmeid, rolli ja tellimusi. **Unlock Account** kustutab sisselogimise lukustuse. Konsooli auditiseade teeb kliendi auditiajaloo nähtavaks valitud kuupäevast alates sõltumata plaanist.

Leht aadressil **/account/admin/name-changes** vaatab üle liikmete kuvatava nime taotlused. **Approve** rakendab nime kohe. **Reject** nõuab märkust, mille liige näeb.

## AI krediidid

Leht aadressil **/account/admin/ai-credits** juhib Rediacci AI teenust.

1. Kasuta globaalset lülitit, et peatada või jätkata AI-d kõigile organisatsioonidele.
2. Organisatsiooni kaupa loe saldot ja kasuta **Block AI** või **Unblock AI**.
3. Vali **Grant credits**, et lisada partii koos summa, maksetunnuse ja aegumisega kuudes. Partii saab tagasi maksta.

## Arved

Leht aadressil **/account/admin/invoices** arhiveerib kõigi klientide arved koos arvete arvu, tasutud arvete ja tuluga. Otsi arve numbri järgi, filtreeri oleku (tasutud, avatud, tühistatud või sissenõudmatu) järgi ja kasuta **Regenerate PDF**, et dokument uuesti ehitada.

## Juure API tokenid

Leht aadressil **/account/admin/root-tokens** loob juureulatusega tokeneid agendile, mis tegutseb juurena ühelt seotud IP-lt, TOTP-seansi taga.

1. Sisesta nimi ja aegumine päevades ning loo token.
2. Kopeeri saladus. See näidatakse üks kord.
3. Tühista kasutamata token enne järgmise loomist, kui elavate tokenite piir on täis.

Tabel näitab seotud IP-d, viimast kasutust ja aegumist ning **Revoke** lõpetab tokeni.

## Seotud

- [Partnerite haldus](/et/docs/admin-portal-partners)
- [Kontakti, tagasiside ja uudiskirja haldus](/et/docs/admin-portal-inbox)
- [Litsentsiahelad ja delegeerimine](/et/docs/license-chain)
- [Kohapealne paigaldus](/et/docs/on-premise)
- [Turvaintsidentidele reageerimine](/et/docs/security-incident-response)
- [Konfiguratsioonisalv](/et/docs/config-storage)
