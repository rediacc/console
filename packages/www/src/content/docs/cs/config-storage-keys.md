---
title: Klíče a obnova úložiště konfigurací
description: Odemykací klíče, schvalovací klíče, obnovovací sada, členové a změna klíče organizace
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: cs
sourceHash: "13f1b90e4666afc9"
---

# Klíče a obnova

Každý člen otevírá konfiguraci vlastními odemykacími klíči a nebezpečné příkazy schvaluje schvalovacím klíčem. Tato stránka popisuje typy klíčů, obnovovací sadu, správu členů a změnu klíče organizace. Nastavení popisuje stránka [Úložiště konfigurací](/cs/docs/config-storage).

## Typy klíčů

| Role | Které přístupové klíče | Co dělá |
|---|---|---|
| **Odemykací klíč** | Přístupový klíč, který vytváří tajný údaj PRF | Otevírá konfiguraci |
| **Schvalovací klíč** | Libovolný přístupový klíč | Podepisuje schválení nebezpečných příkazů |
| **Obnovovací kód** | Kód `RC1-` z obnovovací sady | Otevírá konfiguraci, když není po ruce žádný přístupový klíč |

Organizace může na stránce Trezor zapnout volbu **Vyžadovat přístupové klíče**. Členové pak odemykají přístupovým klíčem a jedinou další cestou je obnovovací kód. Odemykací klíče se přidávají a odebírají na stránce Trezor a nic se přitom nemusí znovu šifrovat.

## Kompatibilita přístupových klíčů

| Poskytovatel | Odemykací klíč | Schvalovací klíč |
|---|:---:|:---:|
| YubiKey a další bezpečnostní klíče FIDO2 | Ano | Ano |
| iCloud Klíčenka (macOS 15+, iOS 18+) | Ano | Ano |
| Správce hesel Google | Ano | Ano |
| 1Password, Dashlane | Ano | Ano |
| Rozšíření Bitwarden | Ne | Ano |
| Windows Hello | Ne | Ano |

Počítač bez místního autentizátoru s podporou PRF může použít telefon: prohlížeč zobrazí QR kód a telefon požadavek schválí. Hybridní PRF vyžaduje iOS 18.4+ nebo aktuální Android.

## Obnovovací sada

Každý člen dostane při registraci sadu s názvem úložiště, e-mailem účtu, kódem, QR kódem tohoto kódu a postupem obnovy. Než registrace pokračuje, kontrola uložení si vyžádá poslední 4 znaky kódu nebo naskenování jeho QR kódu. O použití obnovovacího kódu dostanou upozornění všichni členové úložiště. Daný člen si pak kód ponechá, nebo ho nahradí.

## Pojistka proti ztrátě přístupu

Server odmítne odstranit odemykací klíč, odebrat člena nebo přijmout odchod člena, pokud by pak zbyli méně než dva držitelé klíče a žádný obnovovací kód. Tajné klíče strojů a udělená oprávnění agentů se za držitele klíče nepočítají. Když poslední držitel klíče ztratí všechny odemykací klíče i sadu, úložiště nelze obnovit.

## Členové

Členy spravujete na stránce **Členové trezoru** v portálu.

1. **Přidání.** Nový člen si v prohlížeči vytvoří pár klíčů a odemčený prohlížeč správce pro něj zapečetí klíč organizace.
2. **Ověření.** Před sdílením klíče člen přečte kód ze své vlastní obrazovky, po telefonu nebo osobně, a správce ho zadá. Potom správce přečte kód trezoru a člen ho zadá, než klíč otevře. Portál zobrazuje oba kódy na stránce se způsoby odemknutí.
3. **Odebrání.** Klíče a tokeny člena se okamžitě odstraní. Vyžaduje se dvoufaktorové ověřování a opětovné ověření.

## Změna klíče organizace

Použijte stránku Trezor nebo spusťte:

```bash
rdc vault rotate-key
```

- Nový klíč dostane každý člen, jehož kód správce zadal. Každý z nich při příštím odemknutí zadá kód trezoru, který mu správce přečte. Všichni ostatní dostanou novou pozvánku.
- Správce, který odemyká přístupovým klíčem, si nejdřív uloží novou obnovovací sadu. Stará platí, dokud změna neskončí.
- Všechny konfigurace, jejich historie a jejich pravidla se znovu zašifrují.
- Odebraní členové nedostanou nic.
- Tajné klíče strojů a udělená oprávnění agentů zanikají a musí se vydat znovu.

Organizace si místo toho může zvolit možnost **Po změně klíče pozvat znovu**: nový klíč dostane jen správce a všichni ostatní členové se znovu připojí přes pozvánku.

## Související

- [Úložiště konfigurací](/cs/docs/config-storage)
- [Zabezpečení](/cs/docs/config-storage-security)
- [Model zabezpečení](/cs/docs/security-model)
