---
title: Mobilapp
description: Advarsler i browseren og appen fra app-butikken, serverindstillingen, oplåsning med telefonen og de usignerede testversioner af Rediacc-appen.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: da
sourceHash: "3f0caea4971b12db"
---

# Mobilapp

Rediacc-appen er en tynd native skal omkring webportalen. Den åbner portalen på den server, hvor kontoen ligger, så alle skærmbilleder svarer til den server.

## Advarsler

Advarsler indeholder kun id'er, aldrig data fra repositories, og de åbner den godkendelse, den sag eller den automatiserede chat, de nævner.

- **Browseradvarsler** virker på alle installationer. Portalen kan installeres som app fra browseren, og browseren viser en systemnotifikation, selv når fanen er lukket. Slå dem til fra indstillingskortet.
- **Advarsler i appen fra app-butikken** er native notifikationer, der sendes fra Rediaccs cloud. Installationer, som en virksomhed selv driver, videresender dem først, når administratoren har slået videresendelsen til. Videresendelsen indeholder et installations-id og et id, der ikke røber noget, aldrig indhold.

## Valg af server

Det første skærmbillede spørger, hvilken Rediacc-server kontoen ligger på. Rediaccs cloud tilbyder eu, us og asia. En virksomhed, der selv driver Rediacc, indtaster sin egen adresse, for eksempel `https://portal.example.com`. Adressen kontrolleres mod serverens offentlige oplysninger og dens API-version, før den gemmes. Der kan gemmes flere servere, og appen åbner den valgte.

## Oplåsning med telefonen

Konfigurationen låses op med en adgangsnøgle på telefonen. Nøglen låses op på telefonen, og serveren ser den aldrig. På en server, som en virksomhed selv driver, logger iOS ind på serverens egne sider via systemets vindue til webgodkendelse.

## Usignerede versioner

Testversionerne er usignerede, indtil der findes konti i app-butikkerne: en debug-APK til Android, et Android-bundle og en version til iOS-simulatoren. [Downloadsiden](/da/downloads) viser dem med deres SHA-256-kontrolsummer, og en version bør kontrolleres mod sin kontrolsum, før den installeres. Android-versionerne kører på en emulator med en testudbyder af adgangsoplysninger, så oplåsningen testes uden en fysisk telefon.
