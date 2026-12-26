---
title: "Notificări în portal și prin e-mail"
description: "Pagina Notificări pentru alertele de licență, backup și cont și pagina Preferințe de notificare, care stabilește ce e-mailuri trimite portalul."
category: Guides
tags:
  - account
subcategory: account
order: 14
language: ro
sourceHash: "bb35d442e0f794b3"
---

# Notificări în portal și prin e-mail

Portalul raportează evenimentele în două locuri. Notificări este lista din portal cu alertele de licență, backup și cont. Pagina Preferințe de notificare stabilește care dintre aceste evenimente ajung și pe e-mail.

## Notificări

Pagina Notificări de la **/account/notices** vă arată ce necesită atenție fără să așteptați un e-mail: o licență aproape de termenul de reîmprospătare, un backup eșuat, un certificat care urmează să expire. Notificările se păstrează 180 de zile. Clopoțelul din antetul portalului arată numărul celor necitite și le deschide pe cele mai recente, iar **Vedeți toate** duce la pagina completă.

Acțiuni principale:

- **Marcare citit** marchează o singură notificare ca citită. **Marcare toate citite**, de la clopoțel, le marchează pe toate.
- **Eliminare** scoate o notificare din listă.
- **Afișare detalii** extinde o notificare care grupează mai multe depozite sau licențe. Numele depozitelor apar după ce stocarea configurațiilor este deblocată, iar până atunci fiecare element afișează primele 8 caractere din GUID.
- **Deschidere cronologie** apare pe o notificare de anomalie din analiza criminalistică și duce la cronologia depozitului afectat.
- **Următorul** merge mai departe în istoric.

O notificare de licență listează fiecare licență cu termenul de reîmprospătare și data de expirare definitivă. `rdc plan status` arată comanda exactă care o reînnoiește pe fiecare. O licență al cărei depozit nu mai există se elimină cu `rdc plan retire <guid>` sau cu Eliminare pe pagina Plan.

### Ferestre pop-up

O notificare nouă apare și ca fereastră pop-up în dreapta jos a portalului, într-o singură filă a browserului. Notificările care existau înainte de prima vizită într-un browser nu apar ca ferestre pop-up.

- **Marcare ca citit** marchează notificarea și reduce numărul de pe clopoțel.
- **Închidere** ascunde fereastra și lasă notificarea necitită.
- Ferestrele de informare și de avertizare se ascund după 10 secunde, cu pauză cât timp cursorul sau focalizarea este pe ele. Ferestrele critice rămân până acționați.
- Se afișează cel mult trei simultan, iar un `+N more` deschide clopoțelul.

Comutatorul **Afișează notificările noi ca ferestre pop-up** din secțiunea **În portal** de pe pagina Preferințe de notificare dezactivează ferestrele pop-up. Clopoțelul rămâne neschimbat.

## Preferințe de notificare

Pagina Preferințe de notificare de la **/account/notifications** vă permite să alegeți ce e-mailuri trimite portalul. Preferințele sunt separate pentru fiecare membru, iar fiecare comutator se aplică imediat.

Pagina are trei grupuri:

- **Securitate.** Modificările de parolă, de e-mail și de autentificare cu doi factori se trimit întotdeauna și au eticheta Obligatoriu. Conectările de pe dispozitive noi, aprobările de dispozitive CLI, crearea de tokenuri API, blocările după conectări eșuate și sesiunile revocate pot fi dezactivate.
- **Organizație și produs.** Invitații acceptate, modificări de rol și de echipă, mementouri pentru reîmprospătarea și expirarea depozitelor, mementouri pentru reînnoirea licențelor, starea backupurilor, expirarea certificatelor, a licențelor de test și a certificatelor de delegare, avertismente de anomalie din analiza criminalistică. Un eveniment se trimite doar când rolul membrului îl face relevant.
- **Newsletter.** Abonare sau Dezabonare controlează e-mailurile cu noutăți despre produs și newsletterul, independent de e-mailurile de cont de mai sus.
