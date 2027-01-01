---
title: Consola web
description: Rulați întregul CLI rdc din browser, cu formulare, selectoare de resurse, aprobări și istoricul execuțiilor
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: ro
sourceHash: "e6ce3d4fb23bbd02"
---

# Consola web

Consola web este o interfață în browser pentru CLI-ul `rdc`, la `/account/console`. Este generată din contractul CLI, astfel că fiecare comandă are un formular cu validare și selectoare de resurse, iar comenzile noi apar automat. Fiecare comandă care poate [rula printr-un proxy](/ro/docs/proxy-and-executor#what-can-run-through-a-proxy) are și un buton Executare.

Consola este o funcție plătită, ascunsă în planul Free și controlată prin roluri, astfel că un administrator al organizației decide cine o vede.

## Deblocarea configurației

Consola citește sistemele, depozitele și alte resurse din [spațiul de configurații](/ro/docs/config-storage) criptat și le decriptează în browser.

- **Blocată**: puteți parcurge catalogul de comenzi și toate formularele.
- **Deblocată**: comenzile rulează, iar selectoarele se completează din configurație. Deblocați cu o cheie de deblocare sau cu codul de recuperare.

O singură deblocare servește toate filele deschise, iar configurația rămâne deblocată și după reîncărcarea paginii. Secretele apar mascate, iar câte o singură valoare este afișată timp de 2 minute. Configurația se blochează la cerere, la deconectare sau după timpul de inactivitate ales de membru (de la 5 minute la 4 ore, implicit 30 de minute), plafonat de organizație. Când o echipă are mai multe configurații, consola o deschide pe cea implicită a echipei. Consultați [Configurații pe echipă](/ro/docs/config-storage#configs-per-team).

## Rularea unei comenzi

1. Găsiți comanda în catalog sau cu paleta de comenzi (Cmd-K sau Ctrl-K).
2. Completați formularul. Selectoarele listează sisteme, depozite, datastore-uri, stocări, clustere, furnizori cloud și strategii de backup și se acceptă și o valoare introdusă manual.
3. Faceți clic pe **Executare**. Când comanda întreabă mai întâi, întrebarea apare în pagină, sub formular ([Aprobări](#approvals)). Comanda și cheile părților de configurație pe care serviciul le deschide pentru ea ajung criptate la serviciul de comenzi, iar rezultatul este transmis în flux înapoi. Vedeți [ce deschide serviciul de comenzi găzduit și pentru cât timp](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Copiați în terminal sau într-un script linia de comandă CLI echivalentă afișată în formular.

O execuție este afișată ca un card, cu pașii și rezultatul sub **Execuție** și cu textul afișat sub **Ieșire**. O comandă de durată continuă în fundal, iar pagina poate fi părăsită. Dacă între timp configurația se blochează, cardul cere deblocarea și apoi continuă.

Selectoarele se filtrează între ele: alegerea unui sistem restrânge selectorul de depozite la acesta, iar un constructor de referințe compune `name:tag@machine`. Unele selectoare rulează o comandă pe loc, de exemplu pentru containerele de pe un sistem.

Multe comenzi care modifică configurația, cum ar fi `config set` sau `machine add`, rulează și ele pe serviciul de comenzi. Serviciul returnează modificarea, iar browserul o verifică și o salvează. Comenzile care nu pot rula acolo, cum ar fi `config edit`, ajung în editorul de configurație al consolei, unde modificarea este criptată și trimisă. Consultați [Proxy și executant](/ro/docs/proxy-and-executor) pentru comenzile care rulează la distanță.

## Tastarea unei comenzi

Caseta de text a asistentului acceptă și comenzi, atât pe pagina proprie, cât și în panoul de lângă orice altă pagină. O linie care începe cu `rdc` rulează direct și niciun model nu este întrebat. Tastarea `/` deschide un meniu cu comenzile și rețetele. Vedeți [Comenzi în caseta de text](/ro/docs/ai-console#commands-in-the-text-box).

## Rețete

O rețetă vă conduce printr-o sarcină, câte o întrebare pe rând, de exemplu un prim server, o copie a unei aplicații sau un backup cu un test. Rețetele se află deasupra listei tuturor comenzilor, la **Începeți**, într-un chat gol și în meniul din spatele `/`.

1. Alegeți o rețetă. Un card spune ce face, ce comenzi rulează aici și ce rămâne după aceea.
2. Răspundeți la fiecare întrebare cu **Da** sau **Nu acum**. Se întreabă doar despre ceea ce lipsește pe acest sistem, iar fiecare comandă cere aprobările de care are nevoie de fiecare dată.
3. La final, rețeta propune să șteargă ce a creat sau să păstreze.

O rețetă continuă când se deschide altă pagină. **Nu acum** o încheie și numește ce s-a creat până atunci.

## Aprobări

O comandă periculoasă modifică sau șterge date de pe un sistem sau dintr-un depozit și necesită o aprobare.

- **Modul sigur (implicit).** Consola afișează comanda completă și cere o confirmare cu cheia de aprobare, valabilă o singură dată pentru acea comandă. O comandă care distruge ceva cere și numele țintei, tastat manual.
- **Permitere riscantă.** Când organizația o permite, un membru o activează pentru un interval de la 15 minute la 8 ore. Un banner arată ora de încheiere, iar intervalul se încheie mai devreme dacă se blochează configurația.
- **Nu sunt acoperite.** Depozitele grand și ștergerile de depozite întregi cer aprobare și când Permitere riscantă este activă, iar Permitere riscantă nu se aplică comenzilor propuse de un AI. AI-ul întreabă membrul înaintea unor pași, iar alți pași pot rula fără întrebare.

Implicit, cheia de acces cu care deblocați servește și la aprobare. Consultați [Chei de deblocare și chei de aprobare](/ro/docs/config-storage#unlock-keys-and-approval-keys).

## Adăugarea unui sistem

Serviciul de comenzi se conectează numai la sisteme cu o identitate de gazdă înregistrată. Pentru un sistem nou, consola afișează amprenta, iar un administrator o confirmă o singură dată. O cheie de gazdă schimbată este refuzată până când un administrator o confirmă pe cea nouă.

## Navigare

- **Comenzi** din meniu cuprinde rețetele, câte o dală pentru fiecare tip de resursă și toate comenzile.
- **Paginile de resurse** listează sisteme, depozite și joburi, cu comenzile atașate ca acțiuni.
- **[Execuții](/ro/docs/portal-runs)** păstrează comenzile din ultimele 30 de zile, pentru a verifica un rezultat și a rula din nou o comandă.

## Pagini conexe

- [Stocarea configurațiilor](/ro/docs/config-storage)
- [Proxy și executant](/ro/docs/proxy-and-executor)
- [Modelul de securitate](/ro/docs/security-model)
