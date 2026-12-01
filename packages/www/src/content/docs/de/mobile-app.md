---
title: Mobile App
description: Benachrichtigungen im Browser und in der Store-App, die Servereinstellung, Entsperren per Smartphone und die unsignierten Testbuilds der Rediacc-App.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: de
sourceHash: "8ec4ce92333883e2"
sourceCommit: "910deb4e3d0001d4d3a4c6641ed0cf525923f0ef"
---

# Mobile App

Die Rediacc-App ist eine dünne native Hülle um das Web-Portal. Sie öffnet das Portal des Servers, auf dem das Konto liegt, sodass jede Ansicht zu diesem Server passt.

## Benachrichtigungen

Benachrichtigungen enthalten nur IDs, nie Repository-Daten, und öffnen die Freigabe, den Fall oder den automatisierten Chat, den sie benennen.

- **Browser-Benachrichtigungen** funktionieren in jeder Installation. Das Portal lässt sich aus dem Browser als App installieren, und der Browser zeigt eine Systembenachrichtigung auch bei geschlossenem Tab. Aktiviert werden sie in der Einstellungskarte.
- **Benachrichtigungen der Store-App** sind native Mitteilungen aus der Rediacc Cloud. Installationen, die ein Unternehmen betreibt, leiten sie erst weiter, nachdem der Administrator die Weiterleitung eingeschaltet hat. Die Weiterleitung enthält eine Installations-ID und eine undurchsichtige ID, nie Inhalte.

## Den Server wählen

Der erste Bildschirm fragt, auf welchem Rediacc-Server das Konto liegt. Die Rediacc Cloud bietet eu, us und asia. Ein Unternehmen, das Rediacc selbst betreibt, gibt seine eigene Adresse ein, zum Beispiel `https://portal.example.com`. Die Adresse wird vor dem Speichern gegen die öffentlichen Informationen des Servers und seine API-Version geprüft. Mehrere Server lassen sich speichern, und die App öffnet den ausgewählten.

## Entsperren per Smartphone

Zum Entsperren der Konfiguration dient ein Passkey auf dem Smartphone. Die App ruft den Passkey-Dienst der Plattform mit der PRF-Erweiterung auf, sodass der Schlüssel auf dem Gerät entsteht und der Server ihn nie sieht. Bei einem eigenen Server meldet sich iOS über das System-Fenster für Web-Authentifizierung auf den eigenen Seiten des Servers an.

## Unsignierte Builds

Testbuilds bleiben unsigniert, bis Store-Konten existieren: ein Android-Debug-APK, ein Android-Bundle und ein Build für den iOS-Simulator. Die [Download-Seite](/de/downloads) listet sie mit ihren SHA-256-Prüfsummen auf, und ein Build sollte vor der Installation anhand seiner Prüfsumme verifiziert werden. Android-Builds laufen auf einem Emulator mit einem Test-Credential-Provider, sodass der Entsperrvorgang ohne physisches Smartphone getestet wird.
