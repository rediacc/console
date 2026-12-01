---
title: Mobile App
description: Alerts in the browser and the store app, the server setting, phone unlock and the unsigned test builds of the Rediacc app.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: en
---

# Mobile App

The Rediacc app is a thin native shell around the web portal. It opens the portal of the server that holds the account, so every screen matches that server.

## Alerts

Alerts carry ids only, never repository data, and open the approval, the case or the automated chat they name.

- **Browser alerts** work on every installation. The portal can be installed as an app from the browser, and the browser shows a system notification even when the tab is closed. Enable them from the settings card.
- **Store app alerts** are native notifications sent from Rediacc cloud. Installations run by a company relay them only after the administrator turns the relay on. The relay carries an installation id and an opaque id, never content.

## Choosing the Server

The first screen asks which Rediacc server the account lives on. Rediacc cloud offers eu, us and asia. A company running Rediacc itself enters its own address, for example `https://rediacc.example.com`. The address is checked against the server's public information and its API version before it is saved. Several servers can be saved, and the app opens the selected one.

## Phone Unlock

Unlocking the config uses a passkey on the phone. The app calls the platform passkey service with the PRF extension, so the key derives on the device and the server never sees it. On a custom server, iOS signs in through the system web authentication sheet on the server's own pages.

## Unsigned Builds

Test builds are unsigned until store accounts exist: an Android debug APK, an Android bundle and an iOS simulator build. The [downloads page](/en/downloads) lists them with their SHA-256 checksums, and a build should be verified against its checksum before it is installed. Android builds run on an emulator with a test credential provider, so the unlock flow is tested without a physical phone.
