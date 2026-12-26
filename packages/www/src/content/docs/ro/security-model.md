---
title: Modelul de securitate
description: Cine ce poate vedea în stocarea configurațiilor, cum sunt delimitate cheile, cum se aprobă comenzile periculoase și ce se poate recupera.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: ro
sourceHash: "202e6d7d5c694fd0"
---

# Modelul de securitate

Această pagină arată ce protejează stocarea configurațiilor, ce deschide fiecare cheie, cum se aprobă comenzile periculoase și ce se poate recupera. Pentru configurare consultați [Stocarea configurațiilor](/ro/docs/config-storage); pentru sesiuni și tokenuri consultați [Securitatea contului și API](/ro/docs/account-security).

## Regula

O singură cheie a organizației criptează configurațiile tuturor echipelor sau câte o cheie pentru fiecare echipă când [izolarea echipelor](/ro/docs/config-storage#team-isolation) este activată. Serverul stochează numai text cifrat. Nu deține niciodată vreuna dintre aceste chei, secretul de deblocare al unui membru sau cheia privată a unui membru, așa că nu poate decripta o configurație. Serviciul de comenzi găzduit deschide în memoria sa de lucru părți ale unei configurații cât timp lucrează. Pentru chatul AI, aceasta este întreaga configurație, dar dintre cheile furnizorilor de AI numai cea în uz. [Ce deschide și pentru cât timp](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Cine ce poate vedea

![Ierarhia cheilor](/img/security-key-hierarchy.svg)

![Cine poate vedea conținutul configurației](/img/security-who-can-see.svg)

| Ce deține atacatorul | Vede conținutul configurației | De ce |
|---|---|---|
| Numai o copie a bazei de date | Nu | Datele de configurare nu sunt stocate în baza de date |
| Baza de date și stocarea de obiecte | Nu | Straturile proprii ale serverului nu ajung fără cheia de deblocare a unui membru |
| Compromiterea completă a serverului | Nu din datele stocate | Pe server nu se află nici cheia organizației, nici secretul de deblocare, nici vreo cheie privată. Un server care servește o aplicație web modificată poate folosi cheia cât timp o configurație este deblocată ([Ce nu poate opri nicio arhitectură](/ro/docs/security-model-console#what-no-design-can-stop)) |
| Dispozitivul unui membru eliminat | Ce fusese deja descărcat | Următoarea schimbare a cheii nu îi mai dă nimic |
| Date de autentificare de agent scurse | Cel mult o configurație, în numele acelui utilizator | Consultați [Modelul de securitate: agenți și politică](/ro/docs/security-model-agents) |

Serverul vede totuși metadatele (ID-uri de configurații, echipe, versiuni, marcaje de timp, dimensiuni) și poate refuza sau întârzia cereri și poate șterge configurații. Fiecare obiect stocat este legat de spațiul, configurația, echipa și versiunea lui, așa că serverul nu poate înlocui sau edita vreunul fără să fie detectat, iar CLI-ul refuză o versiune mai veche decât una pe care a văzut-o.

## Domeniul cheilor

![Domeniul cheilor](/img/security-key-scope.svg)

- Un spațiu de configurații și o cheie de organizație pentru fiecare organizație, în mod implicit. Echipele sunt atunci un control al accesului pe server, nu chei separate. Cu [izolarea echipelor](/ro/docs/config-storage#team-isolation), fiecare echipă are propriul spațiu și propria cheie.
- Fiecare membru are o cheie personală care dă acces la cheia organizației, iar fiecare dintre modurile de deblocare ale membrului, o cheie de deblocare sau codul de recuperare, o deschide.
- Fiecare configurație are propria cheie de conținut, așa că o autorizație pentru o configurație nu deschide alta.
- Un secret de sistem înregistrează un singur sistem fără interfață grafică și acționează în numele membrului care l-a creat.

## Aprobări și chei de acces

Fiecare comandă periculoasă cere o confirmare cu o cheie de aprobare, iar organizația poate permite excepții limitate în timp. Rolurile și modurile sunt descrise în [Modelul de securitate: aprobări, schimbarea cheii și recuperare](/ro/docs/security-model-approvals). Fiecare membru păstrează codul de recuperare și o a doua cheie de deblocare.

## Politică

Politica organizației, restrânsă de o politică a echipei, este plafonul pentru ce poate face un agent. Este stocată criptat, așa că serverul nu o poate citi. O scriu numai proprietarii și administratorii (și administratorii de echipă pentru echipa lor), cu 2FA, o sesiune cu drepturi ridicate și o aprobare. Detalii în [Modelul de securitate: agenți și politică](/ro/docs/security-model-agents#policy).

## Agenți și MCP la distanță

Un URL MCP la distanță numește o autorizație și nu conține nicio cheie. Datele de autentificare circulă într-un antet, iar datele de autentificare puse în URL sunt refuzate. O autorizație expiră implicit după 7 zile. Datele de autentificare scurse acționează în numele acelui utilizator asupra acelei configurații până când autorizația expiră sau este revocată. Detalii în [Modelul de securitate: agenți și politică](/ro/docs/security-model-agents#agents-and-remote-mcp).

## Schimbarea cheii

Schimbarea cheii organizației criptează din nou toate configurațiile, iar membrii eliminați nu primesc nimic ([detalii](/ro/docs/security-model-approvals#key-change)).

## Ce se poate recupera

Un dispozitiv pierdut sau cheile de deblocare pierdute se recuperează cu a doua cheie de deblocare sau cu kitul de recuperare. Un membru care pierde totul este adăugat din nou de un proprietar sau de un administrator. Dacă ultimul deținător de cheie pierde totul, nu se mai poate recupera nimic. Consultați [recuperarea](/ro/docs/security-model-approvals#what-is-recoverable).

## Pagini conexe

- [Modelul de securitate: agenți și politică](/ro/docs/security-model-agents)
- [Modelul de securitate: aprobări, schimbarea cheii și recuperare](/ro/docs/security-model-approvals)
- [Modelul de securitate: consolă, sisteme și browser](/ro/docs/security-model-console)
- [Stocarea configurațiilor](/ro/docs/config-storage)
- [Securitatea contului și API](/ro/docs/account-security)
