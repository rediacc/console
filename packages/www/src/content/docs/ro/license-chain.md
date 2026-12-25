---
title: "Lanțul de licențe și delegarea"
description: "Cum face Rediacc ca orice alterare a emiterii licențelor să fie detectabilă și cum funcționează semnarea delegată în implementările on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: ro
sourceHash: "b022967ff67ec012"
---

# Lanțul de licențe și delegarea

Fiecare licență emisă de un server de conturi este înscrisă într-un registru la care se poate doar adăuga, iar fiecare intrare este legată criptografic de cea dinaintea ei. Alterarea, refolosirea și partajarea licențelor devin detectabile chiar pe sistem. Implementările on-premise extind acest mecanism cu un certificat de delegare, care îi permite unui server local să semneze licențe în limitele unui abonament.

## Împotriva a ce protejează lanțul

- **Intrări sărite sau reordonate.** Numerele de secvență cresc mereu în cadrul fiecărui abonament.
- **Istoric modificat.** Fiecare intrare se leagă de toate intrările dinaintea ei, așa că modificarea unei licențe vechi le invalidează pe toate cele care urmează.
- **Revenirea serverului la o stare anterioară.** Agentul Rediacc de pe fiecare server ține minte cea mai mare secvență pe care a văzut-o pentru fiecare depozit, așa că un server care se întoarce în timp este respins.

Un sistem respinge o licență care nu trece una dintre aceste verificări și raportează motivul. Revalidarea licenței deja instalate este acceptată, așa că depozitele pornesc normal de fiecare dată.

## Ce verifică un sistem

| Verificare | Un eșec înseamnă |
|---|---|
| Semnătura este validă | Licența a fost falsificată sau modificată |
| Secvența nu este mai mică decât ultima văzută | Serverul a readus lanțul la o stare anterioară |
| O secvență repetată poartă același hash al lanțului | Un lanț ramificat a refolosit un număr |
| Hashul lanțului corespunde conținutului licenței | O intrare din lanț a fost modificată |

Numai operațiunile care validează la nivelul complet citesc sau actualizează starea înregistrată a lanțului. Pornirea unui depozit nu o schimbă niciodată. Consultați [De ce are nevoie fiecare operațiune](/ro/docs/subscription-licensing-operations).

## Cum se emite și se reînnoiește o licență

Stația de lucru cere o licență cât timp este autentificată, iar serverul o semnează cu următorul număr de secvență. Reînnoirea pornește de pe sistem, care nu deține datele de autentificare ale contului: licența instalată este ea însăși dovada dreptului. O reînnoire păstrează identitatea depozitului și primește ferestre noi de valabilitate. O reînnoire nu este refuzată niciodată din cauza numărului de sisteme, pe când o licență nouă poate fi. Consultați [Reînnoirea licențelor pe sisteme](/ro/docs/subscription-licensing-renewal).

O reînnoire poate fi refuzată cu unul dintre aceste coduri. Un refuz lasă neatinsă licența instalată.

| Cod | Semnificație |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Semnătura sau hashul lanțului nu corespunde înregistrării de pe server |
| `INVALID_LICENSE_PAYLOAD` | Licența are un format incorect |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Certificatul de delegare atașat nu a trecut verificarea, a expirat sau a fost revocat |
| `LICENSE_IDENTITY_MISMATCH` | Sistemul nu este cel licențiat și perioada de grație de 40 de zile a trecut |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Abonamentul necesită atenție |
| `MACHINE_REMOVED` | Sistemul a fost eliminat din cont. Consultați [De ce este refuzată o reînnoire](/ro/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Depozitul aparține altui abonament |
| `LICENSE_RENEWAL_FAILED` | Orice alt eșec |

## Delegarea pentru on-premise
Un server on-premise semnează licențele cu propria cheie, autorizată de un certificat de delegare de la serverul de conturi din amonte. Agentul Rediacc verifică ambele niveluri: certificatul față de Rediacc, apoi licența față de certificat. Un sistem respinge o licență care depășește planul, dimensiunea depozitului sau totalul de emiteri din certificat ori care este folosită după expirarea certificatului. Serverul on-premise numără el însuși sistemele și emiterile lunare. Fiecare abonament are un singur certificat activ, iar clienții îl gestionează în portal la **/account/delegation-certs**.

Valabilitatea, valorile implicite ale planului, impunerea unui singur certificat activ și fluxul din portal sunt descrise în [Certificate de delegare](/ro/docs/license-chain-delegation). Reînnoirea offline, detectarea ramificărilor și auditul sunt descrise în [Reînnoire și audit în medii izolate de rețea](/ro/docs/license-chain-air-gapped).

## Pagini conexe

- [Certificate de delegare](/ro/docs/license-chain-delegation)
- [Reînnoire și audit în medii izolate de rețea](/ro/docs/license-chain-air-gapped)
- [Instalare on-premise](/ro/docs/on-premise)
- [Abonament și licențiere](/ro/docs/subscription-licensing)
- [Canale de lansare](/ro/docs/release-channels)
