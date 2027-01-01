---
title: Mobilní aplikace
description: Upozornění v prohlížeči a v aplikaci z obchodu, nastavení serveru, odemykání telefonem a nepodepsaná testovací sestavení aplikace Rediacc.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: cs
sourceHash: "3f0caea4971b12db"
---

# Mobilní aplikace

Aplikace Rediacc je tenká nativní obálka kolem webového portálu. Otevírá portál serveru, na kterém je účet, takže každá obrazovka odpovídá tomuto serveru.

## Upozornění

Upozornění obsahují jen identifikátory, nikdy data repozitářů, a otevřou schválení, případ nebo automatický chat, který jmenují.

- **Upozornění v prohlížeči** fungují v každé instalaci. Portál lze z prohlížeče nainstalovat jako aplikaci a prohlížeč zobrazí systémové oznámení, i když je karta zavřená. Zapnete je na kartě v nastavení.
- **Upozornění aplikace z obchodu** jsou nativní oznámení odesílaná z cloudu Rediacc. Instalace provozované firmou je předávají, až když správce předávání zapne. Předávání přenáší identifikátor instalace a identifikátor, který sám nic neprozrazuje, nikdy obsah.

## Výběr serveru

První obrazovka se zeptá, na kterém serveru Rediacc je účet. Cloud Rediacc nabízí eu, us a asia. Firma, která provozuje Rediacc sama, zadá vlastní adresu, například `https://portal.example.com`. Adresa se před uložením ověří podle veřejných informací serveru a verze jeho API. Lze uložit více serverů a aplikace otevře vybraný.

## Odemykání telefonem

K odemčení konfigurace slouží přístupový klíč v telefonu. Klíč se odemyká v telefonu a server ho nikdy nevidí. U vlastního serveru se iOS přihlašuje přes systémový webový ověřovací panel na stránkách samotného serveru.

## Nepodepsaná sestavení

Dokud neexistují účty v obchodech, jsou testovací sestavení nepodepsaná: ladicí APK pro Android, balíček pro Android a sestavení pro simulátor iOS. [Stránka ke stažení](/cs/downloads) je uvádí s kontrolními součty SHA-256 a sestavení je třeba před instalací ověřit podle jeho kontrolního součtu. Sestavení pro Android běží na emulátoru s testovacím poskytovatelem přihlašovacích údajů, takže postup odemykání se testuje bez fyzického telefonu.
