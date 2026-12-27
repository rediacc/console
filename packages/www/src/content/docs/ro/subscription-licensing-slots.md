---
title: "Sisteme și clustere"
description: "Câte sisteme acoperă o licență, de ce un sistem nou este gratuit în primele 7 zile, ce se întâmplă peste limită și cum sunt numărate clusterele."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: ro
sourceHash: "fe45ab4fe73577b3"
---

# Sisteme și clustere

O licență acoperă până la 5 sisteme care rulează aplicațiile clientului, toate în același timp. Un sistem nou este gratuit în primele 7 zile, așa că un test scurt, o mutare sau o înlocuire pe alt sistem nu necesită o licență suplimentară. Numărul de licențe din fiecare plan este pe [pagina de prețuri](/ro/pricing).

## Cum este numărat un sistem

- Un sistem se numără din a opta zi după prima lui licență de aplicație, atât timp cât o aplicație de pe el are o licență a cărei dată de reînnoire nu a trecut.
- Sunt posibile în același timp atâtea sisteme noi câte acoperă planul și niciodată mai mult de 100, dacă în comandă nu se prevede altfel. Lucrările noi pe încă unul sunt refuzate și nu se creează nimic. Restaurarea propriilor date ale clientului funcționează totuși acolo; dacă aveți un `rdc` mai vechi, actualizați-l mai întâi.
- Un sistem este numărat după identitatea hardware și de sistem. Un sistem mutat pe hardware nou rămâne același sistem dacă licența lui este reîmprospătată în cel mult 40 de zile de la emiterea ei sau în cel mult 72 de ore într-un plan gratuit care nu a plătit niciodată. Un sistem reinstalat este un sistem nou.
- Un sistem care doar stochează o copie trimisă, niciodată pornită, nu se numără.

| Plan | Sisteme acoperite | Sisteme noi în același timp |
|---|---|---|
| Cont gratuit | 2 | 2 |
| Professional, gratuit pentru cei care se califică | 3 (1 până la finalizarea aprobării) | 3 (1) |
| Professional | 5 pe licență | același număr |
| Business | 5 pe licență | același număr, cel mult 100 |
| Enterprise | 5 pe licență sau numărul din comandă | 100 sau numărul din comandă |

## Eliminarea unui sistem

Eliminați un sistem care nu mai este folosit, iar locul lui se eliberează imediat. Tot ce se află pe el continuă să funcționeze: aplicațiile, reînnoirile de licențe, backupurile și restaurarea propriilor date ale clientului. Numai lucrările noi așteaptă acolo 7 zile. Dacă sistemul este încă folosit după 7 zile, revine de la sine și se numără din nou. Un sistem oprit rămâne eliminat. Un proprietar sau un administrator poate elimina orice sistem și poate anula eliminarea în 24 de ore. În primele 7 zile ale unui sistem, îl poate elimina și cel care l-a adăugat, cu anulare în același fel.

## Peste limită

Cu mai multe sisteme decât acoperă planul, nimic din ce rulează nu se oprește și nu există costuri suplimentare.

| Când | Ce așteaptă | Ce continuă |
|---|---|---|
| Din ziua în care un sistem se numără și planul este plin | Lucrările noi pe sistemele suplimentare: creare, copiere, mutare pe ele, restaurare de test | Aplicațiile pornite, repornirile, reînnoirile, backupurile |
| După 30 de zile | Aceleași lucrări pe toate sistemele | La fel, plus mutarea unei aplicații pe un sistem acoperit |
| Restaurarea propriilor date ale clientului | Nu așteaptă niciodată. Dacă aveți un `rdc` mai vechi, actualizați-l mai întâi | Funcționează pe fiecare sistem, și pe unul eliminat |
| Din nou în limitele planului, după eliminarea unui sistem sau adăugarea unei licențe | Nimic | Totul, imediat |

Sistemele suplimentare sunt cele adăugate ultimele, dacă un proprietar sau un administrator nu alege altele. Proprietarul primește un e-mail în ziua 5 a unui sistem nou care va depăși planul, în ziua în care planul este depășit, precum și după 7 și 23 de zile. Ultimele trei e-mailuri numesc sistemele suplimentare și ziua de la care lucrările noi așteaptă pe toate sistemele. Această perioadă începe cu e-mailul despre depășirea planului. Dacă numărătoarea pare greșită, răspundeți la e-mail sau scrieți la [asistență](/ro/contact): o persoană o verifică. Până la răspuns, nicio lucrare nu așteaptă din cauza numărătorii, iar cele 30 de zile sunt suspendate.

## Emiteri lunare de licențe de depozit

Pagina de utilizare din portal și `rdc plan status -m <machine>` arată numărul pentru luna calendaristică în curs (UTC). O aplicație se numără o singură dată pentru fiecare sistem și lună. O licență suplimentară pentru ea pe acel sistem, de exemplu din `rdc plan refresh`, nu se numără. Nici reînnoirile proprii ale sistemului și încercările eșuate nu se numără.

## Clustere

Clusterele fac parte dintr-un contract Enterprise, încheiat cu un partener local certificat sau direct cu Rediacc. Nu este o opțiune pe care o puteți activa pe cont propriu.

1. **Un nod este un sistem.** Clusterul în sine nu se numără, dar fiecare nod care rulează aplicații se numără.
2. **Construirea este gratuită.** Crearea clusterului, adăugarea nodurilor și pornirea planului de control nu necesită licență. Un nod se numără odată ce o aplicație este plasată pe el, iar primele 7 zile ale lui sunt gratuite, ca la orice sistem.
3. **Un fork de cluster pe noduri existente** nu adaugă niciun sistem. Fiecare depozit din clusterul obținut prin fork primește propria licență la prima utilizare.
4. **Micșorarea unui cluster** sau distrugerea lui eliberează locurile nodurilor lui.
5. **Creșterea nu oprește nimic.** Un cluster cu mai multe noduri decât acoperă planul continuă să funcționeze. Lucrările noi așteaptă, așa cum este descris la [Peste limită](#over-the-limit).

Numărul de sisteme pentru clustere se stabilește în comandă. Consultați [Contact](/ro/contact) ca să începeți discuția.

## Pagini conexe

- [Abonament și licențiere](/ro/docs/subscription-licensing)
- [Reînnoirea licențelor pe sisteme](/ro/docs/subscription-licensing-renewal)
