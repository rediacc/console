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
sourceHash: "e6ce3d4fb23bbd02"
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
3. Kliknite **Pokreni**. Kad naredba najprije pita, pitanje stoji na stranici ispod obrasca ([Odobrenja](#approvals)). Naredba i ključevi onih dijelova konfiguracije koje usluga za nju otvara putuju šifrirani do usluge naredbi, a ispis se vraća u hodu. Pogledajte [što hostirana usluga naredbi otvara i na koliko dugo](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Kopirajte istovjetnu CLI naredbu prikazanu na obrascu u terminal ili skriptu.

Pokretanje se prikazuje kao kartica, s koracima i rezultatom pod **Pokretanje** i ispisanim tekstom pod **Ispis**. Duga naredba nastavlja se u pozadini i stranicu možete napustiti. Ako se konfiguracija u međuvremenu zaključa, kartica traži otključavanje i zatim nastavlja.

Birači filtriraju jedni prema drugima: odabir stroja sužava birač repozitorija na taj stroj, a alat za sastavljanje referenci slaže `name:tag@machine`. Neki birači izvode naredbu uživo, na primjer za popis spremnika na stroju.

Mnoge naredbe koje mijenjaju konfiguraciju, poput `config set` ili `machine add`, također se izvode na usluzi naredbi. Usluga vraća promjenu, a preglednik je provjerava i sprema. Naredbe koje se ondje ne mogu izvoditi, poput `config edit`, idu u uređivač konfiguracije u konzoli, gdje se promjena šifrira i šalje. Koje se naredbe izvode na daljinu, pogledajte na stranici [Proxy i izvršitelj](/hr/docs/proxy-and-executor).

## Upisivanje naredbe

Tekstno polje asistenta prima i naredbe, na svojoj stranici i na ploči pokraj svake druge stranice. Redak koji počinje s `rdc` izvršava se izravno i nijedan se model ne pita. Upisivanjem `/` otvara se izbornik s naredbama i receptima. Pogledajte [Naredbe u tekstnom polju](/hr/docs/ai-console#commands-in-the-text-box).

## Recepti

Recept vodi kroz zadatak jednim po jednim pitanjem, na primjer prvi poslužitelj, kopija aplikacije ili sigurnosna kopija s provjerom. Recepti se nalaze iznad popisa svih naredbi, pod **Započnite**, u praznom razgovoru i u izborniku iza `/`.

1. Odaberite recept. Kartica kaže što radi, koje naredbe ovdje izvršava i što ostaje nakon toga.
2. Na svako pitanje odgovorite s **Da** ili **Ne sada**. Pita se samo za ono što na ovom sustavu nedostaje, a svaka naredba traži odobrenja koja joj uvijek trebaju.
3. Na kraju recept nudi brisanje onoga što je stvorio ili zadržavanje.

Recept se nastavlja kad se otvori druga stranica. **Ne sada** ga završava i navodi što je do tada stvoreno.

## Odobrenja

Opasna naredba mijenja ili briše podatke na stroju ili u repozitoriju i treba odobrenje.

- **Sigurni način (zadano).** Konzola prikazuje cijelu naredbu i traži jedan dodir ključa za odobravanje, koji vrijedi jednom za tu naredbu. Naredba koja nešto uništava traži i ime svojeg cilja, upisano rukom.
- **Opasno dopusti.** Kad ga organizacija omogući, član ga uključuje na vrijeme od 15 minuta do 8 sati. Traka prikazuje vrijeme završetka, a završava i ranije kad se konfiguracija zaključa.
- **Nije obuhvaćeno.** Grand repozitoriji i brisanja cijelih repozitorija traže odobrenje i kada je „Opasno dopusti” uključeno, a „Opasno dopusti” ne obuhvaća naredbe koje predloži AI. AI prije nekih koraka pita člana, a drugi se koraci mogu izvršiti bez pitanja.

Prema zadanim postavkama odobrava i pristupni ključ za otključavanje. Pogledajte [Ključeve za otključavanje i ključeve za odobravanje](/hr/docs/config-storage#unlock-keys-and-approval-keys).

## Dodavanje stroja

Usluga naredbi povezuje se samo sa strojevima sa zabilježenim identitetom poslužitelja. Za novi stroj konzola prikazuje otisak, a administrator ga jednom potvrđuje. Promijenjeni ključ poslužitelja odbija se dok administrator ne potvrdi novi.

## Kretanje po konzoli

- **Naredbe** u izborniku sadrže recepte, po jednu pločicu za svaku vrstu resursa i sve naredbe.
- **Stranice resursa** prikazuju strojeve, repozitorije i poslove, s pridruženim naredbama kao radnjama.
- **[Pokretanja](/hr/docs/portal-runs)** čuvaju naredbe iz zadnjih 30 dana, za pregled rezultata i ponovno pokretanje naredbe.

## Povezano

- [Pohrana konfiguracija](/hr/docs/config-storage)
- [Proxy i izvršitelj](/hr/docs/proxy-and-executor)
- [Sigurnosni model](/hr/docs/security-model)
