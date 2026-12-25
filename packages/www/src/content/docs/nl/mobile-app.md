---
title: Mobiele app
description: Meldingen in de browser en de app uit de store, de serverinstelling, ontgrendelen met de telefoon en de niet-ondertekende testversies van de Rediacc-app.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: nl
sourceHash: "3f0caea4971b12db"
---

# Mobiele app

De Rediacc-app is een dunne native schil rond het webportaal. De app opent het portaal van de server waarop het account staat, dus elk scherm komt overeen met die server.

## Meldingen

Meldingen bevatten alleen id's, nooit gegevens van repository's, en openen de goedkeuring, het dossier of de geautomatiseerde chat die ze noemen.

- **Browsermeldingen** werken bij elke installatie. Het portaal kan vanuit de browser als app worden geïnstalleerd, en de browser toont een systeemmelding, ook als het tabblad gesloten is. Schakel ze in via de instellingenkaart.
- **Meldingen van de app uit de store** zijn native meldingen die vanuit de Rediacc-cloud worden verzonden. Installaties die een bedrijf zelf draait, geven ze pas door nadat de beheerder de doorgifte heeft ingeschakeld. De doorgifte bevat een installatie-id en een id waaruit niets is af te leiden, nooit inhoud.

## De server kiezen

Het eerste scherm vraagt op welke Rediacc-server het account staat. De Rediacc-cloud biedt eu, us en asia. Een bedrijf dat Rediacc zelf draait, voert zijn eigen adres in, bijvoorbeeld `https://portal.example.com`. Het adres wordt vóór het opslaan getoetst aan de openbare informatie van de server en de API-versie. Er kunnen meerdere servers worden opgeslagen, en de app opent de geselecteerde.

## Ontgrendelen met de telefoon

Voor het ontgrendelen van de configuratie wordt een passkey op de telefoon gebruikt. De sleutel wordt op de telefoon ontgrendeld en de server ziet die nooit. Bij een eigen server logt iOS in via het systeemvenster voor webauthenticatie op de eigen pagina's van de server.

## Niet-ondertekende versies

Testversies zijn niet ondertekend totdat er accounts in de stores bestaan: een Android-debug-APK, een Android-bundel en een versie voor de iOS-simulator. De [downloadpagina](/nl/downloads) toont ze met hun SHA-256-controlegetallen, en u moet elke versie vóór de installatie met haar controlegetal vergelijken. Android-versies draaien op een emulator met een testprovider voor inloggegevens, zodat de ontgrendeling zonder fysieke telefoon wordt getest.
