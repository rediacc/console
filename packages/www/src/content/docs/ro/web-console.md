---
title: Consola web
description: Rulați întregul CLI rdc din browser, cu formulare, selectoare de resurse, aprobări și istoricul execuțiilor
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: ro
sourceHash: "ce58fbd1a08359b1"
---

# Consola web

Consola web este o interfață în browser pentru CLI-ul `rdc`, la `/account/console`. Este generată din contractul CLI, astfel că fiecare comandă are un formular cu validare și selectoare de resurse, iar comenzile noi apar automat. Fiecare comandă care poate [rula printr-un proxy](/ro/docs/proxy-and-executor#what-can-run-through-a-proxy) are și un buton Executare.

Consola este o funcție plătită, ascunsă în planul Free și controlată prin roluri, astfel că un administrator al organizației decide cine o vede.

## Deblocarea configurației

Consola citește sistemele, depozitele și alte resurse din [spațiul de configurații](/ro/docs/config-storage) criptat și le decriptează în browser.

- **Blocată**: puteți parcurge catalogul de comenzi și toate formularele.
- **Deblocată**: comenzile rulează, iar selectoarele se completează din configurație. Deblocați cu o cheie de deblocare sau cu codul de recuperare.

O singură deblocare servește toate filele deschise, iar configurația rămâne deblocată și după reîncărcarea paginii. Secretele apar mascate, iar câte o singură valoare este afișată timp de 2 minute. Configurația se blochează la cerere, la deconectare sau după timpul de inactivitate ales de membru (de la 5 minute la 4 ore, implicit 30 de minute), plafonat de organizație. Când o echipă are mai multe configurații, consola o deschide pe cea implicită a echipei. Consultați [Configurații pe echipă](/ro/docs/config-storage#configs-per-team).

## Rularea unei comenzi

1. Găsiți comanda în catalog sau cu paleta de comenzi (Cmd-K sau Ctrl-K).
2. Completați formularul. Selectoarele listează sisteme, depozite, datastore-uri, stocări, clustere, furnizori cloud și strategii de backup și se acceptă și o valoare introdusă manual.
3. Faceți clic pe **Executare**. Comanda și cheile părților de configurație pe care serviciul le deschide pentru ea ajung criptate la serviciul de comenzi, iar rezultatul este transmis în flux înapoi. Vedeți [ce deschide serviciul de comenzi găzduit și pentru cât timp](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Copiați în terminal sau într-un script linia de comandă CLI echivalentă afișată în formular.

Selectoarele se filtrează între ele: alegerea unui sistem restrânge selectorul de depozite la acesta, iar un constructor de referințe compune `name:tag@machine`. Unele selectoare rulează o comandă pe loc, de exemplu pentru containerele de pe un sistem.

Multe comenzi care modifică configurația, cum ar fi `config set` sau `machine add`, rulează și ele pe serviciul de comenzi. Serviciul returnează modificarea, iar browserul o verifică și o salvează. Comenzile care nu pot rula acolo, cum ar fi `config edit`, ajung în editorul de configurație al consolei, unde modificarea este criptată și trimisă. Consultați [Proxy și executant](/ro/docs/proxy-and-executor) pentru comenzile care rulează la distanță.

## Aprobări

O comandă periculoasă modifică sau șterge date de pe un sistem sau dintr-un depozit și necesită o aprobare.

- **Modul sigur (implicit).** Consola afișează comanda completă și cere o confirmare cu cheia de aprobare, valabilă o singură dată pentru acea comandă.
- **Permitere riscantă.** Când organizația o permite, un membru o activează pentru un interval de la 15 minute la 8 ore. Un banner arată ora de încheiere, iar intervalul se încheie mai devreme dacă se blochează configurația.
- **Nu sunt acoperite.** Depozitele grand și ștergerile de depozite întregi cer aprobare și când Permitere riscantă este activă, iar Permitere riscantă nu se aplică comenzilor propuse de un AI. AI-ul întreabă membrul înaintea unor pași, iar alți pași pot rula fără întrebare.

Implicit, cheia de acces cu care deblocați servește și la aprobare. Consultați [Chei de deblocare și chei de aprobare](/ro/docs/config-storage#unlock-keys-and-approval-keys).

## Adăugarea unui sistem

Serviciul de comenzi se conectează numai la sisteme cu o identitate de gazdă înregistrată. Pentru un sistem nou, consola afișează amprenta, iar un administrator o confirmă o singură dată. O cheie de gazdă schimbată este refuzată până când un administrator o confirmă pe cea nouă.

## Navigare

- **Paginile de resurse** listează sisteme, depozite și joburi, cu comenzile atașate ca acțiuni.
- **Istoricul execuțiilor** păstrează execuțiile anterioare pe sesiune, pentru a verifica rezultatul și a le rula din nou cu aceiași parametri.

## Pagini conexe

- [Stocarea configurațiilor](/ro/docs/config-storage)
- [Proxy și executant](/ro/docs/proxy-and-executor)
- [Modelul de securitate](/ro/docs/security-model)
