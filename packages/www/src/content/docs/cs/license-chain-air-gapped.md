---
title: "Prodlužování a audit v izolovaném prostředí"
description: "Prodlužte delegační certifikát bez odchozího přístupu, odhalte sdílené certifikáty a nastavte e-mail pro servery provozované on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: cs
sourceHash: "e0bfa479a963d287"
---

# Prodlužování a audit v izolovaném prostředí

Instalace on-premise bez odchozího přístupu přes HTTPS prodlužuje svůj delegační certifikát pomocí podepsaného souboru, který přenesete ručně.

## Prodloužení certifikátu offline

1. Na administrační stránce on-premise zvolte **Download renewal request** (stažení žádosti o prodloužení). Soubor obsahuje pozici místního řetězce a instalace ho podepíše.
2. Přeneste soubor na stroj s přístupem k portálu, na USB nebo šifrovaným e-mailem.
3. V portálu na adrese **/account/delegation-certs** zvolte **Upload renewal request** (nahrání žádosti o prodloužení) a vyberte soubor.
4. Stáhněte nový certifikát a přeneste ho zpět na server on-premise.
5. Nahrajte ho na administrační stránce on-premise.

Nadřazený server odmítne žádost, která je starší než 7 dní, byla podepsána jiným klíčem než aktivní certifikát nebo k ní neexistuje aktivní certifikát k prodloužení. Žádost odmítnutá kvůli neshodě řetězce znamená odhalené rozdvojení (viz níže). Po odmítnuté žádosti zůstává v platnosti současný certifikát.

Zatímco je soubor na cestě, instalace dál vydává licence. Po nahrání nového certifikátu ho instalace přijme, pokud navazuje na známý bod v místní evidenci. Certifikát, který je před místním řetězcem napřed nebo s ním nesouhlasí, je odmítnut s `chain-ahead` nebo `chain-fork`. Zápisy není potřeba pozastavovat.

## Odhalení rozdvojení
<!-- proof: fork-at-renewal -->

Dva servery, které běží z jednoho certifikátu, vytvářejí dva různé řetězce. Prodloužený certifikát uvádí pozici v řetězci serveru, který o něj požádal, a server, jehož vlastní řetězec této pozici neodpovídá, ho odmítne s `chain-ahead` nebo `chain-fork`. Nadřazený server odmítne prodloužení s `CHAIN_FORK_DETECTED`, když je nahlášená pozice v rozporu s licencí, kterou pro toto předplatné sám vydal. Licence, které vydává server on-premise, nevidí, a proto si nevšimne každého sdíleného certifikátu.

## Audit na vyžádání
<!-- proof: daily-check -->

Mezi prodlouženími žádný automatický audit neprobíhá. Pokud o některém řetězci máte pochybnosti, podpora Rediacc může porovnat pozice v řetězci od zákazníka s vlastním záznamem. Odpověď zní, že je platný, nebo uvede první pořadové číslo, ve kterém se liší.

## Doručování e-mailů

Server on-premise posílá e-maily k účtům (přihlašovací odkazy, obnovení hesla, bezpečnostní oznámení) jedním ze dvou způsobů, který se volí při spuštění pomocí `EMAIL_TRANSPORT`.

| Způsob | Nastavení |
|---|---|
| `ses` (výchozí) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Funguje libovolný server SMTP, například Exchange, Postfix, SendGrid nebo Mailgun. Šablony jsou u obou způsobů stejné.

## Související

- [Delegační certifikáty](/cs/docs/license-chain-delegation)
- [Řetězec licencí a delegace](/cs/docs/license-chain)
- [Instalace on-premise](/cs/docs/on-premise)
