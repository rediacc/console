---
title: "Limite de resurse pentru depozite"
description: "Limitați memoria, CPU, operațiunile de disc și numărul de procese ale unui depozit și dați-i un volum RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: ro
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Limite de resurse pentru depozite

Implicit, un depozit nu are nicio limită de memorie, CPU sau I/O, așa că un depozit foarte solicitat poate lua resurse de la gazdă și de la toate celelalte depozite de pe ea. O limită plafonează depozitul în ansamblu: containerele lui, funcțiile `up()` și `down()` din Rediaccfile și volumul RAM.

## Setarea limitelor

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Opțiune | Semnificație |
|---|---|
| `--memory-max` | Plafonul de memorie (`10G`). La plafon, unul dintre containerele depozitului este oprit prin OOM, iar nimic din afara depozitului nu este afectat |
| `--memory-high` | Pragul de încetinire, sub plafon, peste care memoria este recuperată mai agresiv |
| `--cpu-max` | Plafonul de CPU în nuclee (`4`, `2.5`) sau ca procent (`250%`) |
| `--io-max` | Plafonul de disc: orice combinație din `rbps=`, `wbps=` (octeți pe secundă), `riops=`, `wiops=` (operațiuni pe secundă) |
| `--pids-max` | Plafonul de procese |
| `--ram-volume` | Dimensiunea volumului RAM (vedeți mai jos) |
| `--clear-limits` | Elimină toate limitele și volumul RAM |
| `--force` | Permite un plafon de memorie sub consumul actual al depozitului |

- Valoarea `max` elimină o singură limită, de exemplu `--memory-max max` sau `--io-max wbps=max`.
- O modificare se aplică depozitului pornit fără repornire.
- Când se atinge plafonul, este oprit numai containerul care conține cel mai mare proces. Celelalte containere și toate celelalte depozite continuă să ruleze.
- `rdc machine status` arată consumul de memorie față de plafon, opririle OOM și volumul RAM și numește fiecare depozit fără plafon de memorie.

## Cine poate modifica limitele

Containerele, Rediaccfile-ul și sesiunile de terminal ale depozitului nu pot nici citi, nici modifica limitele lui. Un agent AI care modifică limitele unui depozit grand are nevoie de `REDIACC_ALLOW_GRAND_REPO`, ca pentru o autorizare de cale. Pentru un fork nu este nevoie de nimic.

Un fork moștenește limitele și volumul RAM ale depozitului părinte, deci forkul unui depozit plafonat nu rulează niciodată fără plafon.

## Volum RAM

`--ram-volume 8G` îi dă depozitului un disc RAM în `.ram`, în interiorul montării. Containerele pot monta o cale din el ca pe orice altă cale a depozitului, de exemplu `./.ram/data:/var/lib/data`.

Paginile lui se numără în plafonul de memorie, deci plafonul trebuie să rămână cu cel puțin 1 GB peste dimensiunea volumului. `--memory-max 10G --ram-volume 8G` este acceptat, iar `--memory-max 8G --ram-volume 8G` este refuzat.

| Eveniment | Ce se pierde |
|---|---|
| `repo down --unmount`, repornire planificată | Tot ce nu a salvat `down()` |
| Cădere, pană de curent, repornire neplanificată | Tot ce s-a schimbat de la ultimul `down()` |
| Backup sau fork | Volumul nu face parte din imagine. Funcția `up()` a unui fork restaurează din ultima salvare a depozitului părinte |

Cât timp volumul este montat, `up()` și `down()` primesc `REDIACC_RAM_DIR`. Modelul recomandat: în `up()`, restaurați datele salvate în `$REDIACC_RAM_DIR` numai când lipsește `$REDIACC_RAM_DIR/.restored`, apoi creați acest marcaj. În `down()`, opriți serviciile, apoi copiați datele într-un director de salvare din depozit.

## Traficul de ieșire al unui fork

`--egress <policy>` stabilește la ce poate ajunge un fork în rețea: `none`, `registry`, `open` sau o listă de gazde separate prin virgulă. Imaginile unui fork sunt descărcate de propriul daemon Docker, din registre de containere cunoscute, sub orice politică în afară de `none`. `--egress-shells bound|exempt` alege dacă shell-urile din terminal și VS Code respectă această politică.

Un fork căruia nimeni nu i-a dat o politică are `registry`: forkul însuși nu ajunge la nimic din exterior și doar daemonul său Docker descarcă imagini. Pentru a-i permite forkului să se conecteze în exterior, indicați adresele de care are nevoie: `rdc repo policy set orders:test --egress api.example.com`. Un program din fork care interoghează singur un registru are nevoie ca gazda acelui registru să fie și ea acolo. Un fork poate în continuare să rezolve nume prin serverele de nume ale mașinii sale și poate citi metricile mașinii cu un token. `--egress none` pune capăt și rezolvării numelor.

Un fork conține datele și parolele reale ale aplicației, deci contează cine are voie să îi deschidă rețeaua:

| Ce | O persoană la un terminal | Un agent AI, un script |
|---|---|---|
| Nume individuale și adrese individuale pentru containere | Da | Da, cel mult 16, dacă o persoană nu a setat `none` |
| Tot internetul (`open`) sau un interval precum `10.0.0.0/8` | Da | Nu |
| Internetul pentru terminalul propriu (`--egress-shells exempt`) | Da | Da |
| Permiterea rulării serviciilor de e-mail, a programărilor și a workerilor (`--workers run`) | Da | Nu |
| Închiderea rețelei, reținerea workerilor | Da | Da |

Un agent poate indica și adresa unui serviciu de e-mail real. `rdc repo policy get orders:test` și `rdc machine status <machine>` arată cine a indicat ce adresă și când.

Un nume individual trebuie să fie numele unei singure gazde: `com`, `github.io` sau `127.1` îi sunt refuzate unui agent. Un nume dat de un agent deschide cel mult 32 de adrese publice și este rezolvat din nou la fiecare câteva minute. Politica funcționează după adresă. Un nume aflat în spatele unui front end comun, de exemplu un CDN, deschide și celelalte site-uri de acolo.

Un fork nu ajunge nici la restul propriului sistem: nici la alt depozit, nici la router, nici la un server de e-mail al gazdei. O aplicație care își apelează propriul nume public, de exemplu o pagină de conectare la `auth-test.example.com`, are nevoie de acel nume în politică. Dacă numele duce la acest sistem și l-a dat un agent, se deschid numai porturile 80 și 443. Un sistem aflat în spatele unui router propriu (NAT) nu își cunoaște adresa publică, așa că acolo se deschid toate porturile acelei adrese. Forkul poate folosi atunci orice oferă publicului pe web orice aplicație de pe acest sistem, inclusiv aplicația reală.

Politica acoperă containerele. Terminalul forkului are o setare proprie: `--egress-shells bound`, care este valoarea implicită, îl ține sub aceeași politică. Lăsați-l așa când un agent AI lucrează în fork.

Un container dintr-un fork folosește `--network host` sau `none`. Celelalte rețele Docker sunt refuzate cât timp rețeaua forkului este limitată.

## Workerii unui fork

Un fork reține serviciile care trimit e-mail, rulează programări sau procesează o coadă. `renet compose up` le lasă pe dinafară, iar Docker refuză orice altă pornire a unuia dintre ele. Dacă un `up()` are nevoie de unul dintre ele, de exemplu cu `renet compose exec worker`, eșuează și numește serviciul. O comandă separată rulează totuși în imaginea unui worker, de exemplu o migrare: `renet compose run worker bin/migrate`. Un serviciu este recunoscut în două feluri:

- Are eticheta `rediacc.park`.
- Numele lui conține ca un cuvânt întreg unul dintre acestea: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Contează și un plural sau un număr după cuvânt, ca în `mail-worker-2` sau `webhooks`. La fel și `mail` urmat de alt cuvânt, ca în `mail-sender`. O parte dintr-un cuvânt nu contează: `micronaut` rulează în continuare.

Un serviciu care nu este recunoscut nu este reținut, chiar dacă trimite singur e-mail. Dați-i eticheta `rediacc.park` pentru a-l indica. Invers, un serviciu care doar are numele unui worker, de exemplu un broker de mesaje numit `queue`, are nevoie de eticheta `rediacc.park: none` ca să pornească.

`rdc repo policy set orders:test --workers run` le lasă să ruleze în acel singur fork, de la următoarea lui pornire, iar `--workers held` le reține din nou. Rețeaua lui rămâne cum spune politica lui, deci un serviciu de e-mail care rulează sub `registry` tot nu ajunge la niciun server de e-mail. Numai o persoană la un terminal poate ordona `run`. Comanda refuză un agent AI, un script și `--yes`.

Pe un cluster Kubernetes, următoarea pornire reia CronJob-urile și workerii pe care îi oprise Rediacc. Un CronJob suspendat de altcineva rămâne suspendat, iar comanda îl numește. Politica de rețea a unui fork nu acoperă un cluster: `--egress` nu are niciun efect asupra podurilor lui.

| Ce se întâmplă cu forkul | Politica lui de rețea și workerii lui |
|---|---|
| I se face din nou fork sau este trimis prin push pe alt sistem | Copia nouă pornește cu `registry` și `held` |
| Este mutat cu `rdc repo migrate` | Ambele merg cu el. Când mutarea nu este ordonată de o persoană, workerii rămân reținuți, iar o rețea deschisă nu merge cu el. Dacă o persoană a setat una dintre ele pe fiecare dintre cele două sisteme, contează setarea mai restrictivă |
| Este promovat | Aplicația este un original și își rulează workerii. Datele ei vechi devin un fork cu `registry` și `held` |

## Forkuri create cu o versiune mai veche

Un fork creat cu o versiune mai veche nu are încă o politică și este posibil ca cineva să lucreze cu el în fiecare zi. Când un sistem este actualizat, fiecare fork este verificat o dată:

| Forkul în acel moment | Ce se întâmplă |
|---|---|
| Rulează | Rămâne cum este: deschis, cu workerii lui |
| L-a oprit o cădere sau o repornire și are pornire automată | La fel |
| Este oprit | Primește `registry` și `held` la următoarea pornire, care spune că înainte era deschis |
| Este oprit, iar propria licență sau înregistrarea lui de pe sistem spune că este o aplicație | Nimic, cu excepția cazului în care imaginea lui arată că a fost copiat din aplicație. `rdc` îl numește și întreabă la următoarea pornire de la un terminal |

Un sistem care repornește nu verifică nimic. Un fork care pornește singur rulează ca înainte până când `rdc` lucrează din nou cu acel sistem.

Până când o persoană hotărăște asupra unui astfel de fork, `rdc machine status` și `rdc repo list` îl numesc. Hotărâți o dată:

- `rdc repo policy set orders:test --egress open --workers run` îl păstrează deschis.
- `rdc repo policy set orders:test --egress registry --workers held` îl sigilează.

## Fork sau aplicație restaurată

Despre un depozit creat cu `rdc repo fork` se știe că este un fork. Un backup arată la fel, fie că devine o copie, fie aplicația însăși. O copie pornește limitată, ca un fork, iar backupul unui fork devine întotdeauna o copie. Pentru backupul unei aplicații, `rdc backup restore` verifică mai întâi dacă aplicația mai este pe sistemul ei:

| Aplicația | La un terminal | Într-un script |
|---|---|---|
| Este încă pe sistemul ei | Se întreabă. Enter înseamnă o copie | O copie, pentru ca nimic să nu își trimită e-mailul de două ori |
| Nu mai este pe el | Se întreabă. Enter înseamnă aplicația însăși | Aplicația însăși |
| Este pe un sistem care nu răspunde | Se întreabă. Enter înseamnă aplicația însăși | Aplicația însăși, cu un avertisment |

`--lineage fork` sau `--lineage original` spune acest lucru dinainte. Când sistemul nu răspunde, consola web cere această alegere, iar un agent AI este refuzat. Un agent AI poate spune numai `fork`. Aplicația însăși pornește cu rețeaua deschisă și cu toți workerii ei.

Un depozit care a fost restaurat sau încărcat mai demult într-un tag al unei aplicații existente, de exemplu `orders:old`, poate fi oricare dintre cele două. Până când cineva spune ce este, își păstrează rețeaua și workerii, iar fiecare pornire afișează un avertisment. Spuneți o dată:

- `rdc repo policy set orders:old --lineage original` pentru o aplicație reală.
- `rdc repo policy set orders:old --lineage fork` pentru o copie.

Numai o persoană la un terminal poate spune acest lucru. Comanda refuză un agent AI, un script și `--yes` și atunci nu schimbă nimic. Declararea lui drept copie le permite totodată agenților AI să îl modifice sau să îl șteargă ca pe orice alt fork, așa că comanda întreabă înainte de a face aceasta.

Înainte de aceasta, o persoană îi poate și limita rețeaua cu `--egress`. Ce a fost setat pentru un fork rămâne în vigoare când un sistem își pierde înregistrarea despre el: un fork care își reținea workerii îi reține în continuare.

`rdc machine status <machine>` arată politica fiecărui fork, dacă workerii lui rulează și cine a stabilit asta și când. Numește fiecare depozit care încă așteaptă un răspuns. Aceste reguli sunt valabile pentru ce se ordonă prin `rdc`. Cine este root pe sistem nu este legat de ele, așa că accesul root trebuie să îl aibă numai persoanele care au voie să hotărască în această privință.

## Pagini conexe

- [Depozite](/ro/docs/repositories)
- [Stocarea și dimensionarea depozitelor](/ro/docs/repositories-storage)
- [Servicii](/ro/docs/services)
