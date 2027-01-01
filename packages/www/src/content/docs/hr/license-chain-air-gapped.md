---
title: "Produljenje i revizija bez pristupa internetu"
description: "Produljite delegacijski certifikat bez odlaznog pristupa, otkrijte dijeljene certifikate i konfigurirajte e-poštu za poslužitelje na vlastitoj infrastrukturi."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: hr
sourceHash: "e0bfa479a963d287"
---

# Produljenje i revizija bez pristupa internetu

Instalacija na vlastitoj infrastrukturi bez odlaznog HTTPS pristupa produljuje svoj delegacijski certifikat pomoću potpisane datoteke koja se prenosi ručno.

## Produljite certifikat izvan mreže

1. Na administratorskoj stranici vlastite instalacije odaberite **Download renewal request**. Datoteka sadrži lokalni položaj u lancu i potpisuje je instalacija.
2. Prenesite datoteku na stroj s pristupom portalu, USB-om ili šifriranom e-poštom.
3. Na portalu na **/account/delegation-certs** odaberite **Upload renewal request**, a zatim datoteku.
4. Preuzmite novi certifikat i odnesite ga natrag na poslužitelj vlastite instalacije.
5. Prenesite ga na administratorskoj stranici vlastite instalacije.

Uzvodni poslužitelj odbija zahtjev koji je stariji od 7 dana, koji je potpisan drugim ključem od onoga u aktivnom certifikatu ili za koji nema aktivnog certifikata za produljenje. Zahtjev odbijen zbog nepodudaranja lanca znači da je otkriven fork (u nastavku). Odbijeni zahtjev ne mijenja trenutačni certifikat.

Instalacija nastavlja izdavati licence dok je datoteka na putu. Kad se novi certifikat prenese, instalacija ga prihvaća ako se nadovezuje na poznatu točku u lokalnoj evidenciji. Certifikat koji je ispred lokalnog lanca ili se s njim ne slaže odbija se s `chain-ahead` ili `chain-fork`. Zamrzavanje zapisivanja nije potrebno.

## Otkrivanje forka

Dva poslužitelja koja rade s jednim certifikatom grade dva različita lanca. Produljeni certifikat navodi položaj u lancu poslužitelja koji ga je zatražio, a poslužitelj čiji vlastiti lanac ne odgovara tom položaju odbija ga s `chain-ahead` ili `chain-fork`. Uzvodni poslužitelj odbija produljenje s `CHAIN_FORK_DETECTED` kad prijavljeni položaj proturječi licenci koju je sam izdao za pretplatu. On ne vidi licence koje izdaje poslužitelj na vlastitoj infrastrukturi, pa ne primjećuje svaki dijeljeni certifikat.

## Revizija na zahtjev

Između produljenja nema automatske revizije. Ako postoji sumnja u neki lanac, podrška tvrtke Rediacc može položaje u lancu koje dostavi kupac usporediti s vlastitom evidencijom. Odgovor glasi da je lanac valjan ili navodi prvi redni broj na kojem se razlikuju.

## Slanje e-pošte

Poslužitelj na vlastitoj infrastrukturi šalje e-poštu korisničkih računa (poveznice za prijavu, ponovno postavljanje lozinke, sigurnosne obavijesti) jednim od dva načina prijenosa, koji se pri pokretanju bira pomoću `EMAIL_TRANSPORT`.

| Prijenos | Postavke |
|---|---|
| `ses` (zadano) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Radi svaki SMTP poslužitelj, primjerice Exchange, Postfix, SendGrid ili Mailgun. Predlošci su jednaki za oba načina prijenosa.

## Povezano

- [Delegacijski certifikati](/hr/docs/license-chain-delegation)
- [Lanac licenci i delegiranje](/hr/docs/license-chain)
- [Instalacija na vlastitoj infrastrukturi](/hr/docs/on-premise)
