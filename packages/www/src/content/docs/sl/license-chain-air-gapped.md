---
title: "Podaljšanje in revizija brez povezave"
description: "Podaljšajte potrdilo o prenosu pooblastil brez odhodnega dostopa, zaznajte potrdila v skupni rabi in nastavite e-pošto za strežnike na lastni infrastrukturi."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: sl
sourceHash: "e0bfa479a963d287"
---

# Podaljšanje in revizija brez povezave

Namestitev na lastni infrastrukturi brez odhodnega dostopa HTTPS svoje potrdilo o prenosu pooblastil podaljša s podpisano datoteko, ki jo prenesete ročno.

## Podaljšajte potrdilo brez povezave

1. Na skrbniški strani namestitve na lastni infrastrukturi izberite **Download renewal request**. Datoteka vsebuje lokalni položaj v verigi in jo podpiše namestitev.
2. Datoteko prenesite na stroj z dostopom do portala, na ključu USB ali po šifrirani e-pošti.
3. V portalu na **/account/delegation-certs** izberite **Upload renewal request** in datoteko.
4. Prenesite novo potrdilo in ga odnesite nazaj na strežnik na lastni infrastrukturi.
5. Naložite ga na skrbniški strani namestitve.

Nadrejeni strežnik zavrne zahtevo, ki je starejša od 7 dni, je podpisana z drugim ključem kot dejavno potrdilo ali nima dejavnega potrdila za podaljšanje. Zahteva, zavrnjena zaradi neujemanja verige, pomeni zaznan fork verige (spodaj). Ob zavrnjeni zahtevi trenutno potrdilo ostane v veljavi.

Namestitev med prenosom datoteke še naprej izdaja licence. Ko naložite novo potrdilo, ga namestitev sprejme, če se navezuje na znano točko v lokalni evidenci. Potrdilo, ki je pred lokalno verigo ali se z njo ne ujema, je zavrnjeno s `chain-ahead` ali `chain-fork`. Zamrznitev pisanja ni potrebna.

## Zaznavanje forka verige

Dva strežnika, ki tečeta z enim potrdilom, gradita dve različni verigi. Podaljšano potrdilo navaja položaj v verigi strežnika, ki je zanj zaprosil, strežnik, katerega lastna veriga se s tem položajem ne ujema, pa ga zavrne s `chain-ahead` ali `chain-fork`. Nadrejeni strežnik zavrne podaljšanje s `CHAIN_FORK_DETECTED`, kadar sporočeni položaj nasprotuje licenci, ki jo je sam izdal za to naročnino. Licenc, ki jih izda strežnik na lastni infrastrukturi, ne vidi, zato ne opazi vsakega potrdila v skupni rabi.

## Revizija na zahtevo

Med podaljšanji ni samodejne revizije. Če obstaja dvom o verigi, lahko podpora Rediacc primerja položaje v verigi, ki jih sporoči stranka, s svojo evidenco. Odgovor je, da je veriga veljavna, ali pa prva zaporedna številka, pri kateri se razlikujeta.

## Pošiljanje e-pošte

Strežnik na lastni infrastrukturi pošilja e-pošto uporabniških računov (povezave za prijavo, ponastavitve gesel, varnostna obvestila) po enem od dveh načinov, ki ga ob zagonu izberete z `EMAIL_TRANSPORT`.

| Način | Nastavitve |
|---|---|
| `ses` (privzeto) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Deluje vsak strežnik SMTP, na primer Exchange, Postfix, SendGrid ali Mailgun. Predloge so pri obeh načinih enake.

## Povezane strani

- [Potrdila o prenosu pooblastil](/sl/docs/license-chain-delegation)
- [Veriga licenc in prenos pooblastil](/sl/docs/license-chain)
- [Namestitev na lastni infrastrukturi](/sl/docs/on-premise)
