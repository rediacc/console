---
title: Kľúče a obnova úložiska konfigurácií
description: Odomykacie kľúče, schvaľovacie kľúče, súprava na obnovenie, členovia a zmena kľúča organizácie
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: sk
sourceHash: "13f1b90e4666afc9"
---

# Kľúče a obnova úložiska konfigurácií

Každý člen otvára konfiguráciu vlastnými odomykacími kľúčmi a nebezpečné príkazy schvaľuje schvaľovacím kľúčom. Táto stránka opisuje typy kľúčov, súpravu na obnovenie, správu členov a zmenu kľúča organizácie. Nastavenie opisuje [Úložisko konfigurácií](/sk/docs/config-storage).

## Typy kľúčov

| Úloha | Ktoré prístupové kľúče | Na čo slúži |
|---|---|---|
| **Odomykací kľúč** | Prístupový kľúč, ktorý vytvára tajomstvo PRF | Otvára konfiguráciu |
| **Schvaľovací kľúč** | Ľubovoľný prístupový kľúč | Podpisuje schválenia nebezpečných príkazov |
| **Kód na obnovenie** | Kód `RC1-` zo súpravy na obnovenie | Otvorí konfiguráciu, keď nemáte po ruke prístupový kľúč |

Organizácia môže na stránke Trezor zapnúť voľbu **Vyžadovať prístupové kľúče**. Členovia potom odomykajú prístupovým kľúčom a jediným ďalším spôsobom je kód na obnovenie. Odomykacie kľúče sa pridávajú a odoberajú na stránke Trezor bez toho, aby sa čokoľvek znova šifrovalo.

## Kompatibilita prístupových kľúčov

| Poskytovateľ | Odomykací kľúč | Schvaľovací kľúč |
|---|:---:|:---:|
| YubiKey a iné bezpečnostné kľúče FIDO2 | Áno | Áno |
| iCloud Keychain (macOS 15+, iOS 18+) | Áno | Áno |
| Google Password Manager | Áno | Áno |
| 1Password, Dashlane | Áno | Áno |
| Rozšírenie Bitwarden | Nie | Áno |
| Windows Hello | Nie | Áno |

Počítač bez lokálneho autentifikátora s PRF môže použiť telefón: prehliadač zobrazí QR kód a telefón požiadavku schváli. Hybridné PRF potrebuje iOS 18.4+ alebo aktuálny Android.

## Súprava na obnovenie

Každý člen dostane pri registrácii súpravu s názvom úložiska, e-mailom účtu, kódom, QR kódom s týmto kódom a krokmi obnovenia. Kontrola uloženia si pred pokračovaním registrácie vyžiada posledné 4 znaky kódu alebo naskenovanie jeho QR kódu. Použitie kódu na obnovenie upovedomí všetkých členov úložiska a člen si potom kód ponechá alebo ho nahradí.

## Ochrana pred vymknutím

Server odmietne odstrániť odomykací kľúč, odobrať člena alebo prijať odchod člena, ak by potom zostali menej ako dvaja držitelia kľúčov a žiadny kód na obnovenie. Tajomstvá strojov a povolenia agentov sa za držiteľov kľúčov nepočítajú. Ak posledný držiteľ kľúča stratí všetky odomykacie kľúče aj súpravu, úložisko sa nedá obnoviť.

## Členovia

Členov spravujete v portáli na stránke **Členovia trezora**.

1. **Pridanie.** Nový člen vytvorí v prehliadači dvojicu kľúčov a odomknutý prehliadač správcu mu zapečatí kľúč organizácie.
2. **Overenie.** Pred zdieľaním kľúča člen prečíta kód z vlastnej obrazovky, telefonicky alebo osobne, a správca ho zadá. Potom správca prečíta kód trezoru a člen ho zadá skôr, než kľúč otvorí. Portál zobrazuje oba kódy na stránke so spôsobmi odomknutia.
3. **Odobratie.** Kľúče a tokeny člena sa okamžite odstránia. Vyžaduje sa dvojfaktorové overenie a opätovné overenie totožnosti.

## Zmena kľúča organizácie

Použite stránku Trezor alebo spustite:

```bash
rdc vault rotate-key
```

- Nový kľúč dostane každý člen, ktorého kód správca zadal. Každý z nich pri ďalšom odomknutí zadá kód trezoru, ktorý mu správca prečíta. Všetci ostatní dostanú novú pozvánku.
- Správca, ktorý odomyká prístupovým kľúčom, si najprv uloží novú súpravu na obnovenie. Stará platí, kým sa zmena nedokončí.
- Každá konfigurácia, jej história a politika sa znova zašifrujú.
- Odobratí členovia nedostanú nič.
- Tajomstvá strojov a povolenia agentov prestanú platiť a treba ich vydať znova.

Organizácia môže namiesto toho zvoliť **Po zmene kľúča pozvať znova**: nový kľúč dostane iba správca a všetci ostatní členovia sa pripoja znova cez pozvánku.

## Súvisiace

- [Úložisko konfigurácií](/sk/docs/config-storage)
- [Zabezpečenie úložiska konfigurácií](/sk/docs/config-storage-security)
- [Bezpečnostný model](/sk/docs/security-model)
