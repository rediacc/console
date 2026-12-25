---
title: Autentificare unică și conturi asociate
description: Conectați-vă cu Google, GitHub, Microsoft sau GitLab, asociați aceste conturi cu un singur cont Rediacc și aflați cum rămân sesiunile legate de o singură organizație.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: ro
sourceHash: "8e3fac202dd4dc98"
---

# Autentificare unică și conturi asociate

Conectarea cu un cont social îi permite unei persoane să ajungă în portal cu un cont existent Google, GitHub, Microsoft sau GitLab. Este disponibilă în toate planurile. Un furnizor apare pe pagina de conectare numai dacă serverul îl are configurat.

## Conectarea cu un cont social

1. Pe pagina de conectare, alegeți **Continuare cu** și numele unui furnizor.
2. Furnizorul cere consimțământul și revine la Rediacc.
3. O pagină scurtă de confirmare de la **/account/sso/continue** încheie conectarea.

Fiecare furnizor trebuie să garanteze adresa de e-mail, iar un cont de furnizor care nu poate face asta este refuzat:

- **Google.** Adresa de e-mail trebuie să fie verificată.
- **GitHub.** Contul are nevoie de o adresă de e-mail principală verificată și trebuie să aibă o vechime de cel puțin 7 zile.
- **Microsoft.** Sunt acceptate conturile personale și cele de serviciu. Un cont este identificat prin tenant și ID-ul obiectului, deci aceeași persoană din două tenanturi contează ca două conturi.
- **GitLab.** Adresa de e-mail trebuie să fie confirmată pe gitlab.com.

Un cont este identificat prin ID-ul stabil de la furnizor și niciodată prin adresa de e-mail, deci schimbarea adresei la furnizor nu schimbă contul Rediacc pe care îl deschide.

## Asocierea cu un cont existent

Când adresa de e-mail de la furnizor corespunde unui cont Rediacc existent, nimic nu se asociază automat. Asocierea se finalizează numai după una dintre acestea:

- Browserul are deja o sesiune a acelui cont.
- Se introduce un cod din 6 cifre trimis la adresa de e-mail a contului.

Pentru o adresă de e-mail fără cont se creează unul, acolo unde crearea de conturi este deschisă, iar adresa este marcată ca dovedită. Nu se creează niciun cont dintr-o [țară fără acces](/ro/docs/installation#closed-countries). Într-o țară în care un cont este permis numai pentru uz profesional, conectarea cu un cont social nu creează niciun cont: prima creare de cont necesită o adresă de e-mail și confirmarea utilizării profesionale. Pe o instanță în modul companie, crearea de conturi este închisă, iar conectarea cu un cont social rămâne oprită până când proprietarul o activează.

**Setări** enumeră conturile asociate. Disocierea încheie toate sesiunile conectate prin acel furnizor. Singura cale de acces rămasă nu poate fi disociată, deci mai întâi este nevoie de o parolă sau de un alt furnizor.

## Blocarea datelor de autentificare

O sesiune pornită cu un cont social nu este o sesiune cu date de autentificare proprii. O cerere de a schimba parola, de a înregistra o cheie de acces, de a configura sau dezactiva autentificarea cu doi factori, de a schimba adresa de e-mail, de a acționa asupra materialelor de recuperare sau de a disocia un cont este refuzată cu 403 `LOCAL_FACTOR_REQUIRED` până când sesiunea dovedește un factor local. Un cod nou din aplicația de autentificare sau o verificare cu cheia de acces în aceeași sesiune ridică blocarea pentru 10 minute. Un link de conectare trimis pe e-mail sau o parolă nu contează, iar dovada dintr-o altă sesiune nu este acceptată.

Sesiunile sociale se încheie și la 12 ore de la conectare, indiferent de activitate.

## Sesiuni legate de o organizație

Fiecare sesiune aparține unei singure organizații, aleasă la conectare. Dacă există mai multe organizații și nu este indicată niciuna, sesiunea se leagă de cea folosită ultima dată.

- O cerere care indică altă organizație primește răspunsul 403 `ORG_SESSION_MISMATCH`, iar portalul blochează orice spațiu de configurații deblocat.
- Alegerea altei organizații în meniul spațiului de lucru din portal deschide o sesiune nouă, legată de organizația aleasă, și o încheie pe cea veche. O sesiune socială nu poate schimba organizația, iar o organizație care cere propria autentificare răspunde cu 403 `SSO_REQUIRED` și cu URL-ul ei de conectare.
- O sesiune revocată de server primește răspunsul 401 `SESSION_REBIND`. Sesiunile create înainte de existența acestei legături trebuie să se conecteze încă o dată.

CLI transformă aceste răspunsuri în mesaje simple. După un astfel de mesaj, `rdc auth login` reface conectarea sau se folosește URL-ul de conectare din mesaj, iar apoi comanda se repetă.
