---
title: Proxy și executant
description: Cum rulează comenzile din browser și din clientul subțire printr-un serviciu de comenzi care își dovedește identitatea înainte să i se trimită ceva
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: ro
sourceHash: "fdd407b762b26c62"
---

# Proxy și executant

Implicit, `rdc` rulează pe sistemul operatorului, cu configurația și cheile SSH ale acestuia, și se conectează direct la servere. Modelul proxy împarte acest lucru în două: un client subțire și un **serviciu de comenzi** (executantul), care execută comenzile. Butonul Executare din [consola web](/ro/docs/web-console) și opțiunea `--proxy` a CLI-ului sunt amândouă clienți subțiri și folosesc același protocol.

## Intenția comenzii

Un client subțire trimite identificatorul comenzii (calea ei din contractul CLI, de exemplu `repo up`) și parametrii ei. Serviciul de comenzi găsește comanda în același contract și o rulează prin propria conexiune SSH. Rezultatul este transmis în flux înapoi la client.

Serviciul de comenzi este CLI-ul pornit ca server cu `rdc serve`, într-una din două variante de amplasare:

- **`--mode daemon`** rulează pe o gazdă controlată de organizație și se înregistrează ca orice CLI (consultați [Înregistrare și sincronizare](/ro/docs/config-storage-sync)). Traficul SSH nu iese niciodată din rețeaua organizației și niciun sistem Rediacc nu vede vreun secret. Are nevoie de `REDIACC_TOKEN` setat la un token de cont cu permisiunile `proxy:exec` și `audit:write`, creat de un proprietar sau de un administrator, și ascultă pe `127.0.0.1`, dacă `--host` nu indică altceva. O adresă care nu este de loopback este refuzată dacă nu se dau `--tls-cert` și `--tls-key`; când sunt date, daemonul servește HTTPS, astfel că tokenurile bearer nu traversează niciodată o rețea în clar.
- **`--mode container`** rulează într-un container găzduit de Rediacc în fiecare regiune, separat pentru fiecare organizație. Nu stochează nicio cheie de configurație. Deschide în memoria sa de lucru părți ale configurației cât timp lucrează: [ce deschide și pentru cât timp](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Sesiuni găzduite

Serviciul de comenzi găzduit nu primește niciodată cheia organizației.

1. **Identitate dovedită.** Serviciul își semnează oferta de sesiune, iar browserul sau CLI-ul verifică semnătura cu chei incluse în client. O ofertă rescrisă nu trece verificarea și nu i se trimite nimic.
2. **Sesiune legată.** Materialul trimis pentru o sesiune, o organizație și o țintă nu se deschide în alta.
3. **Chei pentru părți ale configurației.** Pentru fiecare comandă, clientul trimite comanda, aprobarea ei și cheile părților de configurație pe care serviciul le deschide pentru ea. Serviciul păstrează aceste părți până când comanda s-a încheiat. Chatul AI, execuțiile programate și MCP la distanță au [propriile reguli](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Rezultat sigilat.** Rezultatul se întoarce criptat, deci serverul de conturi și edge-ul transportă numai text cifrat.
5. **Limite.** O sesiune se încheie după 30 de minute de inactivitate, după cel mult 8 ore și când configurația se blochează în browser.

O sesiune aparține unei singure autorizații și unei singure echipe. Un utilizator din două echipe primește două sesiuni cu două configurații, iar configurația unei echipe nu este servită niciodată celeilalte. O autorizație durează 30 de minute de la ultima utilizare. Când executantul nu mai cunoaște o sesiune (`EXECUTOR_SESSION_UNKNOWN`, de exemplu după o repornire), CLI-ul deschide una nouă și repetă comanda o dată.

Comenzile periculoase poartă o aprobare semnată cu cheia de aprobare a membrului pentru exact acea comandă, iar serviciul folosește fiecare aprobare o singură dată. Execuțiile nesupravegheate, cum ar fi rutinele programate și autorizațiile de agent, primesc sistemele și depozitele aprobate pentru ele, împreună cu cheia SSH, setările și partea de stare a configurației.

## Modificări ale configurației

O comandă care adaugă un depozit în configurație, cum ar fi `repo create` sau `repo fork`, salvează modificarea în spațiul de configurații înainte de a atinge un sistem. `repo delete` lucrează mai întâi pe sistem și modifică apoi configurația. Dacă acea modificare nu poate fi salvată, intrarea rămâne, iar o a doua comandă `rdc repo delete` fără `--proxy` rezolvă situația. Serviciul găzduit nu deține nicio cheie cu care ar putea salva o configurație. El returnează modificarea, iar browserul sau `rdc` o verifică și o salvează, în limitele a ceea ce poate modifica echipa membrului. O modificare simultană de pe alt dispozitiv este îmbinată și reîncercată. O modificare prin MCP la distanță așteaptă, sigilată, până când o persoană o aprobă în browser. Când un depozit nou nu poate fi salvat, comanda se oprește înaintea oricărei operații pe sistem și raportează `CONFIG_WRITE_UNAVAILABLE` sau `CONFIG_WRITE_FAILED`, astfel că nu există niciun volum sau fork fără o intrare în configurație. Un timp de așteptare depășit sau un flux pierdut nu elimină niciodată intrarea unui depozit al cărui job poate încă rula. O comandă care face modificări eșuează și cu `AUDIT_UNAVAILABLE` când evenimentul ei de audit nu poate fi livrat.

## Ce poate rula printr-un proxy

Fiecare comandă din contract are un indicator `proxyCapable`, iar serviciul de comenzi îl impune indiferent de ce trimite clientul.

| Tipul comenzii | Poate rula prin proxy |
|---|:---:|
| Planul sistemelor, neinteractive (implementare, backup, stare, jurnale) | Da |
| Planul configurației, marcat pentru utilizare la distanță în contract (cum ar fi `config show`, `config set`, `machine add`) | Da |
| Planul configurației, nemarcat (cum ar fi `config edit`; consola web le trimite către editorul său de configurație) | Nu |
| Interactive (terminale, sesiuni VS Code) | Nu, nu există TTY |
| Transferuri din partea clientului, cum ar fi `rdc repo sync` | Nu, executantul nu are acces la fișierele clientului |

Consola web citește același indicator pentru a decide dacă o comandă primește un buton Executare.

## Aprobarea cu cheie de acces prin `--proxy`

Când o comandă cere o cheie de acces, de exemplu la modificarea unei aplicații originale, `rdc --proxy` afișează linkul paginii de aprobare, un cod QR și un cod de verificare, apoi așteaptă. Pagina arată același cod de verificare; cele două se compară înainte de confirmare. Aprobarea este valabilă exact pentru această comandă, care rulează apoi o singură dată. O comandă care pune o întrebare se încheie fără să modifice nimic. Un răspuns afirmativ pornește o rulare nouă, cu propria aprobare. Unele comenzi nu pot fi aprobate astfel și sunt refuzate, între ele cele care nu numesc un server, cum ar fi comenzile pentru un cluster sau un datastore, precum și `rdc repo migrate`. Unui agent AI sau unui script fără terminal nu i se cere aprobarea.

## Sisteme cunoscute și acces

Serviciul de comenzi refuză un sistem fără o identitate de gazdă înregistrată (`SSH_HOST_KEY_UNPINNED`). Înregistrați-o o singură dată cu `rdc machine scan-keys <machine>` sau confirmați amprenta în consola web. Permisele pentru sisteme, restricțiile de adresă sursă și erorile lor sunt descrise în [Accesul executantului și permisele pentru sisteme](/ro/docs/proxy-and-executor-access).

## Joburi

Fiecare comandă din planul sistemelor rulează ca job pe sistem, deci o conexiune întreruptă nu oprește niciodată execuția. Joburile scurte returnează rezultatul în aceeași cerere, iar cele mai lungi returnează un identificator de job care poate fi interogat sau așteptat. Consultați [Joburi, tichete și interogare](/ro/docs/proxy-and-executor-jobs).

## Pagini conexe

- [Consola web](/ro/docs/web-console)
- [Stocarea configurațiilor](/ro/docs/config-storage)
- [Modelul de securitate](/ro/docs/security-model)
