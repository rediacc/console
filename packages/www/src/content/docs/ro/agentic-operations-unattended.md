---
title: Fereastra nesupravegheată și cheia de sistem
description: "Lăsați agentul să lucreze peste noapte când nu este nimeni: o fereastră de 8, 12 sau 24 de ore sau o cheie de sistem, și riscurile fiecăreia."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: ro
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

În mod implicit, pe sistemele unei echipe nu se întâmplă nimic când nu este nimeni de față. Un administrator de echipă îi poate permite agentului să lucreze nesupravegheat într-o fereastră de durată fixă, iar proprietarul organizației poate activa, în schimb, o cheie de sistem, care funcționează cel mult 30 de zile. Ambele se aplică numai remedierilor sigure pentru aplicare automată ([Operațiuni agentice](/ro/docs/agentic-operations#findings)).

## Deschiderea unei ferestre

1. La deblocare, un administrator de echipă bifează **Lăsați agentul să lucreze când nu este nimeni aici**.
2. Alegeți 8, 12 sau 24 de ore.
3. Citiți avertizarea de mai jos și bifați caseta ei. La început este nebifată, iar fereastra se deschide numai după ce o bifați. Acceptarea se înregistrează împreună cu versiunea textului, ora, utilizatorul și organizația. La o versiune nouă a textului, acceptarea se cere din nou înainte de următoarea utilizare.

Cât timp fereastra este deschisă:

- Executantul deschide în memoria sa de lucru sistemele și depozitele aprobate, cheia SSH și setările configurației ([detalii](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Aprobarea stă sigilată pe serverul de conturi până când expiră.
- Rulează verificările la intervalul stabilit pentru echipă și aplică numai remedierile sigure pentru aplicare automată.
- Orice altă remediere și orice alegere care ar putea duce la pierderi de date așteaptă ca fișă cu o întrebare în chatul automatizat, iar administratorii echipei primesc o notificare și o alertă.
- Executantul raportează la fiecare 2 minute. O fereastră fără niciun semnal timp de 10 minute este marcată ca oprită, se deschide o constatare de tip agent oprit, iar administratorul care a deschis fereastra și administratorii echipei sunt alertați.

## Sfârșitul ferestrei

Executantul nu mai începe nicio lucrare nouă și îi cere administratorului care a deschis fereastra să aleagă una dintre două variante. **Continuare până la finalizarea sarcinii curente (cel mult 2 ore)** lasă sarcina în curs să continue până când este gata, cel târziu până la expirarea aprobării, apoi elimină containerul. **Eliminare imediată a containerului** îl elimină pe loc. Când lucrul s-a încheiat, executantul elimină părțile deschise ale configurației. Istoricul de chat al agentului se păstrează.

## Riscuri

Cât timp nu supraveghează nimeni, agentul poate opri un serviciu, poate șterge date pe care o remediere le atinge sau poate aplica o modificare greșită. Rediacc folosește AI, iar AI poate face greșeli. Termenii Rediacc se aplică la tot ce face agentul într-o fereastră.

Pașii care duc la pierderi de date nu sunt acoperiți niciodată de o fereastră, de o permisiune prealabilă sau de o autorizație. Fiecare cere propria confirmare atunci când rulează. Modul rămâne oprit pentru toate instalările până când Rediacc marchează textul de consimțământ în vigoare ca verificat, iar până atunci opțiunea este dezactivată, cu acest motiv afișat.

## Cheia de sistem

Proprietarul organizației poate activa o cheie pe care o păstrează un sistem, pentru verificări nesupravegheate fără fereastră. Ea deschide sistemele și depozitele aprobate, cheia SSH și setările configurației și nu conține cheia organizației. Are aceeași limită la remedieri sigure pentru aplicare automată și aceeași condiție de verificare a textului.

Textul de avertizare este mai strict: până când este revocată sau expiră (după cel mult 30 de zile), cheia de pe sistem poate deschide sistemele și depozitele aprobate, cu secretele lor. Acceptarea se înregistrează separat, iar cheia apare în listă cu un buton **Revocare**. O cheie furată este o breșă de securitate, iar proprietarul este informat prin notificarea privind breșa. Activați-o numai pe un sistem de încredere din punct de vedere fizic și administrativ.

## Pagini conexe

- [Operațiuni agentice](/ro/docs/agentic-operations)
- [Avize de securitate](/ro/docs/security-advisories)
- [Modelul de securitate](/ro/docs/security-model)
