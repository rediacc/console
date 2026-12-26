---
title: Mobilná aplikácia
description: Upozornenia v prehliadači a v aplikácii z obchodu, nastavenie servera, odomykanie telefónom a nepodpísané testovacie zostavenia aplikácie Rediacc.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: sk
sourceHash: "3f0caea4971b12db"
---

# Mobilná aplikácia

Aplikácia Rediacc je tenký natívny obal okolo webového portálu. Otvára portál servera, na ktorom je účet, takže každá obrazovka zodpovedá tomuto serveru.

## Upozornenia

Upozornenia nesú iba identifikátory, nikdy údaje repozitárov, a otvoria schválenie, prípad alebo automatizovaný chat, ktorý uvádzajú.

- **Upozornenia v prehliadači** fungujú pri každej inštalácii. Portál sa dá z prehliadača nainštalovať ako aplikácia a prehliadač zobrazí systémové oznámenie, aj keď je karta zavretá. Zapnete ich na karte v nastaveniach.
- **Upozornenia aplikácie z obchodu** sú natívne oznámenia posielané z cloudu Rediacc. Inštalácie prevádzkované firmou ich preposielajú až po tom, ako správca zapne preposielanie. Prenáša sa iba identifikátor inštalácie a identifikátor bez čitateľného významu, nikdy obsah.

## Výber servera

Prvá obrazovka sa pýta, na ktorom serveri Rediacc je účet. Cloud Rediacc ponúka eu, us a asia. Firma, ktorá prevádzkuje Rediacc sama, zadá vlastnú adresu, napríklad `https://portal.example.com`. Adresa sa pred uložením overí podľa verejných informácií servera a verzie jeho API. Uložiť možno viacero serverov a aplikácia otvorí vybraný.

## Odomykanie telefónom

Na odomknutie konfigurácie sa používa prístupový kľúč v telefóne. Kľúč sa odomkne v telefóne a server ho nikdy nevidí. Pri vlastnom serveri sa iOS prihlasuje cez systémové okno webového overenia na vlastných stránkach servera.

## Nepodpísané zostavenia

Kým neexistujú účty v obchodoch, testovacie zostavenia nie sú podpísané: ladiaci APK pre Android, balík pre Android a zostavenie pre simulátor iOS. [Stránka na stiahnutie](/sk/downloads) ich uvádza s kontrolnými súčtami SHA-256 a pred inštaláciou treba zostavenie overiť podľa jeho kontrolného súčtu. Zostavenia pre Android bežia na emulátore s testovacím poskytovateľom prihlasovacích údajov, takže odomykanie sa testuje bez fyzického telefónu.
