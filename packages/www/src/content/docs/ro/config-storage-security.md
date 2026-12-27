---
title: Securitatea stocării configurațiilor
description: "Poate Rediacc să citească parolele și cheile salvate? Ce protejează stocarea configurațiilor, ce nu poate proteja și cum se rezolvă erorile frecvente."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: ro
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Securitatea stocării configurațiilor

Rediacc nu poate citi parolele, cheile sau alte valori dintr-o configurație stocată, pentru că serverul său nu deține nicio cheie care să deschidă vreuna. O comandă sau un chat care rulează pe serviciul de comenzi găzduit este altceva: acel serviciu deschide părțile de care are nevoie în memoria sa de lucru, pentru un timp limitat ([ce deschide și pentru cât timp](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Stocarea configurațiilor este construită astfel încât compromiterea datelor stocate pe server să nu expună o configurație. Un server care servește o aplicație web modificată este un caz diferit. Această pagină arată ce este protejat, ce nu poate opri nicio arhitectură și cum se rezolvă erorile frecvente.

## Ce este protejat

Configurațiile stocate rămân confidențiale dacă serverul este compromis: acesta nu deține nicio cheie a organizației, niciun secret de deblocare și nicio cheie privată. Fiecare configurație este legată de spațiul, echipa și versiunea ei, deci serverul nu o poate înlocui sau modifica fără ca acest lucru să fie detectat.

În mod implicit, echipele sunt separate prin **controlul accesului pe server, nu prin izolare criptografică**: o singură cheie a organizației criptează configurațiile tuturor echipelor, iar serverul impune ce echipe poate citi un membru. Cu [izolarea echipelor](/ro/docs/config-storage#team-isolation), fiecare echipă are propria cheie; trecerea unei organizații la aceasta nu este disponibilă în această versiune.

## Ce nu poate opri nicio arhitectură

Instrumentele pentru dezvoltatori din browserul propriu deblocat al unei persoane, un script care rulează în pagină cât timp aceasta este deblocată, o aplicație web rău intenționată servită de un server în care nu se poate avea încredere și extensiile de browser cu acces la pagină.

## Ce poate și ce nu poate face serverul

| Serverul poate | Serverul nu poate |
|---|---|
| Să vadă identificatorii configurațiilor, echipele, numerele de versiune, marcajele de timp, dimensiunile obiectelor criptate, numărul și tipurile câmpurilor și adresele IP ale clienților | Să vadă numele sistemelor, depozitelor sau stocărilor (acestea sunt mascate) ori vreo valoare din configurație |
| Să vadă numărul de părți sigilate ale unei configurații (fiecare sistem, depozit și furnizor de AI este o parte separată, la fel și setările și cheile) și astfel să vadă că o parte a fost adăugată sau eliminată | Să vadă numele unei părți |
| Să refuze, să întârzie sau să șteargă configurații și istoricul lor | Să servească conținutul unei configurații drept al alteia sau să îl editeze fără ca dispozitivul să detecteze |
| Să servească o versiune veche unui dispozitiv care nu a văzut niciodată una mai nouă | Să servească CLI-ului o versiune mai veche decât una pe care acesta a văzut-o deja |
| Să vă ascundă o versiune sau să păstreze o copie a unei versiuni pe care ați șters-o | Să prezinte o versiune drept alta |

## În browser

- Cheia organizației rămâne în interiorul unui singur worker de fundal al browserului și nu poate fi exportată. O singură deblocare servește toate filele deschise.
- Secretele apar mascate, iar câte o singură valoare este afișată timp de 2 minute.
- Configurația se blochează la cerere, la deconectare sau după timpul de inactivitate ales de membru (de la 5 minute la 4 ore, implicit 30 de minute), plafonat de organizație. O blocare încheie și sesiunile de comandă și perioada de Permitere riscantă.

## Alte măsuri de protecție

- **Ștergerea cere o dovadă.** Eliminarea unei valori salvate cere dovada că valoarea era cunoscută, astfel că un agent cu acces parțial nu poate elimina câmpuri pe neobservate.
- **Tokenuri rotative.** Tokenurile de configurație se schimbă la fiecare cerere, sunt legate de adresa IP de la prima utilizare și expiră după 7 zile fără utilizare.
- **Sigilate în repaus.** Fișierele locale de cache și de tokenuri păstrează secretele numai ca text cifrat, sub o cheie din keyring-ul sistemului de operare, deci un fișier de configurație copiat sau un backup nu le expune cât timp sigilarea este activă (`rdc config seal off` și `REDIACC_SECRET_STORE=file` o dezactivează; consultați [Înregistrare și sincronizare](/ro/docs/config-storage-sync)).
- **Revocare.** La eliminarea unui membru, cheile și tokenurile sale sunt șterse imediat. Ce a descărcat deja rămâne pe dispozitivul său, iar următoarea schimbare a cheii îl împiedică să deschidă versiunile ulterioare cu cheia veche.

## Depanare

| Eroare | Cauză | Rezolvare |
|---|---|---|
| PRF not supported | Cheia de acces nu poate produce un secret PRF | Folosiți-o ca cheie de aprobare și deblocați cu un furnizor PRF sau cu un telefon prin cod QR |
| X25519 not supported | Browser prea vechi | Actualizați la Chrome 133+, Edge 133+, Firefox 130+ sau Safari 17+ |
| Already configured | Există deja un spațiu pentru organizație | Gestionați-l la `/account/config-storage` |
| Token expired | Nicio activitate timp de 7 zile sau o schimbare de rețea | Rulați `rdc auth login` sau `rdc vault enable` |
| Configurația a revenit la o versiune mai veche | Serverul a returnat o copie mai veche decât cea pe care dispozitivul o văzuse deja | Reîncercați și raportați dacă problema persistă |
| Nu se poate elimina ultimul membru | Spațiul ar rămâne blocat definitiv | Adăugați mai întâi alt membru |
| Aprobare refuzată | Comanda s-a schimbat după aprobare sau aprobarea a fost deja folosită | Rulați comanda din nou și aprobați-o |

## Pagini conexe

- [Stocarea configurațiilor](/ro/docs/config-storage)
- [Modelul de securitate](/ro/docs/security-model)
- [Proxy și executant](/ro/docs/proxy-and-executor)
