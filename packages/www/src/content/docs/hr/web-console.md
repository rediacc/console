---
title: "Web-konzola"
description: "Pokrenite cijeli rdc CLI iz preglednika uz obrasce, birače resursa, odobrenja i povijest pokretanja"
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: hr
sourceHash: "ce58fbd1a08359b1"
---

# Web-konzola

Web-konzola je sučelje u pregledniku za `rdc` CLI na `/account/console`. Stvara se iz CLI ugovora, pa svaka naredba ima obrazac s provjerom unosa i izbornicima resursa, a nove se naredbe pojavljuju automatski. Svaka naredba koja se može [pokrenuti preko proxyja](/hr/docs/proxy-and-executor#what-can-run-through-a-proxy) ima i gumb Pokreni.

Konzola je plaćena značajka, skrivena u paketu Free i ograničena ulogama, pa administrator organizacije određuje tko je vidi.

## Otključavanje konfiguracije

Konzola čita strojeve, repozitorije i druge resurse iz šifriranog [spremišta konfiguracija](/hr/docs/config-storage) i dešifrira ih u pregledniku.

- **Zaključano:** možete pregledavati katalog naredbi i sve obrasce.
- **Otključano:** naredbe se izvode, a birači se popunjavaju iz konfiguracije. Otključajte ključem za otključavanje ili kodom za oporavak.

Jedno otključavanje vrijedi za sve otvorene kartice, a ponovno učitavanje ostaje otključano. Tajne su prikrivene, a otkriva se po jedna vrijednost na 2 minute. Konfiguracija se zaključava na zahtjev, pri odjavi ili nakon vremena neaktivnosti koje član odabere (od 5 minuta do 4 sata, zadano 30 minuta), uz gornju granicu koju određuje organizacija. Kad tim ima više konfiguracija, konzola otvara zadanu konfiguraciju tima. Pogledajte [Konfiguracije po timu](/hr/docs/config-storage#configs-per-team).

## Pokretanje naredbe

1. Pronađite naredbu u katalogu ili u paleti naredbi (Cmd-K ili Ctrl-K).
2. Ispunite obrazac. Birači nude strojeve, repozitorije, spremišta podataka, pohrane, klastere, pružatelje usluga u oblaku i strategije sigurnosnog kopiranja, a prihvaća se i ručno upisana vrijednost.
3. Kliknite **Pokreni**. Naredba i ključevi onih dijelova konfiguracije koje usluga za nju otvara putuju šifrirani do usluge naredbi, a ispis se vraća u hodu. Pogledajte [što hostirana usluga naredbi otvara i na koliko dugo](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Kopirajte istovjetnu CLI naredbu prikazanu na obrascu u terminal ili skriptu.

Birači filtriraju jedni prema drugima: odabir stroja sužava birač repozitorija na taj stroj, a alat za sastavljanje referenci slaže `name:tag@machine`. Neki birači izvode naredbu uživo, na primjer za popis spremnika na stroju.

Mnoge naredbe koje mijenjaju konfiguraciju, poput `config set` ili `machine add`, također se izvode na usluzi naredbi. Usluga vraća promjenu, a preglednik je provjerava i sprema. Naredbe koje se ondje ne mogu izvoditi, poput `config edit`, idu u uređivač konfiguracije u konzoli, gdje se promjena šifrira i šalje. Koje se naredbe izvode na daljinu, pogledajte na stranici [Proxy i izvršitelj](/hr/docs/proxy-and-executor).

## Odobrenja

Opasna naredba mijenja ili briše podatke na stroju ili u repozitoriju i treba odobrenje.

- **Sigurni način (zadano).** Konzola prikazuje cijelu naredbu i traži jedan dodir ključa za odobravanje, koji vrijedi jednom za tu naredbu.
- **Opasno dopusti.** Kad ga organizacija omogući, član ga uključuje na vrijeme od 15 minuta do 8 sati. Traka prikazuje vrijeme završetka, a završava i ranije kad se konfiguracija zaključa.
- **Nije obuhvaćeno.** Grand repozitoriji i brisanja cijelih repozitorija traže odobrenje i kada je „Opasno dopusti” uključeno, a „Opasno dopusti” ne obuhvaća naredbe koje predloži AI. AI prije nekih koraka pita člana, a drugi se koraci mogu izvršiti bez pitanja.

Prema zadanim postavkama odobrava i pristupni ključ za otključavanje. Pogledajte [Ključeve za otključavanje i ključeve za odobravanje](/hr/docs/config-storage#unlock-keys-and-approval-keys).

## Dodavanje stroja

Usluga naredbi povezuje se samo sa strojevima sa zabilježenim identitetom poslužitelja. Za novi stroj konzola prikazuje otisak, a administrator ga jednom potvrđuje. Promijenjeni ključ poslužitelja odbija se dok administrator ne potvrdi novi.

## Kretanje po konzoli

- **Stranice resursa** prikazuju strojeve, repozitorije i poslove, s pridruženim naredbama kao radnjama.
- **Povijest pokretanja** čuva ranija pokretanja po sesiji, za pregled ispisa i ponovno pokretanje s istim parametrima.

## Povezano

- [Pohrana konfiguracija](/hr/docs/config-storage)
- [Proxy i izvršitelj](/hr/docs/proxy-and-executor)
- [Sigurnosni model](/hr/docs/security-model)
