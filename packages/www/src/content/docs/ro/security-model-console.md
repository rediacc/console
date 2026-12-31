---
title: "Modelul de securitate: consolă, sisteme și browser"
description: "Cum protejează secretele serviciul de comenzi, permisele pentru sisteme și browserul și ce nu poate opri nicio arhitectură."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: ro
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Modelul de securitate: consolă, sisteme și browser

Această pagină arată ce protejează o comandă rulată din consola web, cum ajung oamenii la sisteme și ce protejează browserul. Modelul mai larg este în [Modelul de securitate](/ro/docs/security-model).

## Serviciul de comenzi

Serviciul de comenzi execută comenzile pentru [consola web](/ro/docs/web-console) ([Proxy și executant](/ro/docs/proxy-and-executor)).

- Înainte de a sigila ceva pentru el, browserul verifică cheia semnată a serviciului, fixată în aplicația web și în CLI.
- Ce sigilează browserul este legat de sesiune, de organizație și de țintă.
- Sesiunile se încheie după 30 de minute de inactivitate și durează cel mult 8 ore.
- Fiecare comandă și rezultatul ei circulă sigilate între browser și serviciul de comenzi, așa că serverul de conturi dintre ele transportă numai text cifrat.
- [Secțiunea următoare](#what-the-hosted-command-service-opens-and-for-how-long) spune ce deschide serviciul de comenzi găzduit.
- Un sistem fără o identitate de gazdă înregistrată este refuzat până când un administrator o înregistrează o dată: scanare, apoi confirmare.

## Ce deschide serviciul de comenzi găzduit și pentru cât timp

O configurație este stocată criptat, în părți separate. Browserul sau `rdc` îi dă serviciului de comenzi găzduit cheile părților pe care le deschide o anumită activitate, sigilate pentru acel serviciu. Serviciul deschide aceste părți în memoria sa de lucru. Cât timp sunt deschise, ele pot fi citite în interiorul serviciului. Serviciul de comenzi găzduit nu primește niciodată cheia organizației.

| Activitate | Ce deschide serviciul | Până când |
|---|---|---|
| Comandă pe un sistem sau pe un depozit | Acel sistem sau depozit și cele de care depinde, cu datele de autentificare și secretele depozitelor dintre ele. Întotdeauna și părțile de bază: intrarea contului, valorile implicite, cheia SSH a configurației, setările de infrastructură și partea de stare (ID-urile de rețea; poate conține date de certificat) și lista copiilor pe care rdc le-a lăsat pe sisteme | Comanda s-a încheiat, la fel și orice lucrare al cărei progres îl urmărește |
| Comandă care nu numește niciun sistem sau depozit, cum ar fi `repo list` pentru toate sistemele | Toate sistemele, toate depozitele cu secretele lor, datastore-urile, clusterele, planurile de backup, tokenurile furnizorilor de cloud și părțile de bază. Nu tokenul DNS Cloudflare și nu cheile furnizorilor de AI | La fel |
| Comandă pe configurația însăși, cum ar fi `config show` sau `config set` | Întreaga configurație, inclusiv cheile tuturor furnizorilor de AI. Câteva dintre aceste comenzi deschid mai puțin. `backup store key set` și `backup store key remove` deschid numai cheia spațiului de backup pe care îl numesc | La fel |
| Chat AI | Întreaga configurație pe care rulează chatul: cheile SSH, datele de autentificare și secretele tuturor depozitelor, tokenurile furnizorilor de cloud și tokenul DNS Cloudflare. Evidența depozitelor șterse rămâne în browser. La fel și cheile care pot șterge în spațiile de backup proprii ale clientului. Dintre cheile furnizorilor de AI, numai cea în uz și niciuna în cazul unui model furnizat de Rediacc | Răspunsul s-a încheiat și s-au încheiat toate lucrările și sarcinile în fundal pornite de el |
| Testul, lista de modele și introducerea vocală ale unui furnizor de AI | Numai acest furnizor: cheia, adresa și setările lui | Răspunsul s-a încheiat |
| Execuție programată, fereastră nesupravegheată sau cheie de sistem | Sistemele și depozitele aprobate și părțile de bază. Niciun token de furnizor de cloud și nicio cheie de furnizor de AI | Execuția s-a încheiat. O sarcină în curs poate continua după o fereastră dacă persoana care a deschis fereastra alege acest lucru, dar niciodată după ce aprobarea a expirat |
| AI conectat prin MCP la distanță | Sistemele și depozitele din autorizație, cu secretele lor (toate, dacă autorizația nu stabilește nicio limită), și părțile de bază. Niciun token de furnizor de cloud și nicio cheie de furnizor de AI | Autorizația s-a încheiat, o versiune mai nouă a înlocuit-o sau serviciul a intrat în repaus. Părțile rămân deschise între apeluri |
| Serviciu de comenzi găzduit de dumneavoastră sau `rdc` fără `--proxy` | Serviciul de comenzi găzduit de Rediacc nu este folosit și nu deschide nimic. Rediacc nu primește nicio cheie și niciun secret lizibil din configurație | Nu se aplică |

- Unele comenzi deschid mai mult decât sistemul, datastore-ul sau clusterul pe care îl numesc, deoarece îl compară cu restul configurației:
  - Toate depozitele cu secretele lor: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Depozitele șterse care sunt încă păstrate: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, și `repo undelete`, care readuce unul dintre ele
  - Toate sistemele: `cluster create`, `cluster scale`, `cluster destroy`
  - Toate datastore-urile: `datastore delete`, `config reconcile`, `cluster destroy`
  - Tokenul DNS Cloudflare: `cluster create`, `cluster destroy`, `machine infra push`
- Serviciul primește și chei care deschid politica configurației și a organizației, precum și o cheie care verifică ce pas a fost aprobat. Niciuna dintre ele nu deschide altă parte a configurației.
- Serviciul nu deține nicio cheie cu care ar putea salva o configurație. El returnează fiecare modificare, iar browserul sau `rdc` o verifică și o salvează. O modificare prin MCP la distanță așteaptă, sigilată, până când o persoană o aprobă în browser.
- Un depozit creat prin serviciul de comenzi găzduit își primește cheia acolo; serviciul o returnează sigilată și nu stochează nicio copie.
- Un chat AI care așteaptă o aprobare nu păstrează nimic, cu excepția cazului în care o lucrare pornită de el încă rulează. O sarcină în fundal care așteaptă păstrează configurația până când se încheie.
- Chatul unei echipe nu deschide configurația comună a organizației, cu excepția singurului furnizor de AI din ea pe care îl folosește chatul.
- După momentul din tabel, nimic nu mai folosește părțile deschise. Memoria nu este suprascrisă în acel moment.
- Unele comenzi scriu o singură cheie SSH într-un fișier temporar cât timp se conectează și îl șterg după aceea.
- Niciun container nu deservește două organizații.
- Aprobarea unei execuții programate stă sigilată pe serverul de conturi până când expiră.
- Cu `--proxy`, `rdc` lucrează prin serviciul de comenzi către care este îndreptat, găzduit de Rediacc sau de dumneavoastră.

Această secțiune se referă la configurație. [Politica de confidențialitate](/ro/privacy-policy) arată ce chaturi, rezultate de comenzi și rapoarte de activitate prelucrează Rediacc.

## Accesul la sisteme

Oamenii ajung la sisteme cu permise pentru sisteme de scurtă durată: certificate SSH valabile aproximativ 8 ore, emise de o autoritate pe care o dețin administratorii. Un membru eliminat pierde accesul la sisteme când expiră permisul sau imediat, prin oprirea de urgență.

## În browser

- Cheia organizației rămâne în interiorul unui singur worker de fundal și nu poate fi exportată.
- Paginile afișează secretele mascate și dezvăluie câte o singură valoare, timp de 2 minute.
- O politică strictă de securitate a conținutului permite numai scripturi din originea aplicației web.

## Ce nu poate opri nicio arhitectură

- Instrumentele pentru dezvoltatori, în browserul deblocat al unei persoane.
- Un script care rulează în pagină cât timp aceasta este deblocată.
- O aplicație web rău intenționată, servită de un server care nu este de încredere.
- Extensiile de browser cu acces la pagină.

## Pagini conexe

- [Modelul de securitate](/ro/docs/security-model)
- [Consola web](/ro/docs/web-console)
- [Proxy și executant](/ro/docs/proxy-and-executor)
