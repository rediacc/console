---
title: Stocarea configurațiilor
description: Sincronizare criptată a configurațiilor CLI între dispozitive și membrii echipei, cu chei de deblocare, aprobări și configurații pe echipă
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: ro
sourceHash: "3e4b39aca00657ee"
---

# Stocarea configurațiilor

Stocarea configurațiilor păstrează sincronizate configurațiile CLI ale unei organizații între dispozitive și membrii echipei. Configurațiile sunt criptate pe dispozitiv înainte de încărcare, așa că serverul stochează numai text cifrat și nu deține niciodată o cheie care să le deschidă. Pagina [Securitate](/ro/docs/config-storage-security) arată ce protejează acest lucru și ce nu.

## Cum funcționează

- **Cheia organizației.** O singură cheie criptează configurațiile tuturor echipelor, cu excepția cazului în care [izolarea echipelor](#team-isolation) este activată. Fiecare membru are o copie sigilată.
- **Moduri de deblocare.** O cheie de deblocare, adică o cheie de acces (passkey) care deschide seiful, sau codul de recuperare. Oricare dintre ele deschide configurația.
- **Chei de aprobare.** Orice cheie de acces. Semnează comenzile periculoase și nu deschide niciodată configurația.

Deblocarea se face pe fiecare dispozitiv. După o deblocare, munca zilnică în CLI nu mai cere confirmarea cu cheia de acces.

## Configurare

Cerințe: autentificare cu doi factori pe cont, un furnizor de chei de acces cu suport PRF (sau un telefon prin cod QR) și Chrome 133+, Edge 133+, Firefox 130+ sau Safari 17+.

1. Deschideți **Seif** în setările portalului și apăsați **Configurați seiful**.
2. Înregistrați o cheie de deblocare și apăsați **Creare spațiu de configurații**.
3. Salvați **kitul de recuperare**. Configurarea nu se încheie fără el.
4. Adăugați o cheie de aprobare separată pe alt dispozitiv, ca aprobările să funcționeze și dacă pierdeți un dispozitiv.
5. Conectați CLI-ul:

```bash
rdc vault enable
```

Comanda afișează un link și un cod de asociere. Deschideți linkul într-un browser conectat la același cont, confirmați codul și deblocați. Detalii găsiți în [Înregistrare și sincronizare](/ro/docs/config-storage-sync).

## Chei de deblocare și chei de aprobare

În mod implicit, o cheie de acces care poate debloca face ambele lucruri. Un membru sau întreaga organizație poate cere o cheie de aprobare separată. Compatibilitatea cheilor de acces și kitul de recuperare sunt descrise în [Chei și recuperare](/ro/docs/config-storage-keys).

## Aprobări

O comandă periculoasă modifică sau șterge date de pe un sistem sau dintr-un depozit.

- **Modul sigur (implicit).** Fiecare comandă periculoasă cere o confirmare cu cheia de aprobare, valabilă o singură dată pentru acea comandă.
- **Permitere riscantă.** Dezactivată implicit. Un proprietar sau un administrator o permite pentru organizație, apoi un membru o activează pentru un interval de la 15 minute la 8 ore. Un banner rămâne afișat până se termină.
- **Nu sunt acoperite.** Depozitele grand și ștergerile de depozite întregi cer aprobare și când Permitere riscantă este activă, iar Permitere riscantă nu se aplică comenzilor propuse de un AI. AI-ul întreabă membrul înaintea unor pași, iar alți pași pot rula fără întrebare.

## Configurații pe echipă

O setare a organizației stabilește câte configurații poate avea o echipă. Un proprietar sau un administrator o schimbă pe pagina Seif, după ce își confirmă identitatea.

| Setare | Comportament |
|---|---|
| **Una** (implicit) | Fiecare echipă are o singură configurație. |
| **Mai multe** | O echipă poate avea mai mult de una. |

- Organizațiile care aveau deja mai multe configurații pentru o echipă pornesc cu **Mai multe**. Revenirea la **Una** este refuzată cât timp o echipă are mai mult de una.
- Prima configurație a unei echipe este cea **implicită**, iar consola o deschide pe ea. Ștergerea celei implicite o face implicită pe cea mai veche dintre configurațiile rămase ale echipei.
- Cu setarea **Una**, `rdc vault enable` într-o echipă care are deja o configurație propune atașarea la ea. Fără terminal, comanda se încheie cu o eroare care indică ID-ul configurației. Rulați-o din nou cu `--config-id <id>` pentru atașare.

## Denumirea configurațiilor

O configurație poate avea un nume, de exemplu `prod-eu`. Numele este criptat în browser sau în CLI înainte de încărcare, așa că serverul stochează numai text cifrat și nu îl citește niciodată. Numele sunt unice în cadrul unei echipe, se compară fără a ține cont de majuscule sau de spații în plus și au între 1 și 64 de caractere. O configurație fără nume afișează ID-ul ei scurt.

```bash
rdc vault enable --name prod-eu
```

- **Nume existent.** CLI-ul se atașează la configurația cu acel nume din echipă, fără întrebări.
- **Nume nou.** CLI-ul creează o configurație cu acel nume.
- **Nume ocupat.** Comanda se încheie și indică ID-ul configurației existente. Alegeți alt nume sau transmiteți `--config-id <id>` pentru atașare.
- **Implicit.** Fără `--name`, se folosește numele configurației locale.

În portal, **Denumire** dă un nume unei configurații fără nume, iar redenumirea îl schimbă. O schimbare a cheii criptează din nou toate numele.

## Modificări făcute de alți membri
Când alt membru trimite o modificare, portalul află de versiunea nouă în cel mult cinci minute sau imediat ce reveniți în fereastra lui, iar oricine are acces la configurație vede cine a scris-o.

- **Notificare.** Un portal deblocat încarcă singur versiunea mai nouă și afișează o notificare de tipul `v43 by <name>, 2 min ago: machines/x changed`, cu primele două căi modificate și numărul celorlalte. O modificare proprie, făcută de pe alt calculator sau cu CLI, apare ca `v43 by you, outside this tab`. Când numele nu este cunoscut, apare `a member of the organization`.
- **Blocat.** Un portal blocat nu încarcă nimic și afișează `Config changed (v43 by <name>). Unlock to load.`, o singură dată pentru fiecare versiune, cu aceleași cuvinte și pentru o modificare proprie.
- **Îmbinare în editor.** Editorul de configurații nu suprascrie niciodată modificările nesalvate. Afișează un banner că există o versiune mai nouă și le îmbină la salvare: modificările din câmpuri diferite se combină, iar un câmp modificat de ambele părți este listat, ca să păstrați pe fiecare rând modificarea dumneavoastră sau cealaltă versiune. Salvarea rămâne dezactivată până când alegeți pentru fiecare rând și rezultatul trece verificarea schemei.
- **CLI.** `rdc vault status` arată versiunea din cache și versiunea de pe server, cu cine a scris-o și când. Fără conexiune afișează `serverVersion: unknown`. O trimitere care încă intră în conflict după trei încercări numește versiunea de pe server și autorul și vă îndrumă către `rdc vault refresh`.

## Izolarea echipelor

În mod implicit, configurațiile tuturor echipelor folosesc o singură cheie a organizației, iar serverul decide cine citește ce echipă. Cu izolarea echipelor activată, fiecare echipă are propriul spațiu de configurații și propria cheie, deci un membru al unei echipe nu deține nicio cheie pentru configurațiile altei echipe.

Trecerea unei organizații la un spațiu pentru fiecare echipă nu este disponibilă în această versiune. O organizație care a făcut trecerea anterior își păstrează spațiile echipelor și poate reveni.

### Ce văd membrii

- **Portal.** La următoarea deblocare se deschid spațiile echipelor din care face parte membrul. Când membrul deschide un spațiu pentru prima dată, portalul cere codul seifului acestuia, pe care un proprietar sau un administrator îl citește la telefon sau față în față.
- **CLI.** Prima comandă după schimbare anunță că s-a mutat configurația. Dacă dispozitivul are deja acces la spațiul echipei, este suficient să rulați din nou comanda. Altfel, mesajul arată comanda `rdc vault enable` care trebuie rulată.

### Dezactivare

Numai un proprietar poate face acest lucru, la `/account/config-storage/isolation` în portal, cu **Dezactivare izolare echipe**. Browserul mută fiecare versiune salvată înapoi în spațiul organizației și șterge spațiile echipelor. Mai întâi proprietarul introduce codul fiecărui membru care avea numai spațiul unei echipe. Apoi pagina afișează linkul cu care acești membri deschid spațiul organizației.

Configurațiile echipelor sunt numai pentru citire până la finalul mutării. Dacă fila se închide, deschideți din nou pagina: continuă cu echipele rămase.

### Ce nu protejează

- **Copiile anterioare.** Cine a deținut cheia organizației înaintea schimbării poate deschide în continuare copiile făcute înaintea ei, cum ar fi un cache offline sau un backup. Izolarea protejează ce se scrie după aceea.
- **Configurația la nivel de organizație.** Nu este izolată, așa că un secret pe care o anumită echipă nu trebuie să îl vadă nu are ce căuta în ea.
- **Proprietarii și administratorii.** Aceștia pot deschide spațiul fiecărei echipe.
- **Un server ostil.** El livrează codul portalului, deci ar putea citi ceea ce decriptează browserul.

După schimbare, [schimbați cheia organizației](/ro/docs/config-storage-keys#change-the-organization-key), astfel încât cheia veche a foștilor membri să nu mai deschidă configurația la nivel de organizație.

## Încă indisponibil

- Alegerea din portal a altei configurații implicite.
- Trecerea unei organizații la un spațiu de configurații pentru fiecare echipă.

## Pagini conexe

- [Chei și recuperare](/ro/docs/config-storage-keys), chei de acces, kit de recuperare, membri și schimbarea cheii
- [Înregistrare și sincronizare](/ro/docs/config-storage-sync), înregistrare fără interfață grafică, citiri offline, versiuni
- [Securitate](/ro/docs/config-storage-security), protecție, limite și depanare
- [Modelul de securitate](/ro/docs/security-model), cine ce poate vedea
- [Consola web](/ro/docs/web-console), deblocarea în browser
