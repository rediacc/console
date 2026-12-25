---
title: Securitatea contului și API
description: Metode de conectare, tokenuri API, sesiuni, modelul de permisiuni și autentificarea în CLI.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: ro
sourceHash: "a28aac8898e51ee2"
---

# Securitatea contului și API

Rediacc autentifică persoanele în portal, scripturile și agenții prin tokenuri API, iar CLI-ul printr-un flux cu cod de dispozitiv. Trei niveluri de permisiuni decid ce poate face fiecare.

## Metode de conectare

![Auth Flow](/img/account-auth-flow.svg)

- **Parolă.** Adresă de e-mail și parolă.
- **Link de conectare (magic link).** Un link trimis pe e-mail, care nu cere parolă, valabil 15 minute.
- **Autentificare cu doi factori.** O aplicație de autentificare (TOTP) cu coduri de rezervă. Cu 2FA activată, conectarea cere parola sau linkul de conectare și un cod din 6 cifre.
- **Conturi asociate.** Un cont Google, GitHub, Microsoft sau GitLab asociat în **Setări** permite conectarea fără parolă. O sesiune începută astfel trebuie să dovedească un factor local, de exemplu un cod din aplicația de autentificare, înainte de a schimba datele de autentificare. Consultați [Autentificare unică și conturi asociate](/ro/docs/single-sign-on).

Gestionați profilul, parola și 2FA în [Activitate, sesiuni și setări](/ro/docs/account-security-activity).

După ce configurarea autentificării cu doi factori afișează codurile de rezervă, butonul **Am salvat codurile** consemnează că le-ați păstrat. Butonul **Confirmare coduri de rezervă** din setările contului face același lucru mai târziu. Regenerarea codurilor anulează confirmarea, iar rândul „Codurile de rezervă sunt salvate” din lista de verificare a securității ține cont de ea. Proprietarii și administratorii organizației văd starea autentificării cu doi factori a membrilor în [Securitatea organizației](/ro/docs/organization-security).

## Tokenuri API

Tokenurile API autentifică operațiunile între sisteme, de exemplu activarea licențelor și verificările de stare.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Deschideți **Tokenuri** în portal și selectați **+ Creare token**.
2. Alegeți permisiunile și, opțional, o echipă.
3. Copiați tokenul. Valoarea este afișată o singură dată.

Un token este legat de adresa IP a primei sale cereri, poate fi restricționat la o singură echipă și este revocat când cel care l-a creat părăsește organizația.

### Când se schimbă adresa IP

Un token este refuzat de la orice altă adresă decât a sa, de exemplu după ce furnizorul de internet atribuie una nouă.

- **Terminal interactiv cu 2FA activată.** CLI-ul cere codul din 6 cifre, mută tokenul pe noua adresă și repetă comanda. Codurile de rezervă nu sunt acceptate pentru mutare.
- **Scripturi și CI.** Comanda eșuează și indică două soluții: rulați o dată orice comandă `rdc` într-un terminal interactiv, de exemplu `rdc auth status`, și introduceți codul, sau rulați `rdc auth login`.
- **2FA dezactivată.** Tokenul nu poate fi mutat. `rdc auth login` emite unul nou.
- **Coduri greșite.** 5 coduri greșite în 15 minute blochează mutarea, mai întâi pentru 5 minute, apoi de fiecare dată pentru o durată dublă, până la 1 oră. După 4 blocări, tokenul nu mai poate fi mutat până la următorul `rdc auth login`.

Fiecare mutare apare în jurnalul de activitate al portalului, cu adresa veche și cea nouă.

## Conectarea în CLI

```bash
rdc auth login
```

Comanda afișează un cod și o adresă, de exemplu `/account/authorize`. Aprobarea codului într-un browser finalizează conectarea, care funcționează și pe sisteme fără interfață grafică. Pentru automatizare, transmiteți un token cu `rdc auth login --token -` sau setați `REDIACC_TOKEN`.

[Stocarea configurațiilor](/ro/docs/config-storage) folosește o aprobare separată, legată de contul conectat, care expiră după 10 minute. [Modelul de securitate](/ro/docs/security-model) explică cine ce poate vedea.

## Sesiuni

| Sesiune | Durată | Reînnoire |
|---|---|---|
| Acces | 15 minute | Automat, prin sesiunea de reîmprospătare |
| Reîmprospătare | 7 zile | Înlocuită la fiecare utilizare |
| Cu drepturi ridicate | 10 minute | Necesită o nouă autentificare |

Sesiunile cu drepturi ridicate protejează acțiunile sensibile: schimbarea parolei și a adresei de e-mail, configurarea 2FA, transferurile de proprietate și acțiunile distructive de administrare.

## Niveluri de permisiuni

![Permission Flow](/img/account-permission-flow.svg)

1. **Rol de sistem.** Acces la administrarea sistemului.
2. **Rol în organizație.** Proprietar, administrator sau membru.
3. **Rol în echipă.** Administrator de echipă sau membru. Proprietarii și administratorii organizației nu trec prin verificările de echipă.

O cerere către o resursă a echipei trebuie să treacă de toate nivelurile care se aplică.

## Agenți AI

`rdc` stabilește la fiecare apelare dacă vine de la un om sau de la un agent, pe baza semnalelor din mediu și a arborelui de procese. Agenții primesc un set redus de permisiuni, iar fiecare decizie este scrisă în jurnalul de audit local al CLI-ului, un fișier de pe sistemul pe care rulează `rdc`. Verificați jurnalul cu `rdc config audit verify`. Matricea completă se află în [Siguranța agenților AI și măsuri de protecție](/ro/docs/ai-agents-safety).

## Pagini conexe

- [Gestionarea contului](/ro/docs/account-management)
- [Activitate, sesiuni și setări](/ro/docs/account-security-activity)
- [Autentificare unică și conturi asociate](/ro/docs/single-sign-on)
- [Modelul de securitate](/ro/docs/security-model)
- [Canale de lansare](/ro/docs/release-channels)
