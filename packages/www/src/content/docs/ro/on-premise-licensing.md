---
title: "Licențiere on-premise"
description: "Cum este licențiat un server on-premise cu un certificat de delegare și cum aplicați, reînnoiți și depanați certificatul."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: ro
sourceHash: "1b2e28f4417b433d"
---

# Licențiere on-premise

Un server on-premise emite licențe local, pe baza unui certificat de delegare semnat în amonte. Certificatul autorizează cheia de semnare a serverului și o menține în limitele planului din abonament. Mecanismul criptografic este descris în [Lanțul de licențe și delegarea](/ro/docs/license-chain). Această pagină descrie operațiunile.

## Un abonament, o instalare

Un abonament are cel mult un certificat de delegare activ. Fiecare instalare își aplică limitele pe baza propriului registru local, așa că un al doilea certificat ar multiplica cota fără nicio cale de a o reconcilia. Mediile separate, cum sunt cel de testare (staging), cel de recuperare după dezastru sau altă regiune, au nevoie fiecare de câte un abonament. Crearea unui al doilea certificat activ este refuzată: mesajul numește certificatul existent și vă lasă să alegeți între reînnoire (care păstrează lanțul) și revocare urmată de creare (care îl resetează).

## Cum ajunge certificatul

Instalarea generează cheile de semnare pe sistem, iar contul conectat emite un certificat exact pentru acea cheie. Instalarea are nevoie de o autentificare cu dreptul de a emite certificate de delegare. Dacă autentificarea este mai veche sau membrul nu are acest drept, mesajul cere să se ruleze din nou `rdc auth login` ca proprietar sau administrator cu 2FA. Certificatele pot fi create și în portal, la **Certificate**. Pentru sistemele fără cale către serverul de conturi, consultați [Instalare on-premise offline și CLI](/ro/docs/on-premise-offline).

## Înlocuirea sau reînnoirea unui certificat

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Comanda predă certificatul serverului în funcțiune, care îl verifică și răspunde. Un server cu acces HTTPS către serverul de conturi îl reînnoiește automat când se apropie expirarea, folosind un token creat la instalare, valabil numai pentru reînnoire. O reînnoire eșuată păstrează certificatul curent până la expirare și reîncearcă mai târziu.

## Când un certificat este refuzat
Serverul refuză un certificat la pornire când acesta are un format incorect, a fost emis pentru altă cheie sau nu a fost semnat de Rediacc. În acest caz serverul îl dă deoparte, continuă să ruleze și nu semnează nicio licență: o cerere de licență primește răspunsul 503 `DELEGATION_CERT_REFUSED`, iar `rdc server status` arată `cert REFUSED (reason)`. Starea arată și nivelul gratuit, dar în această situație serverul poate doar să transmită către Rediacc cererile de licențe gratuite, ceea ce necesită o conexiune la internet. Rulați `rdc server cert apply` cu un certificat valid pentru remediere.

Un certificat expirat rămâne încărcat, dar serverul nu semnează licențe cu el. O cerere de licență primește răspunsul 503 `DELEGATION_CERT_EXPIRED`. Sistemele resping și licențele emise anterior sub același certificat. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` și backupurile programate se opresc până când se aplică un certificat valid și licențele sunt reînnoite. `repo up`, `repo exec`, `repo down` și pornirea automată după o repornire funcționează în continuare, iar serviciile pornite continuă să ruleze.

| Motiv | Cauză |
|---|---|
| `malformed` | Fișierul nu este un certificat valid |
| `bad-signature` | Nu este semnat cu cheia din amonte configurată |
| `wrong-key` | Emis pentru altă cheie decât cea a acestui server |
| `expired` | Valabilitatea a trecut deja |
| `not-newer` | Nu este mai nou decât certificatul în vigoare |
| `other-subscription` | Aparține altui abonament |
| `chain-ahead`, `chain-fork` | Nu se potrivește cu registrul local de emiteri al serverului |
| `no-upstream-key` | Serverul nu are o cheie din amonte cu care să verifice |

## Proprietăți de securitate

Modelul de delegare protejează împotriva licențelor falsificate (serverul semnează numai în limitele planului), a partajării certificatului între implementări (un certificat reînnoit se potrivește numai cu lanțul serverului care l-a cerut), a ocolirii cotei prin mai multe instalări (un certificat pe abonament) și a revenirii lanțului la o stare anterioară. Tokenul de reînnoire permite numai reînnoirea.

Nu protejează împotriva scurgerii cheii private de pe serverul on-premise, care poate semna licențe până la expirarea certificatului. Revocați certificatul, emiteți unul nou pentru o cheie nouă și tratați ca suspecte licențele semnate cu cheia veche. Cheia principală din amonte este rădăcina de încredere.

## Pagini conexe

- [Instalare on-premise](/ro/docs/on-premise)
- [Instalare on-premise offline și CLI](/ro/docs/on-premise-offline)
- [Lanțul de licențe și delegarea](/ro/docs/license-chain)
- [Abonament și licențiere](/ro/docs/subscription-licensing)
