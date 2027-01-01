---
title: "Reînnoire și audit în medii izolate de rețea"
description: "Reînnoiți un certificat de delegare fără acces spre exterior, detectați certificatele partajate și configurați e-mailul pentru serverele on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: ro
sourceHash: "e0bfa479a963d287"
---

# Reînnoire și audit în medii izolate de rețea

O instalare on-premise fără acces HTTPS spre exterior își reînnoiește certificatul de delegare printr-un fișier semnat, mutat manual.

## Reînnoirea offline a unui certificat

1. În pagina de administrare on-premise, selectați **Download renewal request**. Fișierul conține poziția locală în lanț și este semnat de instalare.
2. Mutați fișierul pe un sistem cu acces la portal, prin USB sau e-mail criptat.
3. În portal, la **/account/delegation-certs**, selectați **Upload renewal request** și alegeți fișierul.
4. Descărcați noul certificat și mutați-l înapoi pe serverul on-premise.
5. Încărcați-l în pagina de administrare on-premise.

Serviciul din amonte refuză o cerere mai veche de 7 zile, semnată cu altă cheie decât cea a certificatului activ sau pentru care nu există un certificat activ de reînnoit. O cerere refuzată din cauza unei nepotriviri a lanțului este un fork detectat (mai jos). O cerere refuzată lasă certificatul curent în vigoare.

Instalarea continuă să emită licențe cât timp fișierul este pe drum. Când se încarcă noul certificat, instalarea îl acceptă dacă se leagă de un punct cunoscut din registrul local. Un certificat care este înaintea lanțului local sau care îl contrazice este respins cu `chain-ahead` sau `chain-fork`. Nu este necesară o înghețare a scrierilor.

## Detectarea forkurilor

Două servere care rulează cu același certificat construiesc două lanțuri diferite. Un certificat reînnoit indică poziția în lanț a serverului care l-a cerut, iar un server al cărui lanț propriu nu corespunde acelei poziții îl refuză cu `chain-ahead` sau `chain-fork`. Serviciul din amonte refuză o reînnoire cu `CHAIN_FORK_DETECTED` când poziția raportată contrazice o licență pe care a emis-o el însuși pentru abonament. El nu vede licențele emise de un server on-premise, așa că nu observă orice certificat partajat.

## Audit la cerere

Între reînnoiri nu există un audit automat. Dacă există îndoieli despre un lanț, asistența Rediacc poate compara pozițiile din lanț primite de la client cu propria evidență. Răspunsul este „valid” sau prima secvență în care cele două diferă.

## Transportul e-mailului

Un server on-premise trimite e-mailurile de cont (linkuri de conectare, resetări de parolă, notificări de securitate) prin unul din două transporturi, ales la pornire cu `EMAIL_TRANSPORT`.

| Transport | Setări |
|---|---|
| `ses` (implicit) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Funcționează orice server SMTP, cum ar fi Exchange, Postfix, SendGrid sau Mailgun. Șabloanele sunt identice pentru ambele transporturi.

## Pagini conexe

- [Certificate de delegare](/ro/docs/license-chain-delegation)
- [Lanțul de licențe și delegarea](/ro/docs/license-chain)
- [Instalare on-premise](/ro/docs/on-premise)
