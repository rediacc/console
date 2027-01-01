---
title: "Stocarea configurațiilor: înregistrare și sincronizare"
description: "Conectați CLI-ul la stocarea configurațiilor, inclusiv pe un server fără browser (cu un secret de sistem), citiți offline și restaurați versiuni."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: ro
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Înregistrare și sincronizare

`rdc vault enable` conectează configurația CLI activă la spațiul criptat. După conectare, configurația se sincronizează la fiecare comandă, citirile funcționează offline, iar versiunile vechi pot fi restaurate.

## Conectarea CLI-ului

1. Conectați-vă cu `rdc auth login`.
2. Rulați `rdc vault enable`. CLI-ul afișează un link și un **cod de asociere**, de exemplu `7KQ2-M9XD-P4RT`.
3. Deschideți linkul într-un browser conectat la același cont și introduceți codul de asociere din terminal.
4. Deblocați cu o cheie de deblocare.
5. CLI-ul își salvează cheia de dispozitiv în keyring-ul sistemului de operare și raportează reușita.

Cererea expiră după 10 minute, iar Ctrl+C o anulează. CLI-ul și browserul nu comunică niciodată direct, așa că metoda funcționează pe un server fără browser, în WSL cu browserul pe Windows sau cu un telefon. Un link înlocuit nu trece de compararea codului de asociere și nu se eliberează nimic.

Când spațiul este gol, activarea îl populează din configurația locală și o preia înapoi, pentru a dovedi că drumul dus-întors funcționează. Când copia de pe server este încă goală, cum se întâmplă după prima configurare în portal, CLI-ul propune să încarce în ea configurația locală. Când spațiul are deja conținut, activarea îl compară cu configurația și se oprește la o divergență reală, cu excepția cazului în care folosiți `--force`. `--config-id <id>` se atașează la o configurație existentă.

## Sisteme fără interfață

Un server sau un runner CI fără browser se înregistrează cu un secret de sistem.

1. Generați secretul pe pagina **Secrete de sistem**, cu spațiul deblocat. Secretul `RM1-` se afișează o singură dată, împreună cu id-ul lui, și este limitat la echipa selectată în portal.
2. Creați un token API cu permisiunea `config:enroll` pentru aceeași echipă. Un token al altei echipe nu poate înregistra secretul.
3. Înregistrați:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Secretul vine din `REDIACC_MACHINE_SECRET`, altfel de la intrarea standard, altfel dintr-o solicitare ascunsă, și nu este niciodată un argument de linie de comandă. Un secret de sistem acționează în numele membrului care l-a generat. Revocarea lui oprește înregistrările noi și tokenurile lui.

## Citiri și scrieri offline

- **Citirile funcționează offline** dintr-o memorie cache criptată, cu un avertisment despre vechime care indică versiunea și ora din cache.
- **Scrierile necesită serverul** și eșuează în siguranță dacă acesta lipsește. O comandă reușită înseamnă că modificarea este pe server.
- **Modificările simultane** de pe două sisteme sunt îmbinate prin preluare, reaplicare și trimitere, așa că o modificare făcută în același timp în altă parte nu este suprascrisă.
- **O configurație locală** fără blocul `remote` funcționează complet offline.

## Memoria cache locală sigilată

O configurație conectată la spațiul criptat este sigilată implicit pe disc. Fiecare secret din fișierul cache este stocat ca text cifrat cu o cheie aleatorie păstrată în keyring-ul sistemului de operare (Secret Service, Keychain, DPAPI sau keyring-ul kernelului Linux). Câmpurile publice, cum ar fi numele sistemelor și ale depozitelor, rămân lizibile, așa că listarea lor nu necesită nicio cheie.

- **Sigilarea se face la următoarea scriere.** O configurație existentă conectată la spațiu este sigilată la următoarea salvare, inclusiv la o reîmprospătare a memoriei cache, iar copia ei `.bak` este suprascrisă cu octeții sigilați. O configurație locală nu este sigilată în acest mod.
- **Parolă principală opțională.** `rdc config master-password set` adaugă o parolă peste cheia din keyring, iar `change` și `remove` o gestionează. Parola se citește dintr-o solicitare sau din `--password-file`, niciodată dintr-o opțiune cu valoare.
- **Renunțare.** `rdc config seal off` păstrează o configurație nesigilată, `rdc config seal on` o sigilează din nou, iar `rdc config seal status` arată starea.
- **Dacă cheia din keyring se pierde**, de exemplu după o repornire care golește keyring-ul kernelului Linux, CLI-ul preia din nou configurația din spațiu, o sigilează cu o cheie nouă și afișează un singur mesaj. Offline, listarea funcționează în continuare, iar citirea unui secret cere `rdc vault refresh`. Tokenul API stocat nu poate fi citit după pierderea cheii, așa că rulați `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` dezactivează sigilarea.** Cheia ar sta în text clar lângă configurație, așa că scrierile continuă nesigilate, cu un mesaj, iar `rdc config seal on` eșuează.
- **Dezactivarea spațiului** cu `rdc vault disable` sau `--local` desigilează configurația și elimină intrarea din keyring.

## Ce se sincronizează

Tot ce este într-o configurație se sincronizează, cu excepția acestor câmpuri locale dispozitivului: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` și `account.e2ePublicKey`.

## Versiuni și restaurare

Serverul păstrează ultimele 50 de versiuni ale fiecărei configurații.

```bash
rdc vault versions
rdc vault restore <version>
```

O restaurare publică vechiul conținut ca versiune nouă peste cea curentă, iar fiecare dispozitiv o primește la următoarea preluare. `rdc vault status` arată conexiunea, iar `rdc vault disable` deconectează.

## Pagini conexe

- [Stocarea configurațiilor](/ro/docs/config-storage)
- [Chei și recuperare](/ro/docs/config-storage-keys)
- [Structura configurației](/ro/docs/architecture-config)
