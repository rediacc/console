---
title: "Curățare"
description: "Eliminați resturile orfane din datastore, imaginile de depozit necunoscute și resturile din configurația locală, ca să recuperați spațiu pe disc și să păstrați starea coerentă."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: ro
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Curățare

Curățarea elimină starea care nu mai corespunde unei resurse existente. Există două comenzi pentru două domenii, iar fiecare poate rula fără cealaltă. Amândouă aplică modificările implicit, așa că rulați mai întâi cu `--dry-run`. O simulare nu scrie nimic, nici pe sistem, nici în configurație.

| Comandă | Ce curăță |
|---|---|
| `rdc machine prune <machine>` | Resturile din datastore de pe sistem și, opțional, imaginile de depozit orfane sau necunoscute |
| `rdc config prune` | Resturile din configurația locală: cache-ul de certificate, arhivele expirate, referințele rămase fără țintă |

Instantaneele din spațiul de fragmente nu se curăță aici. Serverul le curăță conform unei [politici de păstrare](/ro/docs/backup-restore-retention). Ca să recuperați spațiu în depozitele existente, folosiți [`rdc repo trim`](/ro/docs/repositories-storage#reclaim-space-with-trim).

## Curățarea unui sistem

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Rularea de bază curăță ce lasă în urmă depozitele șterse: directoare de montare goale, fișiere de blocare învechite, instantanee de la rulări de backup întrerupte forțat, sandboxuri VS Code orfane, lanțuri de firewall orfane și intrări SSH `authorized_keys` orfane ale depozitelor care nu mai sunt active. Curățarea unor categorii scoate la iveală resturi din altele, așa că o a doua rulare le elimină și pe acestea. Pe un datastore curat, simularea se încheie cu `No orphaned resources found. Datastore is clean.`

### Ștergerea imaginilor de depozit

Două opțiuni, care trebuie cerute explicit, șterg și imagini de depozit. Amândouă verifică mai întâi: un depozit montat sau pornit pe sistem este raportat și omis, iar `--force-delete-mounted` anulează această protecție.

- `--orphaned-repos` este grosieră. Șterge toate imaginile pe care nu le numește niciun fișier de configurație din `~/.config/rediacc/`, inclusiv forkurile făcute de alte instrumente.
- `--prune-unknown` este precisă și este alegerea pentru curățarea de rutină. Șterge numai imaginile care nu apar în niciunul dintre acele fișiere de configurație și nu au marcaj de fork în oglinda de stare a sistemului.

O imagine numită de o configurație nu este ștearsă niciodată, și nici imaginea din care provine un fork configurat. Ca să eliminați imaginea unui asemenea depozit părinte, ștergeți mai întâi forkurile lui: rularea le numește. Imaginea unui depozit șters este eliminată numai pe sistemul pe care a fost șters. Pe alt sistem rămâne, indiferent ce spun `--force` sau `--grace-days`, iar rularea numește comanda care o șterge acolo: `rdc repo admin orphan delete <guid>@<machine>`. La fel se întâmplă când intrarea arhivată nu spune unde a fost șters depozitul. `--force` doar încheie perioada de grație a imaginilor arhivate. Nu sare peste nicio întrebare. Pentru o configurație stocată pe serverul de conturi se citesc atât copia de pe server, cât și fișierul local, deci contează și o modificare locală care nu a fost încă încărcată. O configurație care nu poate fi citită duce la refuzul rulării, chiar și cu `--force`, iar comanda se încheie cu un cod diferit de zero.

Chiar înainte de fiecare ștergere, sistemul și toate configurațiile sunt citite din nou. O imagine montată, restaurată sau înregistrată între timp este omisă, iar rularea spune de ce. Când o configurație nu mai poate fi citită pe parcurs, rularea se oprește, raportează ce a șters și ce a lăsat, și în JSON, și se încheie cu codul 1.

În consola web și prin `rdc serve`, o rulare citește o singură configurație. Listează imaginile pe care le-a arhivat chiar acea configurație și nu șterge niciuna. Rulați comanda cu `rdc` pe un calculator ca să le ștergeți.

### Ștergerea imaginilor necunoscute cu `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Depozitele create înainte să existe oglinda de stare și nemontate de atunci apar ca `unknown` în `rdc repo list -m`, indiferent ce sunt. Verificați simularea înainte de ștergere.

Pornirea unui fork cu `rdc repo up` înregistrează că este un fork, iar `--prune-unknown` nu șterge niciodată un fork înregistrat. Numai un depozit pe care o configurație îl numește poate fi pornit astfel. Un depozit original este protejat numai de o configurație pe care acest calculator o poate citi. Când o imagine din listă aparține unei configurații de pe alt calculator, nu rulați comanda aici fără `--dry-run`: rularea poate șterge acea imagine.

Rularea listează GUID-ul, dimensiunea și vechimea fiecărei imagini, precum și configurațiile citite. Configurațiile de pe alte calculatoare nu sunt printre ele, așa că în listă poate apărea o imagine folosită de una dintre acestea.

### Eliminarea a ceea ce au păstrat operațiunile push

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Un push către alt sistem păstrează o copie a imaginii pe ambele sisteme, astfel încât următorul push să trimită doar diferența. `--push-bases` listează aceste copii și nu elimină nimic altceva. Se elimină numai o copie care este sigur una: sistemul sau o configurație are o înregistrare a acelui push. O copie pe care cineva a deschis-o ca aplicație rămâne, la fel ca tot ce rularea nu știe sigur. Mai întâi listează spațiul și cere confirmare. Următorul push al acestor aplicații trimite o dată întreaga imagine. Un AI și o rulare din consola web primesc doar lista. Un depozit șters își ia cu el copiile de pe ambele sisteme și spune pe care le-a păstrat un sistem. Pe acestea le elimină mai târziu `--push-bases`.

## Curățarea configurației

`rdc config prune` lucrează numai cu fișierul de configurație local, fără SSH. Curăță trei categorii:

1. **Intrări din cache-ul de certificate** ale căror depozit, sistem sau GUID nu mai există în configurație.
2. **Depozite arhivate expirate**, șterse de peste 90 de zile, atunci când o altă intrare din configurație are aceeași cheie de disc. O intrare care conține singura copie a unei chei de disc rămâne, oricât de veche ar fi, iar comanda îi afișează numele. Intrările mai noi sunt raportate cu zilele rămase.
3. **Referințe rămase fără țintă**: un sistem legat de o strategie care nu mai există și filtre de strategie care numesc un depozit care nu mai există. Un depozit din lista `--include` a unei strategii de backup este scos din ea numai dacă a fost șters sau după o întrebare, pentru că o aplicație redenumită și-ar pierde backupul. Când noul lui nume este sigur, lista îl preia. Ultimul nume dintr-o listă rămâne întotdeauna, deoarece o listă goală înseamnă toate originalele.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Opțiune | Efect |
|------|--------|
| `--purge-archived` | Șterge toate depozitele arhivate, cu tot cu cheia de disc, indiferent de vechime. Backupurile acestor depozite nu mai pot fi apoi deschise. Comanda le listează pe fiecare, marchează singurele copii ale unei chei și cere unei persoane să tasteze numărul de înregistrări. Agenții sunt refuzați |
| `--orphan-repos` | Mută în arhivă intrările de depozit care nu sunt plasate pe niciun sistem. Fiecare își păstrează cheia de disc și secretele depozitului. Un AI face acest lucru numai cu aprobarea unei persoane. Rulați mai întâi `rdc config reconcile` |
| `--gone-machine-repos` | Arhivează intrările plasate pe un sistem care nu mai există în configurație. Selectează numai această categorie |

Resursele active, datele de autentificare, blocul de cont și gazdele cunoscute nu sunt atinse niciodată.

## Siguranță

- **Mai multe configurații.** Ambele opțiuni citesc toate fișierele de configurație de pe calculator, așa că un depozit din `production.json` supraviețuiește unei curățări făcute cu `staging.json`. O configurație învechită pierde această protecție.
- **Intrări arhivate.** Un depozit eliminat cu `--archive-config` poate fi restaurat cu `rdc repo admin archive restore <guid>`. După 90 de zile, ambele comenzi de curățare șterg intrarea, cu excepția cazului în care conține singura copie a cheii sale de disc. O astfel de intrare dispare numai când o persoană o șterge definitiv cu `rdc repo admin archive purge <guid>`.
- **Perioada de grație pentru imagini.** Ambele opțiuni păstrează imaginea unui depozit arhivat, pe sistemul pe care a fost șters, timp de 7 zile, dacă nu se transmite `--force`. `--grace-days` are prioritate față de `defaults.pruneGraceDays`, care are prioritate față de 7. Setați valoarea implicită cu `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Nu scurtează cele 90 de zile. Când ceasurile calculatorului și al sistemului diferă, contează ora mai timpurie.
- **Sisteme și datastore-uri întregi.** `rdc machine deprovision` și `rdc datastore delete` sunt refuzate cât timp o imagine din interior nu este numită de configurația curentă, cât timp o aplicație ștearsă este încă păstrată acolo sau când imaginile nu pot fi listate. `--force` nu schimbă acest lucru. Un sistem care nu mai există sau nu mai răspunde este scos din configurație cu `rdc machine remove`, care nu distruge nimic.

## Pagini conexe

- [Păstrare și stocare](/ro/docs/backup-restore-retention)
- [Depozite](/ro/docs/repositories)
- [Descărcarea backupului](/ro/docs/backup-download)
