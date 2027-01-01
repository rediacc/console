---
title: Securitatea organizației
description: Vedeți ce membri au autentificare cu doi factori, impuneți-o pentru întreaga organizație și restabiliți accesul unui membru suspendat.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: ro
sourceHash: "72a446ccf3fef951"
---

# Securitatea organizației

Pagina Securitate organizație din portal stabilește protecții care se aplică tuturor membrilor unei organizații. Această pagină descrie starea autentificării cu doi factori a membrilor, obligația de autentificare cu doi factori la nivel de organizație, limitele pentru sesiunile din portal, tokenuri, autorizații de agent și ferestre nesupravegheate, domeniile de invitare, e-mailurile de securitate obligatorii, cele trei niveluri de securitate, lista de verificare, modificările reținute și exportul de conformitate.

## Starea autentificării cu doi factori a membrilor

Proprietarii și administratorii văd o coloană 2FA pe pagina Membri. Pentru fiecare membru apare TOTP, Cheie de acces sau Niciuna, iar filtrul Fără 2FA listează numai membrii care nu au niciuna dintre ele. Un membru care nu este proprietar sau administrator nu vede coloana, iar cererea pentru lista de membri omite câmpul.

O cheie de acces legată de oricare identitate de configurație a membrului contează ca autentificare cu doi factori, la fel ca o aplicație de autentificare.

## Coduri de rezervă

După ce configurarea autentificării cu doi factori arată codurile de rezervă, butonul **Am salvat codurile** consemnează că membrul le-a păstrat. Confirmarea se șterge când codurile sunt generate din nou. Lista de verificare a securității are un rând Codurile de rezervă sunt salvate care urmează această confirmare. Vedeți [Securitatea contului și API](/ro/docs/account-security).

## Impunerea autentificării cu doi factori

Un proprietar sau un administrator activează Impunerea autentificării cu doi factori pe pagina Securitate organizație sau confirmă acest lucru cu o cheie de acces pe un card din [chatul asistentului](/ro/docs/ai-console#portal-settings-in-the-chat). Modificarea cere trei lucruri:

- Cel care o face are autentificarea cu doi factori activată. Fără ea, cererea este refuzată.
- O sesiune cu privilegii ridicate.
- O perioadă de grație de la 1 la 30 de zile, implicit 14. Modificarea ulterioară a perioadei nu mută un termen care deja curge.

Activarea stabilește termenul la momentul activării plus perioada de grație, iar pagina arată această dată înainte de confirmarea modificării. O organizație care nu a schimbat niciodată setarea are obligația dezactivată.

Fiecare modificare scrie un eveniment `org.security.setting_changed` cu valoarea veche și cea nouă. Activarea obligației sau scurtarea perioadei de grație se aplică imediat; dezactivarea ei sau prelungirea perioadei relaxează protecția organizației, așa că modificarea este reținută pentru aprobare (vedeți [Modificări reținute](#held-changes)).

## Perioada de grație și suspendarea

Cât timp obligația este activă, fiecare membru se află într-una dintre trei stări:

| Stare | Semnificație |
|---|---|
| Conform | Are TOTP sau o cheie de acces, ori este proprietar. |
| În grație | Nu are niciuna, iar termenul nu a trecut. |
| Suspendat | Nu are niciuna, iar termenul a trecut. |

Un membru care se alătură după activarea obligației primește întreaga perioadă de grație, numărată din ziua în care s-a alăturat. Proprietarii nu sunt suspendați niciodată.

Suspendarea se aplică numai acelei organizații. Calitatea de membru, echipele și datele se păstrează, iar aceeași persoană își păstrează accesul deplin în organizațiile care nu cer autentificare cu doi factori. Un membru suspendat este refuzat cu `ORG_TWO_FACTOR_REQUIRED` la fiecare cerere pentru organizație: paginile portalului, configurații, tokenuri API și autorizații de agent. Conectarea, setările contului, configurarea autentificării cu doi factori, lista de organizații, schimbarea organizației și părăsirea organizației rămân disponibile.

În portal, un membru suspendat vede un ecran de configurare cu link către setările contului. În CLI, comanda se oprește cu un rând care numește organizația și URL-ul de configurare.

## E-mailuri de reamintire

Membrii fără autentificare cu doi factori primesc un e-mail la activarea obligației și din nou cu 7 zile, cu 3 zile și cu o zi înaintea termenului. O perioadă de grație de 7 zile sau mai scurtă omite e-mailul de la activare și reamintirile care ar cădea înaintea lui: primul e-mail este cel pentru intervalul în care cade activarea, adică reamintirea de 7 zile la o perioadă de 4 până la 7 zile, reamintirea de 3 zile la 2 până la 3 zile și reamintirea de 1 zi la 1 zi. După termen se trimite un singur anunț de suspendare. Proprietarii și administratorii primesc la termen un singur rezumat cu numele membrilor suspendați. Fiecare e-mail se trimite o singură dată.

## Restabilirea accesului

Un membru suspendat activează TOTP sau adaugă o cheie de acces în setările contului. Accesul revine la următoarea cerere, fără o nouă conectare. Tokenurile și autorizațiile de agent ale acelui membru funcționează din nou în același moment.

Un proprietar al unei organizații care cere autentificare cu doi factori nu și-o poate dezactiva pe a sa. Dezactivați mai întâi obligația.

Dezactivarea obligației șterge termenul.

## Limite pentru sesiuni

Cardul Limite pentru sesiunile din portal stabilește cât poate dura o sesiune în portal:

- **Expirare la inactivitate.** De la 15 la 10.080 de minute fără o apăsare de tastă sau o mișcare a cursorului. Interogările din fundal ale unei file deschise nu contează drept activitate.
- **Durata sesiunii.** De la 1 la 8.760 de ore după conectare, indiferent de activitate.

Ambele limite sunt dezactivate implicit, iar un câmp gol dezactivează limita. Un membru al mai multor organizații este supus celei mai stricte limite dintre toate.

Portalul reînnoiește sesiunea la intervale de cel mult 15 minute, iar fiecare reînnoire verifică ambele limite. O sesiune care depășește o limită se încheie, pagina de conectare numește motivul (inactivitate sau durată) și se scrie un eveniment `auth.session.expired`. Conectările din CLI sunt tokenuri API, deci pentru ele se aplică limita de tokenuri de mai jos.

## Limite pentru tokenuri, autorizații și mod nesupravegheat

Cardul Limite pentru tokenuri, autorizații și mod nesupravegheat stabilește cât poate fi valabil cel mult fiecare tip de acces în organizație:

| Limită | Interval | Implicit |
|---|---|---|
| Durata maximă a tokenului API | de la 1 la 365 de zile | 365 de zile |
| Fiecare token API trebuie să expire | activat sau dezactivat | dezactivat |
| Durata maximă a autorizației de agent | de la 1 la 30 de zile | 30 de zile |
| Fereastra nesupravegheată maximă | de la 0 la 24 de ore, 0 înseamnă dezactivată | 24 de ore |

O cerere peste o limită este refuzată cu `ORG_TTL_FLOOR`, care numește maximul: un token API care durează prea mult, un token fără expirare când expirarea este obligatorie, o autorizație de agent care durează prea mult sau o fereastră nesupravegheată mai lungă decât maximul. O autorizație de agent nouă durează 7 zile sau cât maximul, dacă acesta este mai mic. Un maxim de 0 ore refuză orice fereastră nesupravegheată. Un token de conectare CLI expiră cel târziu la maximul pentru tokenurile API.

Micșorarea unei limite scurtează și ceea ce a fost deja emis. Fiecare token API și fiecare autorizație de agent mai lungă se încheie la noul maxim, calculat din acel moment, iar o fereastră nesupravegheată deschisă se încheie la momentul începerii plus noul maxim. Când expirarea devine obligatorie, fiecare token fără expirare primește ca termen maximul, calculat din acel moment. Nimic nu se prelungește vreodată.

## Domenii de invitare

Cardul Domenii de invitare limitează cine se poate alătura. Când există o listă, o invitație către o adresă din afara ei este refuzată, la fel și acceptarea unei invitații cu o astfel de adresă, ambele cu `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` admite numai adrese de pe example.com.
- `*.example.com` admite subdomenii precum `eu.example.com`, dar nici example.com însuși, nici un domeniu asemănător precum `example.com.evil.io`.
- Comparația nu ține cont de majuscule și minuscule.

O listă goală admite orice domeniu, ceea ce este varianta implicită. Membrii existenți din afara listei rămân membri, iar invitațiile de partener nu sunt verificate.

## E-mailuri de securitate obligatorii

Cinci e-mailuri de securitate sunt opționale pentru fiecare utilizator: conectare de pe un dispozitiv nou, cod de dispozitiv aprobat, token API creat, blocare după conectări eșuate și sesiune revocată. O organizație poate face oricare dintre ele obligatoriu. Un membru care a renunțat la el primește totuși un e-mail obligatoriu, iar pagina Preferințe de notificare arată comutatorul blocat, cu numele organizației care îl impune. Un utilizator care nu face parte dintr-o astfel de organizație își păstrează propria alegere.

## Niveluri de securitate

Cardul Nivel de securitate oferă trei presetări. Standard este ceea ce are o organizație înainte să schimbe ceva, cu excepția perioadei de grație pentru autentificarea cu doi factori, care pornește de la 14 zile. Întărit și Strict stabilesc fiecare un prag minim mai sever pentru setările de mai jos. Valorile sunt scrise așa cum le scrie exportul de conformitate: `off` înseamnă fără limită, `none` este o listă goală, iar `≤ 60` este un plafon în minute.

| Setare | Cheie de export | Standard | Întărit | Strict |
|---|---|---|---|---|
| Impunere 2FA | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Perioadă de grație 2FA (zile) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Expirare sesiune la inactivitate (minute) | `session.idleMinutes` | `off` | `720` | `60` |
| Durata sesiunii (ore) | `session.absoluteHours` | `off` | `168` | `24` |
| Maxim token API (zile) | `token.apiMaxDays` | `365` | `90` | `30` |
| Tokenurile API trebuie să expire | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Maxim autorizație de agent (zile) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Maxim fereastră nesupravegheată (ore) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| E-mailuri de securitate obligatorii | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Blocarea spațiului la inactivitate, maxim (minute) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Fereastră de aprobare, maxim (minute) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Permitere riscantă | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Reinvitare după schimbarea cheii | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minim de reautentificare | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Moduri AI dezactivate | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Orizont permis SSH (zile) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Preluarea depozitului de către altă organizație | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Setarea pentru preluarea depozitului stabilește cum poate o altă organizație cu plan plătit să preia un depozit legat de această organizație: cu o dovadă a cheii depozitului, urmată de 7 sau 30 de zile pentru obiecții, ori numai cu aprobarea unui proprietar sau a asistenței. Preluarea pe baza unei dovezi nu este încă disponibilă, așa că în prezent un transfer are nevoie de această aprobare la orice nivel.

Nivelurile Întărit și Strict fac obligatorii și unele e-mailuri de securitate. Setările spațiului de configurații se aplică numai unei organizații care are unul. O presetare nu atinge niciodată protecțiile din lista de verificare, cum ar fi obligația cheii de acces sau contactul de securitate.

## Personalizat și nivelul îndeplinit

Cardul arată eticheta actuală și ce nivel îndeplinește organizația. Nivelul îndeplinit este cel mai înalt nivel ale cărui praguri sunt toate respectate de valorile actuale. Eticheta este nivelul aplicat cât timp fiecare prag al lui este respectat. O setare schimbată la o valoare mai permisivă decât pragul nivelului aplicat trece eticheta la Personalizat, iar înăsprirea unei setări peste un nivel păstrează eticheta. În modul Personalizat, fiecare setare poate fi schimbată separat.

O organizație care nu a aplicat niciodată un nivel este marcată o singură dată cu nivelul pe care îl îndeplinește; nimic din ce a setat nu se schimbă.

## Previzualizare și aplicare

Alegerea unui nivel arată o previzualizare înainte să se schimbe ceva: fiecare setare care se modifică, cu valoarea veche și cea nouă, și impactul:

- membrii fără autentificare cu doi factori și perioada de grație pe care o primesc;
- sesiunile care se încheie la următoarea reînnoire și membrii lor;
- tokenurile API și autorizațiile de agent care sunt scurtate și ferestrele nesupravegheate care se încheie;
- membrii ale căror e-mailuri dezactivate devin obligatorii;
- alegerile de blocare la inactivitate ale membrilor care sunt limitate.

Confirmarea aplică exact planul previzualizat și cere o sesiune cu privilegii ridicate. Dacă o valoare s-a schimbat de la previzualizare, aplicarea este refuzată cu `LEVEL_PREVIEW_STALE` și este nevoie de o nouă previzualizare. Fiecare setare pe care planul o înăsprește se aplică imediat; setările pe care le relaxează așteaptă împreună, ca o singură modificare reținută. Minimul de reautentificare și lista modurilor AI țin de politica de configurație sigilată, pe care serverul nu o poate scrie, așa că aplicarea le lasă în așteptare până când sunt salvate dintr-un spațiu de configurații deblocat. Nivelul este consemnat numai când totul este aplicat: cât timp un pas este în așteptare sau o modificare este reținută, eticheta continuă să urmeze nivelul consemnat anterior (vedeți [Personalizat și nivelul îndeplinit](#custom-and-meets)), iar aplicarea din nou a nivelului după ce partea respectivă a fost aplicată îl consemnează.

## Lista de verificare a securității

Cardul Listă de verificare a securității enumeră protecțiile pe care o presetare nu le stabilește niciodată, fiecare cu o stare și, cât timp este deschisă, cu un link de remediere:

- o cheie de acces obligatorie pentru deblocarea spațiului de configurații;
- o cheie de aprobare separată;
- izolarea echipelor și aplicarea ei pe sistem;
- un contact de securitate;
- recuperarea proprietarului: un al doilea proprietar sau administrator, ori un slot de kit de recuperare deținut de proprietar;
- coduri de rezervă salvate de proprietar și de fiecare administrator care folosește o aplicație de autentificare;
- autentificare cu doi factori pentru fiecare proprietar și administrator;
- domenii de invitare stabilite.

Un rând este gata, de făcut, încă indisponibil (o protecție pe care Rediacc nu o oferă deocamdată, cum ar fi o listă de IP-uri permise sau un export de audit) sau nu se aplică (un rând despre spațiul de configurații într-o organizație fără spațiu de configurații, ori izolarea echipelor într-o organizație care nu a trecut niciodată la ea, deoarece trecerea nu este disponibilă în această versiune). [Autentificarea unică](/ro/docs/single-sign-on), SCIM și domeniile verificate sunt opționale: fiecare este gata odată ce este folosită, nu se aplică înainte și nu schimbă scorul. Scorul este ponderea îndeplinită raportată la ponderea aplicabilă, din 100, pentru rânduri și pentru fiecare setare de nivel; o setare de nivel contează ca îndeplinită la pragul Întărit sau mai strict.

## Modificări reținute

O modificare care relaxează o setare de nivel nu se aplică imediat, indiferent de pagina din care este făcută: setările organizației, setările spațiului de configurații pentru sesiune, aprobare și permisul SSH, Permitere riscantă, comutatorul de reinvitare, înregistrarea politicii sau aplicarea unui nivel. Două feluri de setări fără nivel sunt reținute în același mod: comutatorul împotriva ștergerilor de către AI-urile conectate și limitele privind cine poate accesa aplicațiile. Răspunsul este HTTP 202, cu valorile neschimbate, iar cardul Modificări de securitate în așteptare listează modificarea.

- Un al doilea proprietar sau administrator, altul decât cel care a propus-o, o aprobă cu autentificare cu doi factori și o sesiune cu privilegii ridicate, iar ea se aplică imediat.
- O organizație fără un al doilea proprietar sau administrator o aplică după 24 de ore, dacă un proprietar sau un administrator nu o anulează înainte.
- O modificare reținută expiră după 7 zile și nu aplică nimic.

O înăsprire se aplică imediat. Obligația cheii de acces, cheia de aprobare separată și domeniile de invitare se aplică imediat în ambele sensuri. Propunerea oricărei modificări cere autentificarea cu doi factori a celui care o propune.

## Alerte de abatere

Când o relaxare se aplică sau eticheta trece la Personalizat, un eveniment `org.security.posture_drift` consemnează eticheta veche și cea nouă, setările, cel care a făcut modificarea și cel care a aprobat-o. Fiecare proprietar primește o notificare, iar fiecare proprietar și contactul de securitate primesc un e-mail. Alerta este obligatorie: nicio preferință de notificare nu o dezactivează.

## Export de conformitate

Cardul Export de conformitate descarcă un fișier JSON sau CSV pentru proprietari și administratori: câte un rând pentru fiecare setare, cu valoarea actuală, valoarea la fiecare nivel, eticheta și nivelul îndeplinit, controalele SOC 2 și ISO 27001 și ultima modificare cu autorul și cel care a aprobat-o, apoi rândurile listei de verificare și scorul. Fiecare descărcare scrie un eveniment `org.security.exported`. Paginile [SOC 2](/ro/docs/legal-soc2) și [ISO 27001](/ro/docs/legal-iso27001) leagă fiecare cheie de export de controalele ei.
