---
title: Aplicația mobilă
description: Alertele în browser și în aplicația din magazin, setarea serverului, deblocarea cu telefonul și versiunile de test nesemnate ale aplicației Rediacc.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: ro
sourceHash: "3f0caea4971b12db"
---

# Aplicația mobilă

Aplicația Rediacc este un strat nativ subțire în jurul portalului web. Deschide portalul serverului pe care se află contul, deci fiecare ecran corespunde acelui server.

## Alerte

Alertele conțin doar identificatori, niciodată date din depozite, și deschid aprobarea, cazul sau chatul automat pe care îl indică.

- **Alertele din browser** funcționează în orice instalare. Portalul poate fi instalat ca aplicație din browser, iar browserul afișează o notificare de sistem chiar și când fila este închisă. Activați-le din cardul de setări.
- **Alertele aplicației din magazin** sunt notificări native trimise din cloudul Rediacc. Instalările rulate de o firmă le retransmit numai după ce administratorul activează retransmiterea. Retransmiterea conține un identificator de instalare și un identificator opac, niciodată conținut.

## Alegerea serverului

Primul ecran întreabă pe ce server Rediacc se află contul. Cloudul Rediacc oferă eu, us și asia. O firmă care rulează ea însăși Rediacc introduce propria adresă, de exemplu `https://portal.example.com`. Înainte de salvare, adresa este verificată pe baza informațiilor publice ale serverului și a versiunii API-ului său. Se pot salva mai multe servere, iar aplicația îl deschide pe cel selectat.

## Deblocarea cu telefonul

Deblocarea configurației folosește o cheie de acces (passkey) de pe telefon. Cheia este deblocată pe telefon, iar serverul nu o vede niciodată. Pe un server propriu, iOS face conectarea prin fereastra de autentificare web a sistemului, pe paginile proprii ale serverului.

## Versiuni nesemnate

Versiunile de test sunt nesemnate până când vor exista conturi în magazine: un APK de depanare pentru Android, un pachet Android și o versiune pentru simulatorul iOS. [Pagina de descărcări](/ro/downloads) le listează cu sumele de control SHA-256, iar o versiune trebuie verificată cu suma ei de control înainte de instalare. Versiunile pentru Android rulează pe un emulator cu un furnizor de date de autentificare de test, așa că fluxul de deblocare este testat fără un telefon fizic.
