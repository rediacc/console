---
title: "Regiunile de date"
description: "Unde sunt stocate datele contului, ce este garantat în fiecare regiune și cum funcționează rezidența regională a datelor."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: ro
sourceHash: "5f34880b7a0065fa"
---

# Regiunile de date

Un cont este creat într-o regiune de date, iar datele lui sunt păstrate în stocarea acelei regiuni. Alegerea este permanentă: un cont nu poate fi mutat în altă regiune și nu există o cale de migrare. Regiunea ar trebui aleasă după locul în care datele trebuie să se afle din punct de vedere legal, nu după locul în care se află serverele astăzi.

## Regiuni

| Regiune | Domeniu | Locație |
|---|---|---|
| Europa (UE) | `eu.rediacc.cloud` | Uniunea Europeană |
| Statele Unite (SUA) | `us.rediacc.cloud` | Estul Americii de Nord |
| Asia-Pacific | `asia.rediacc.cloud` | Asia-Pacific |

Locația este o regiune Cloudflare, nu orașul unui centru de date, iar Cloudflare, o companie din SUA, nu promite un anumit oraș.

Produsul rulează pe domeniile `rediacc.cloud`. Documentația și site-ul de prezentare se află pe `www.rediacc.com`, al cărui selector de regiune propune, la crearea contului, o regiune în funcție de locația vizitatorului, iar la conectare redirecționează către regiunea contului după o scurtă numărătoare inversă care poate fi anulată. Companiile cu implementare proprie folosesc opțiunea „Client Enterprise?” a selectorului. Pentru găsirea regiunii se trimite numai domeniul adresei de e-mail, iar adresa este folosită doar pentru a precompleta pagina de conectare.

## Ce rămâne în regiune

- **Datele contului:** e-mail, nume, organizație, apartenența la echipe, numele sistemelor și jurnalul de audit. Pot fi citite la Cloudflare.
- **Evidențele de facturare și abonament:** planul, activările și licențele emise.
- **Configurațiile criptate:** criptate pe partea de client, ilizibile pentru server.
- **Backupurile găzduite:** criptate înainte de încărcare cu chei deținute de client.
- **E-mailurile tranzacționale:** resetări de parolă, linkuri de conectare și notificări, trimise de la un endpoint regional. Asia-Pacific folosește endpointul din UE.

## Ce este global

- **Artefactele de lansare ale CLI:** fișiere binare publice pe un CDN global.
- **Site-ul de prezentare și documentația:** servite în toată lumea din locații edge.

## Infrastructura pe regiuni

| Componentă | UE | SUA | Asia-Pacific |
|---|---|---|---|
| Bază de date | Indicație: Europa de Est | Indicație: estul Americii de Nord | Indicație: Asia-Pacific |
| Stocare pentru configurații, backupuri și audit | Jurisdicție UE (garantată) | Fără jurisdicție (în limita posibilităților) | Fără jurisdicție (în limita posibilităților) |
| E-mail | Frankfurt | Virginia | Frankfurt |

În regiunea UE, stocarea configurațiilor, a backupurilor și a jurnalului de audit este supusă unei jurisdicții garantate, pe care Cloudflare o impune ca restricție strictă. Amplasarea bazei de date și stocarea din SUA și Asia-Pacific folosesc indicații de locație, respectate în limita posibilităților. Cloudflare nu garantează că rulează în regiunea indicată.

Cloudflare rămâne o companie din SUA, supusă legislației SUA. Orice plan cu cont poate rula și serviciul de conturi pe propriul server: consultați [Instalare on-premise](/ro/docs/on-premise).

Fiecare regiune are propria bază de date și propria stocare și nu se fac interogări între regiuni. Trei fluxuri de date traversează regiunile. E-mailurile pentru Asia-Pacific pleacă de la endpointul din UE. Telemetria din toate regiunile ajunge la un singur endpoint din UE. Dacă o organizație a acceptat textul privind Rediacc AI, chaturile ei trec prin rețeaua mondială a Cloudflare către Anthropic. Anthropic le poate prelucra în Statele Unite, Europa, Asia și Australia și stochează date în Statele Unite. Detaliile sunt în [Acordul de prelucrare a datelor](/ro/data-processing-agreement).

## Criptarea configurației

Configurațiile sunt criptate pe partea de client înainte de încărcare, deci serverul deține numai text cifrat. O singură cheie a organizației criptează toate configurațiile, iar fiecare membru o deschide cu o cheie de acces sau cu un cod de recuperare. Serverul nu deține niciodată această cheie. Consultați [Stocarea configurațiilor](/ro/docs/config-storage).

## Pentru verificarea conformității

- Un cont de utilizator există într-o singură regiune.
- Fiecare regiune are propria bază de date și propriul bucket de stocare.
- Rediacc stochează cheia organizației numai în formă sigilată și nu o poate deschide. Serviciul de comenzi găzduit primește cheile părților de configurație pe care le deschide ([ce părți și pentru cât timp](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Pagini conexe

- [Conformitatea cu GDPR](/ro/docs/legal-gdpr)
- [Suveranitatea datelor](/ro/docs/legal-data-sovereignty)
- [Stocarea configurațiilor](/ro/docs/config-storage)
- [Gestionarea contului](/ro/docs/account-management)
