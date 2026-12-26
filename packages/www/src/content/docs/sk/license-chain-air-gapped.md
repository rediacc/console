---
title: "Predĺženie a audit v izolovanej sieti"
description: "Predĺžte delegačný certifikát bez odchádzajúceho prístupu, odhaľte zdieľané certifikáty a nastavte e-mail pre servery on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: sk
sourceHash: "e0bfa479a963d287"
---

# Predĺženie a audit v izolovanej sieti

Inštalácia on-premise bez odchádzajúceho prístupu cez HTTPS predlžuje svoj delegačný certifikát pomocou podpísaného súboru, ktorý sa prenáša ručne.

## Predĺženie certifikátu offline

1. Na stránke správcu inštalácie on-premise vyberte **Download renewal request**. Súbor obsahuje lokálnu pozíciu v reťazi a je podpísaný inštaláciou.
2. Preneste súbor na stroj s prístupom k portálu, cez USB alebo šifrovaný e-mail.
3. V portáli na adrese **/account/delegation-certs** vyberte **Upload renewal request** a zvoľte súbor.
4. Stiahnite nový certifikát a preneste ho späť na server on-premise.
5. Nahrajte ho na stránke správcu inštalácie on-premise.

Nadradený server odmietne žiadosť, ktorá je staršia ako 7 dní, bola podpísaná iným kľúčom než aktívny certifikát alebo nemá aktívny certifikát na predĺženie. Žiadosť odmietnutá pre nezhodu reťaze znamená zistený fork (nižšie). Po odmietnutej žiadosti zostáva v platnosti súčasný certifikát.

Kým je súbor na ceste, inštalácia ďalej vydáva licencie. Po nahraní nového certifikátu ho inštalácia prijme, ak nadväzuje na známy bod v lokálnej evidencii. Certifikát, ktorý je pred lokálnou reťazou alebo s ňou nesúhlasí, sa odmietne s `chain-ahead` alebo `chain-fork`. Zmrazenie zápisov nie je potrebné.

## Zisťovanie forkov

Dva servery, ktoré bežia z jedného certifikátu, si vytvoria dve rozdielne reťaze. Predĺžený certifikát uvádza pozíciu v reťazi servera, ktorý oň požiadal, a server, ktorého vlastná reťaz sa s touto pozíciou nezhoduje, ho odmietne s `chain-ahead` alebo `chain-fork`. Nadradený server odmietne predĺženie s `CHAIN_FORK_DETECTED`, keď nahlásená pozícia odporuje licencii, ktorú pre predplatné sám vydal. Licencie vydané serverom on-premise nevidí, preto si nevšimne každý zdieľaný certifikát.

## Audit na požiadanie

Medzi predĺženiami sa žiadny automatický audit nerobí. Ak o niektorej reťazi existujú pochybnosti, podpora Rediacc dokáže porovnať pozície v reťazi od zákazníka s vlastnými záznamami. Odpoveďou je, že reťaz je platná, alebo prvé poradové číslo, pri ktorom sa záznamy líšia.

## Prenos e-mailov

Server on-premise posiela e-maily k účtom (prihlasovacie odkazy, obnovenie hesla, bezpečnostné oznámenia) jedným z dvoch spôsobov, ktorý sa pri štarte volí pomocou `EMAIL_TRANSPORT`.

| Spôsob prenosu | Nastavenia |
|---|---|
| `ses` (predvolený) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Funguje ľubovoľný server SMTP, napríklad Exchange, Postfix, SendGrid alebo Mailgun. Šablóny sú pri oboch spôsoboch rovnaké.

## Súvisiace

- [Delegačné certifikáty](/sk/docs/license-chain-delegation)
- [Reťaz licencií a delegovanie](/sk/docs/license-chain)
- [Inštalácia on-premise](/sk/docs/on-premise)
