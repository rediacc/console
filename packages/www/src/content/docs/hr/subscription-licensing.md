---
title: "Pretplata i licenciranje"
description: "Kako su povezani paketi, strojevi i licence repozitorija te kako provjeriti i osvježiti licenciranje iz CLI-ja."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: hr
sourceHash: "bbce4734116655b2"
---

# Pretplata i licenciranje

Licenciranje određuje koliko strojeva pretplata pokriva i smije li se repozitorij stvoriti, povećati ili sigurnosno kopirati. Pritom zajedno rade tri dijela. Poslužitelj korisničkih računa potpisuje licence i prati potrošnju. `rdc` na radnoj stanici traži licence i instalira ih na strojeve preko SSH-a. Rediacc agent na svakom stroju provjerava instaliranu licencu lokalno, bez pozivanja poslužitelja korisničkih računa.

## Dvije vrste ograničenja

- **Licence** pokrivaju strojeve: svaka licenca pokriva najviše 5 strojeva istodobno. Novi je stroj prvih 7 dana besplatan. Pogledajte [Strojevi i klasteri](/hr/docs/subscription-licensing-slots).
- **Licence repozitorija** potpisane su datoteke koje ovlašćuju jedan repozitorij na jednom stroju. Sadrže ograničenja paketa i datum isteka. Pogledajte [Što je potrebno za svaku operaciju](/hr/docs/subscription-licensing-operations).

Ograničenja paketa dolaze iz jedne tablice u zajedničkom kodu, a test osigurava da ćelije o licencama i timu na [stranici s cijenama](/hr/pricing) odgovaraju istoj tablici. Enterprise prodaje certificirani partner u državi kupca ili izravno Rediacc.

| Paket | Licence | Strojevi | Veličina repozitorija (GB) | Postavljanja mjesečno | Korisnici | Repozitoriji | CPU-i po stroju |
|---|---|---|---|---|---|---|---|
| Besplatna licenca | 1 | Bilo koji broj | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 do {{limit:PROFESSIONAL.floatingMax}} | 5 po licenci | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} po licenci | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 do {{limit:BUSINESS.floatingMax}} | 5 po licenci | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} po licenci | Bez ograničenja | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | od {{limit:ENTERPRISE.floatingMin}} | 5 po licenci | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} po licenci | Bez ograničenja | Bez ograničenja | Bez ograničenja |

Veličina repozitorija i broj postavljanja mjesečno za Enterprise zadane su vrijednosti koje Enterprise ponuda može povećati. Cijene su na [stranici s cijenama](/hr/pricing).

## Kako se licencira naredba za repozitorij

1. Prijavite se s `rdc auth login`.
2. Pokrenite naredbu za repozitorij, primjerice `rdc repo create` ili `rdc repo up`.
3. Ako potrebna licenca nedostaje ili je istekla, `rdc` traži novu od poslužitelja korisničkih računa.
4. `rdc` zapisuje potpisanu licencu na stroj, koji je lokalno provjerava prije nego što se operacija nastavi.

Prva licencirana operacija koja ne pronađe licencu u interaktivnom terminalu pokreće postupak autorizacije: CLI ispisuje URL, pokušava otvoriti preglednik i nakon odobrenja jednom ponavlja pokušaj. Neinteraktivna okruženja nikada ne čekaju preglednik. Umjesto toga potreban im je token s ograničenim opsegom:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Možete i postaviti `REDIACC_TOKEN` i `REDIACC_ACCOUNT_SERVER` u okruženju. Opseg tokena ograničite na operacije koje su automatizaciji potrebne. Podjela između radne stanice i poslužitelja opisana je na stranici [CLI i agent na poslužitelju](/hr/docs/cli-and-server-agent).

<a id="license-check"></a>

## Što šalje provjera licence

`rdc` traži licencu od poslužitelja korisničkih računa kada se aplikacija stvara, kopira, premješta ili obnavlja. Stroj je sam produljuje, otprilike svakih 30 dana, a za kopiju otprilike svaka 4 dana. Licenca bez korisničkog računa obnavlja se svakih 48 sati. Aplikacijama koje rade taj kontakt nikada nije potreban.

| Šalje se | Svrha | Čuva se |
|---|---|---|
| Kod stroja: sažetak (hash) ID-a hardvera, ID-a sustava i adresa mrežnih kartica | Vezati licencu uz stroj i brojati strojeve | 13 mjeseci nakon posljednje upotrebe |
| Broj CPU-ova | Provjeriti veličinu stroja koju paket dopušta | 400 dana |
| ID-ovi aplikacije i njezina izvornika, je li riječ o izvorniku ili kopiji te tražena veličina | Izdati ispravnu licencu | U povijesti licenci 13 mjeseci nakon posljednje licence aplikacije, ili koliko i povijest ako za aplikaciju nije zabilježena organizacija. Ostalo 400 dana |
| ID aplikacije, pohranjen uz organizaciju kojoj pripada | Omogućiti obnovu vlastitih podataka kupca u svako doba i zaštititi od zlouporabe | Dok postoji korisnički račun, a zatim kontrolni zbroj ID-a bez korisničkog računa tijekom 24 mjeseca. Uz besplatnu licencu ID nema krajnjeg datuma: jedna takva licenca po aplikaciji |
| ID pohrane | Vezati licencu uz nju | 400 dana |
| Za aplikacije koje nisu jedan šifrirani disk, primjerice Kubernetes: vrsta, veličina, vrijeme promjene i prava pristupa pohrane. Inače ID šifriranog diska | Uočiti licencu koja se koristi drugdje | Ne čuva se |
| Prijavljeni korisnički račun | Znati tko je tražio | 400 dana |
| Je li riječ o novoj radnji ili obnovi, i koje aplikacije | Obnova nikada ne čeka | Ne čuva se |
| Izvodi li se `rdc` za AI agenta | Stroj se bilježi kao agentov | Koliko i stroj |
| Pri produljenju: trenutačna licenca ili njezini datumi | Dokazati produljenje i preskočiti ono što još nije na redu | Ne čuva se |
| Verzija `rdc` | Odbiti prestare verzije | Ne čuva se. Uz besplatnu licencu 3 godine, zajedno s prihvaćanjem |
| Samo za besplatnu licencu: prihvaćanje Uvjeta korištenja i izjava o zatvorenim državama | Dokaz | Prihvaćanje 3 godine, izjava 5 godina od kraja godine u kojoj je dana |

IP adresa ne pohranjuje se uz licencu. Za besplatnu licencu njezin se sažetak s ključem (keyed hash) čuva 72 sata. Država adrese određuje je li ondje moguća nova licenca. Tu državu čuvamo jednako dugo kao i izjavu. Pogledajte [Zatvorene države](/hr/docs/installation#closed-countries).

Zahtjev za licencu ne sadrži nazive strojeva i aplikacija ni sadržaj datoteka. Odvojeno od toga, `rdc` zapisuje [dnevnik aktivnosti](/hr/docs/account-security-activity) organizacije: nazive stroja i aplikacije, naredbu, njezin rezultat i tekst pogreške, koji se čuvaju tri mjeseca. Uz [vlastiti poslužitelj korisničkih računa](/hr/docs/on-premise) strojevi komuniciraju samo s tim poslužiteljem.

## Kako plaćeni paketi počinju, produljuju se i završavaju

Plaćeni paketi počinju odmah i plaćaju se po računu. Rok plaćanja je 14 dana, a korisnički račun čiji je račun za plaćanje još neplaćen oko 7 dana nakon toga vraća se na paket koji je već bio plaćen, a inače na besplatni paket. Prva licenca tvrtke koja na portalu korisničkog računa naruči godinu, a još nikada nije platila naš račun, počinje s ranijim datumom završetka, koji je naveden na stranici narudžbe. Uplatom dobiva puno trajanje od prvog dana. Nema probnog razdoblja za plaćeni paket. Certificirani Rediacc partner može izdati probnu licencu kupcu koji ozbiljno razmatra Enterprise: do 30 dana na najviše 10 strojeva, jednom po kupcu.

Mjesečni se paket produljuje izdavanjem računa. Račun za sljedeći mjesec stiže 14 dana prije kraja plaćenog mjeseca i dospijeva na njegov posljednji dan. Vlasnici i administratori primaju podsjetnike e-poštom. Od roka plaćanja portal im prikazuje i što je još otvoreno, podatke za bankovni prijenos i dan na koji bi se paket promijenio.

Godišnji paket tvrtke također se produljuje izdavanjem računa. E-poruka 60 dana prije navodi cijenu sljedeće godine. Račun stiže 30 dana prije kraja plaćene godine i dospijeva na njezin posljednji dan. Godišnji paket privatne osobe završava nakon godine dana: e-poruka stiže otprilike mjesec dana prije, a od tada se isti paket može ponovno naručiti bez gubitka plaćenih dana.

Kada se Uvjeti korištenja promijene, plaćeni paket nastavlja se po prihvaćenoj verziji do kraja plaćenog razdoblja. Sljedeće razdoblje naplaćuje se tek kada vlasnik ili administrator prihvati novu verziju.

Na besplatnom paketu (registrirani korisnički račun bez naknade) počinje svaki novi korisnički račun i to je stalna donja razina. Korisnički račun vraća se na njega kada plaćena pretplata završi, otkazom ili zbog neplaćenog računa. Pokrenuti repozitoriji nakon završetka pretplate i dalje rade. Što i kada prestaje, pogledajte na stranici [Što je potrebno za svaku operaciju](/hr/docs/subscription-licensing-operations).

Kanali Edge i Stable imaju isti korisnički račun, pakete i ograničenja. Pogledajte [Kanali izdanja](/hr/docs/release-channels).

## Narudžbe, cijene i PDV

Stranica za narudžbu pita tko naručuje: tvrtka, javno tijelo ili druga organizacija, ili privatna osoba. Iznad gumba za narudžbu prikazuje paket, broj licenci, obračunsko razdoblje, cijenu, PDV i kada se paket produljuje ili završava. Država za izdavanje računa određuje valutu: euri u Europskoj uniji, na Islandu, u Lihtenštajnu, Norveškoj, Švicarskoj, Ujedinjenoj Kraljevini, Andori, Monaku, San Marinu i Vatikanu, a američki dolari svugdje drugdje. Kada država ima više od jedne valute, stranica za narudžbu i izbornik **Lokacija i jezik** nude izbor. Cijena tada dolazi iz cjenika te valute, a PDV se određuje prema državi za izdavanje računa. Plaćeno razdoblje zadržava svoju valutu. Računi se plaćaju bankovnim prijenosom.

| Tko naručuje | Prikazana cijena | PDV na računu |
|---|---|---|
| Tvrtka u drugoj državi EU-a, potvrđen PDV ID broj | Bez PDV-a | Nema, tvrtka ga sama obračunava (prijenos porezne obveze) |
| Tvrtka izvan EU-a | Bez PDV-a | Nema, osim ako zakon države ili savezne države ondje zahtijeva porez; prikazuje se prije narudžbe |
| Svaka druga tvrtka | Bez PDV-a | Dodaje se i prikazuje prije narudžbe |
| Privatna osoba u EU-u | Ukupna cijena s PDV-om | Uključen i prikazan na računu |
| Privatna osoba izvan EU-a | Ukupna cijena | Porez te države, gdje se plaća, prikazan na računu |

Privatni kupci mogu naručiti Professional i Business, mjesečno ili godišnje. Stranica [Gdje je Rediacc dostupan](/hr/availability) za svaku državu pokazuje što tvrtke i privatni kupci mogu naručiti i zašto nešto još nije moguće. Enterprise, ponude, AI krediti, Maintenance Policies i plaćene usluge samo su za tvrtke i druge organizacije. [Stranica s cijenama](/hr/pricing) pod **Privatno (s PDV-om)** prikazuje ukupnu cijenu za svaku državu EU-a. Cijene za tvrtke na toj su stranici bez PDV-a.

Dodatne licence i prelazak s paketa Professional na Business vrijede odmah. Naplaćuje se samo razlika za preostale dane plaćenog razdoblja, a kraj razdoblja ostaje isti. Ako taj račun ostane neplaćen, poništava se samo promjena, a plaćeni paket se nastavlja. Prelazak s mjesečnog na godišnje plaćanje započinje novo razdoblje, a neiskorišteni dani plaćenog mjeseca odbijaju se od novog računa. Manje licenci moguće je od sljedećeg razdoblja, putem podrške.

## Otkazivanje i jednostrani raskid

Plaćeni paket može se otkazati u svako doba. Traje do kraja već plaćenog razdoblja i više se ne izdaje nijedan račun. Postoje tri načina:

1. Vlasnik otkazuje na stranici pretplate na portalu (**/account/subscription**). Do posljednjeg dana otkaz se ondje može povući.
2. Stranica [Ovdje otkažite ugovore](/hr/cancel-contract) radi bez prijave. Poveznica na nju nalazi se na dnu svake stranice web-mjesta.
3. E-poštom na [contact@rediacc.com](mailto:contact@rediacc.com).

Portal i ta stranica odmah potvrđuju primitak e-poštom, s datumom i vremenom. Nakon izjave na stranici vlasnik korisničkog računa dobiva i e-poruku s gumbom koji je provodi. Ako se gumb ne upotrijebi, provodi je osoba, a izjava vrijedi od trenutka kada je stigla.

Privatna osoba može i jednostrano raskinuti ugovor o narudžbi u roku od 14 dana, bez navođenja razloga, na portalu ili na stranici [Raskid ugovora](/hr/withdraw-contract). Uplaćeni novac vraća se bankovnim prijenosom u roku od 14 dana. Dani korištenja naplaćuju se samo ako je kupac pri narudžbi zatražio početak prije isteka tih 14 dana. Korisnički račun tada ima paket koji je imao prije narudžbe. Nakon raskida sljedeći paket iste osobe počinje kada stigne njegova uplata.

## Provjera i osvježavanje licenci

Prikaz statusa pretplate ili statusa jednog stroja:

```bash
rdc plan status
rdc plan status -m <machine>
```

Osvježavanje licence jednog repozitorija na stroju:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Referenca `--repo` mora se razriješiti u lokalnoj konfiguraciji `rdc`. Repozitorij koji postoji na stroju, ali nedostaje u konfiguraciji, prijavljuje se kao neuspjeh. Za pojedinosti o instaliranoj licenci, uključujući stanje produljenja, pokrenite `rdc machine status <machine> --licenses`.

## Probne licence

Kartica **Probne licence** u postavkama korisničkog računa (**/account/eval-licenses**) prikazuje probne licence izdane organizaciji, obično od Rediacc partnera koji provodi probni projekt. Svaki redak prikazuje izdanje, datum izdavanja, istek s preostalim danima i status. **Preuzmi** sprema datoteku licence aktivne probne licence, a nakon isteka je onemogućen. Istek je konačan. Upozorenja e-poštom slijede postavku za istek probnih licenci na stranici [Obavijesti na portalu i obavijesti e-poštom](/hr/docs/portal-notifications).

## Preporučite i zaradite

Kada je program otvoren, poslovni kupci na portalu nalaze stranicu **/account/refer**. Na njoj su osobna poveznica i kratak tekst za dijeljenje. Stranica navodi nagradu, a to je umanjenje računa ili dodatni repozitoriji, a nagradu može dobiti i prijatelj. Njezina pravila kažu kada nagrada stiže i postoji li ograničenje. Nema nagrade za vlastite korisničke račune ili vlastitu tvrtku kupca, ni za prijatelja kojeg je preporučio Rediacc partner. Novog prijatelja može najprije provjeriti osoba.

Umanjenje računa djeluje na dva načina. Za prijatelja je to popust koji snižava cijenu prije PDV-a. Za kupca koji je podijelio poveznicu to je nagrada: PDV se obračunava na punu cijenu, a nagrada se odbija od ukupnog iznosa. Račun je prikazuje ispod ukupnog iznosa. Nagrada je iznos u američkim dolarima. Račun u eurima prikazuje istu vrijednost u eurima, po tečaju cjenika u eurima. Ako je račun manji, ostatak propada.

Kupac kojemu je za Rediacc rekao partner može na stranici pretplate unijeti partnerski kod. Ondje prikazano razdoblje računa se od prve registracije tvrtke, a ne svakog korisničkog računa. To nije kod za popust.

## Povezano

- [Strojevi i klasteri](/hr/docs/subscription-licensing-slots)
- [Što je potrebno za svaku operaciju](/hr/docs/subscription-licensing-operations)
- [Produljenje licenci na strojevima](/hr/docs/subscription-licensing-renewal)
- [Lanac licenci i delegiranje](/hr/docs/license-chain)
- [Instalacija na vlastitoj infrastrukturi](/hr/docs/on-premise)
