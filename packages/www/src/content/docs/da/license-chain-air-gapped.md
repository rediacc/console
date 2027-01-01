---
title: "Fornyelse og revision uden netadgang"
description: "Forny et delegeringscertifikat uden udgående adgang, opdag delte certifikater, og konfigurer e-mail til on-premise-servere."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: da
sourceHash: "e0bfa479a963d287"
---

# Fornyelse og revision uden netadgang

En on-premise-installation uden udgående HTTPS-adgang fornyer sit delegeringscertifikat med en signeret fil, der flyttes manuelt.

## Forny et certifikat offline

1. Vælg **Download renewal request** på on-premise-installationens administratorside. Filen indeholder den lokale position i kæden og er signeret af installationen.
2. Flyt filen til en maskine med adgang til portalen, via USB eller krypteret e-mail.
3. Vælg **Upload renewal request** i portalen på **/account/delegation-certs**, og vælg filen.
4. Download det nye certifikat, og flyt det tilbage til on-premise-serveren.
5. Upload det på on-premise-installationens administratorside.

Upstream-serveren afviser en anmodning, der er ældre end 7 dage, er signeret med en anden nøgle end det aktive certifikats, eller ikke har noget aktivt certifikat at forny. En anmodning, der afvises på grund af uoverensstemmelse i kæden, er en opdaget fork (nedenfor). En afvist anmodning lader det nuværende certifikat blive.

Installationen udsteder fortsat licenser, mens filen er undervejs. Når det nye certifikat uploades, accepterer installationen det, hvis det hænger sammen med et kendt punkt i den lokale ledger. Et certifikat, der er foran den lokale kæde eller ikke stemmer med den, afvises med `chain-ahead` eller `chain-fork`. Det er ikke nødvendigt at fryse skrivninger.

## Opdagelse af forks
<!-- proof: fork-at-renewal -->

To servere, der kører på ét certifikat, bygger to forskellige kæder. Et fornyet certifikat angiver kædepositionen for den server, der bad om det, og en server, hvis egen kæde ikke passer til den position, afviser det med `chain-ahead` eller `chain-fork`. Upstream-serveren afviser en fornyelse med `CHAIN_FORK_DETECTED`, når den rapporterede position modsiger en licens, som den selv har udstedt til abonnementet. Den ser ikke de licenser, en on-premise-server udsteder, så den opdager ikke alle delte certifikater.

## Revision på anmodning
<!-- proof: daily-check -->

Der er ingen automatisk revision mellem fornyelserne. Er der tvivl om en kæde, kan Rediaccs support sammenligne kundens kædepositioner med sine egne optegnelser. Svaret er enten gyldig eller det første sekvensnummer, hvor de to afviger.

## Transport af e-mail

En on-premise-server sender kontomails (loginlinks, nulstilling af adgangskoder, sikkerhedsmeddelelser) via en af to transporter, som vælges ved opstart med `EMAIL_TRANSPORT`.

| Transport | Indstillinger |
|---|---|
| `ses` (standard) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Enhver SMTP-server virker, for eksempel Exchange, Postfix, SendGrid eller Mailgun. Skabelonerne er ens for begge transporter.

## Relateret

- [Delegeringscertifikater](/da/docs/license-chain-delegation)
- [Licenskæde og delegering](/da/docs/license-chain)
- [On-premise-installation](/da/docs/on-premise)
