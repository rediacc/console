---
title: "Certificate de delegare"
description: "Regulile de valabilitate, limita de un singur certificat activ și fluxul din portal pentru certificatele de delegare din instalările on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: ro
sourceHash: "a3d1a527c6db0f6e"
---

# Certificate de delegare

Un certificat de delegare autorizează o instalare on-premise să semneze licențe cu propria cheie, în limitele abonamentului. Organizațiile ale căror sisteme ajung la serverul de conturi Rediacc nu au nevoie de unul. Pagina din portal de la **/account/delegation-certs** este vizibilă pentru toți clienții și doar limitele de valabilitate diferă în funcție de plan.

## Ce conține un certificat

Certificatul indică abonamentul și include limitele planului: sistemele, dimensiunea depozitelor și emiterile lunare. Stabilește și un plafon pentru numărul total de emiteri, cheia publică a serverului on-premise, punctul de pornire al lanțului și intervalul de valabilitate. Rediacc îl semnează, deci nu poate fi modificat.

## Valabilitate

| Plan | Valabilitate implicită | Plafon |
|---|---|---|
| Free | 15 zile | 30 de zile |
| Professional | 60 de zile | 120 de zile |
| Business | 90 de zile | 180 de zile |
| Enterprise | 120 de zile | 365 de zile |

Valoarea implicită se aplică atunci când nu este cerută o durată, iar plafonul este durata maximă care poate fi cerută. Asistența poate seta pe un abonament o valoare personalizată, între 1 și 365 de zile, care înlocuiește atât valoarea implicită, cât și plafonul. Fiecare certificat este limitat și la data de sfârșit a abonamentului plus o perioadă de grație de 3 zile, astfel încât abonamentele lunare primesc certificate aliniate cu ciclul de facturare.

Fereastra de creare arată în avans durata efectivă și explică de ce a fost scurtată: plafonul planului, o valoare personalizată pe abonament sau sfârșitul abonamentului.

Instalările cu reînnoire automată reînnoiesc certificatul când mai rămâne aproximativ o treime din valabilitate, dar niciodată mai devreme de numărul configurat de zile înainte de expirare (implicit 14).

## Un singur certificat activ

Un abonament are cel mult un certificat activ. Fiecare instalare aplică limitele pe baza propriului registru local, deci mai multe certificate ar multiplica limita fără nicio posibilitate de reconciliere. Mediile precum producția, testarea (staging) și recuperarea după dezastru au nevoie de câte un abonament fiecare.

Crearea unui al doilea certificat deschide o fereastră cu două opțiuni:

- **Reînnoire (recomandat).** Prelungește lanțul existent. Licențele deja emise funcționează în continuare.
- **Revocare și creare certificat nou.** Începe un lanț nou. Licențele emise cu vechiul certificat nu mai trec verificarea după ce expiră valabilitatea lui. Folosiți această opțiune numai după mutarea pe o instalare nouă cu altă cheie sau după compromiterea unei chei.

Crearea este limitată la 10 încercări pentru fiecare abonament în orice interval de 24 de ore, inclusiv încercările eșuate. Portalul arată când puteți reîncerca.

## Cine ce poate face

| Acțiune | Proprietar | Administrator | Membru |
|---|---|---|---|
| Listare, vizualizare, descărcare | Da | Da | Da |
| Creare, revocare, emiterea unui token de reînnoire automată, procesarea unei reînnoiri pentru un mediu izolat de rețea | Da | Da | Nu |

## Activarea reînnoirii automate

`rdc server install` o activează atunci când contul conectat emite certificatul. Comanda creează un token și scrie valorile `UPSTREAM_URL` și `UPSTREAM_API_KEY` în setările serverului. Portalul nu are niciun buton pentru acest token.

Tokenul nu expiră niciodată și nu dă acces la cont: poate reînnoi certificatul și, dacă releul pentru mesaje push este activat, poate trimite acele mesaje. Setările de mediu sunt descrise în [Instalare on-premise](/ro/docs/on-premise).

## Pagini conexe

- [Lanțul de licențe și delegarea](/ro/docs/license-chain)
- [Reînnoire și audit în medii izolate de rețea](/ro/docs/license-chain-air-gapped)
- [Instalare on-premise](/ro/docs/on-premise)
