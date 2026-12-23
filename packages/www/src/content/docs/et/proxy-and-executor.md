---
title: Proxy ja käitaja
description: Kuidas brauseri ja õhukese kliendi käsud töötavad käsuteenuse kaudu, mis tõestab oma identiteeti ja näeb ainult seda, mida iga käsk vajab
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: et
sourceHash: "4fcfedce94f27ac6"
sourceCommit: "a084c802ff374ed7b66ac79a1a6bf0f82657d717"
---

# Proxy ja käitaja

Vaikimisi töötab `rdc` operaatori masinas oma konfiguratsiooni ja SSH-võtmetega ning ühendub serveritega otse. Proksimudel jagab selle kaheks: õhuke klient ja **käsuteenus** (käitaja), mis töö teeb. [Veebikonsooli](/et/docs/web-console) nupp Run ja CLI lipp `--proxy` on mõlemad õhukesed kliendid ning räägivad sama protokolli.

## Käsu kavatsus

Õhuke klient saadab käsu identifikaatori (selle tee CLI lepingus, näiteks `repo up`) ja selle parameetrid. Käsuteenus lahendab käsu samas lepingus ja käivitab selle oma SSH-ühenduse kaudu. Väljund voogedastatakse kliendile tagasi.

Käsuteenus on CLI, mis on käivitatud serverina käsuga `rdc serve`, ühes kahest paigutusest:

- **`--mode daemon`** töötab hostil, mida organisatsioon kontrollib, ja registreerub nagu iga CLI (vt [Registreerimine ja sünkroonimine](/et/docs/config-storage-sync)). SSH ei lahku kunagi organisatsiooni võrgust ja ükski Rediacci süsteem ei näe saladust. See vajab, et `REDIACC_TOKEN` oleks kontotunnus skoopidega `proxy:exec` ja `audit:write`, mille on loonud omanik või administraator, ja kuulab aadressil `127.0.0.1`, kui `--host` ei ütle teisiti. Mitte-loopback-aadress lükatakse tagasi, kui `--tls-cert` ja `--tls-key` pole antud. Sel juhul teenindab daemon HTTPS-i, nii et kandjatunnused ei liigu kunagi võrgus avatekstina.
- **`--mode container`** töötab organisatsioonivõtmega konteineris, mida hostitakse regiooni kaupa. See ei hoia konfiguratsiooni võtit ja saab ainult seda, mida iga käsk vajab.

## Hostitud seansid

Hostitud käsuteenus ei saa kunagi organisatsiooni võtit.

1. **Tõestatud identiteet.** Teenus allkirjastab oma seansipakkumise ja brauser või CLI kontrollib allkirja kliendisse sisseehitatud võtmete vastu. Ümber kirjutatud pakkumine ei läbi kontrolli ja sellele ei saadeta midagi.
2. **Seotud seanss.** Ühe seansi, organisatsiooni ja sihtmärgi jaoks saadetud materjal ei ava teises.
3. **Käsupõhine materjal.** Iga käsu jaoks saadab klient käsu, selle kinnituse ja ainult vajalikud saladused, näiteks sihtmasina aadressi ja SSH-võtme. Teenus loobub neist käsu lõppedes.
4. **Pitseeritud väljund.** Väljund naaseb krüptituna, seega kannavad kontoserver ja serv ainult šifritesti.
5. **Piirangud.** Seanss lõpeb 30 minuti jõudeoleku järel, kõige rohkem 8 tunni järel ja siis, kui konfiguratsioon brauseris lukustub.

Seanss kuulub ühele loale ja ühele tiimile. Kahes tiimis olev kasutaja saab kaks seanssi kahe seadistusega ning ühe tiimi seadistust ei anta kunagi teisele. Luba kehtib 30 minutit alates viimasest kasutusest. Kui käitaja enam seanssi ei tunne (`EXECUTOR_SESSION_UNKNOWN`, näiteks pärast taaskäivitust), avab CLI uue ja kordab käsku ühe korra.

Ohtlikud käsud kannavad liikme kinnitusvõtmega täpselt selle käsu jaoks allkirjastatud kinnitust ja teenus käivitab iga kinnituse ühe korra. Järelevalveta töö, näiteks ajastatud rutiinid ja agendiload, saab ainult sellele heaks kiidetud masinad ja hoidlad. Konfiguratsioonis olevad hostikohalikud käitusandmed ei jõua kunagi teenuseni.

## Seadistuse muudatused

Käsk, mis muudab seadistust, näiteks `repo create`, `repo fork` või `repo delete`, salvestab muudatuse seadistuste hoidlasse enne, kui masinat puudutab. Hostitud teenus saadab selle loa enda kirjutusõigusega ja ulatuses, mida liikme tiim tohib muuta, ning samaaegne muudatus teisest seadmest ühendatakse ja proovitakse uuesti. Kui muudatust ei saa salvestada, peatub käsk enne igasugust tööd masinatega ja teatab `CONFIG_WRITE_UNAVAILABLE` või `CONFIG_WRITE_FAILED`, nii et ühtegi köidet ega forki pole ilma seadistuse kirjeta. Ajalõpp või katkenud voog ei eemalda kunagi hoidla kirjet, mille töö võib veel käia. Muutev käsk lõpeb veaga `AUDIT_UNAVAILABLE` ka siis, kui selle auditisündmust ei saa kohale toimetada.

## Mis saab proksi kaudu käivituda

Iga leping käsk kannab lippu `proxyCapable` ja käsuteenus jõustab seda olenemata sellest, mida klient saadab.

| Käsu liik | Proksiga ühilduv |
|---|:---:|
| Masinatasand, mitteinteraktiivne (juurutamine, varukoopia, olek, logid) | Jah |
| Konfiguratsioonitasand (veebikonsool marsruudib need oma konfiguratsiooniredaktorisse) | Ei |
| Interaktiivne (terminalid, VS Code'i seansid) | Ei, TTY-d pole |
| Kliendipoolsed ülekanded, näiteks `rdc repo sync` | Ei, käitajal pole ligipääsu kliendi failidele |

Veebikonsool loeb sama lippu, et otsustada, kas käsk saab nupu Run.

## Tuntud masinad ja ligipääs

Käsuteenus keeldub masinast, millel pole salvestatud hostiidentiteeti (`SSH_HOST_KEY_UNPINNED`). Salvesta see üks kord käsuga `rdc machine scan-keys <machine>` või kinnita sõrmejälg veebikonsoolis. Masinapääsmed, lähteaadressi piirangud ja nende vead on lehel [Ligipääs ja masinapääsmed](/et/docs/proxy-and-executor-access).

## Tööd

Iga masinatasandi käsk töötab masinas tööna, seega katkenud ühendus ei peata tööd kunagi. Lühikesed tööd tagastavad oma tulemuse samas päringus ja pikemad tagastavad töö ID, mida küsida või oodata. Vaata [Tööd, piletid ja päringud](/et/docs/proxy-and-executor-jobs).

## Seotud

- [Veebikonsool](/et/docs/web-console)
- [Konfiguratsioonisalv](/et/docs/config-storage)
- [Turvamudel](/et/docs/security-model)
