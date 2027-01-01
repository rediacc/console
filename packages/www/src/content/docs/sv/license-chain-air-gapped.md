---
title: "Förnyelse och granskning i isolerade miljöer"
description: "Förnya ett delegeringscertifikat utan utgående åtkomst, upptäck delade certifikat och konfigurera e-post för servrar i egen drift."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: sv
sourceHash: "e0bfa479a963d287"
---

# Förnyelse och granskning i isolerade miljöer

En installation i egen drift utan utgående HTTPS-åtkomst förnyar sitt delegeringscertifikat med en signerad fil som flyttas för hand.

## Förnya ett certifikat offline

1. På administrationssidan för installationen i egen drift väljer du **Download renewal request**. Filen innehåller den lokala kedjans position och är signerad av installationen.
2. Flytta filen till en maskin med åtkomst till portalen, via USB eller krypterad e-post.
3. I portalen på **/account/delegation-certs** väljer du **Upload renewal request** och väljer filen.
4. Ladda ned det nya certifikatet och flytta tillbaka det till servern i egen drift.
5. Ladda upp det på administrationssidan för installationen i egen drift.

Den överordnade tjänsten nekar en begäran som är äldre än 7 dagar, är signerad med en annan nyckel än det aktiva certifikatet eller saknar ett aktivt certifikat att förnya. En begäran som nekas för att kedjan inte stämmer är en upptäckt förgrening (se nedan). Om en begäran nekas ligger det nuvarande certifikatet kvar.

Installationen fortsätter att utfärda licenser medan filen är på väg. När det nya certifikatet laddas upp godtar installationen det om det länkar till en känd punkt i den lokala liggaren. Ett certifikat som ligger före den lokala kedjan, eller som inte stämmer med den, avvisas med `chain-ahead` eller `chain-fork`. Du behöver inte stoppa skrivningar.

## Upptäcka förgreningar

Två servrar som körs från samma certifikat bygger två olika kedjor. Ett förnyat certifikat anger kedjepositionen för den server som begärde det, och en server vars egen kedja inte stämmer med den positionen avvisar det med `chain-ahead` eller `chain-fork`. Den överordnade tjänsten nekar en förnyelse med `CHAIN_FORK_DETECTED` när den rapporterade positionen motsäger en licens som den själv har utfärdat för abonnemanget. Den ser inte de licenser som en server i egen drift utfärdar, så den märker inte alla delade certifikat.

## Granskning på begäran

Det sker ingen automatisk granskning mellan förnyelserna. Om en kedja ifrågasätts kan Rediaccs support jämföra kedjepositioner från kunden med sina egna uppgifter. Svaret är att kedjan är giltig, eller det första sekvensnummer där de två skiljer sig åt.

## Transport för e-post

En server i egen drift skickar kontomejl (inloggningslänkar, lösenordsåterställningar, säkerhetsmeddelanden) över en av två transporter, som väljs vid start med `EMAIL_TRANSPORT`.

| Transport | Inställningar |
|---|---|
| `ses` (standard) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Vilken SMTP-server som helst fungerar, till exempel Exchange, Postfix, SendGrid eller Mailgun. Mallarna är likadana för båda transporterna.

## Relaterat

- [Delegeringscertifikat](/sv/docs/license-chain-delegation)
- [Licenskedja och delegering](/sv/docs/license-chain)
- [Installation i egen drift](/sv/docs/on-premise)
