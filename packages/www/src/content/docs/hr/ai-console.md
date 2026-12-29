---
title: AI na web-portalu
description: "AI razgovor na portalu: što može, kada pita prije nego nešto promijeni, a kada ne, AI pružatelji te upotreba i krediti."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: hr
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Web-portal ima tri AI stranice: razgovor s asistentom, popis pružatelja na koje se razgovor oslanja i stranicu koja prikazuje upotrebu modela i stanje Rediacc AI kredita. Razgovor čita svoj AI profil iz šifrirane konfiguracije, pa je slanje onemogućeno dok je konfiguracija zaključana ([Pohrana konfiguracija](/hr/docs/config-storage)).

**Mijenja li razgovor nešto bez pitanja?** Neke stvari da. Prije nekih koraka pita, a druge promjene radi bez pitanja, primjerice sigurnosne snimke stanja, forkove i promjene unutar forka. Pravila su u odjeljku [Razgovor s asistentom](#assistant-chat).

## Razgovor s asistentom

Razgovor na adresi **/account/console/ai** razgovor je s modelom koji može čitati infrastrukturu organizacije i upravljati njome istim naredbama kao [web-konzola](/hr/docs/web-console). Odgovara na pitanja poput toga koji repozitoriji rade, kada je koja sigurnosna kopija zadnji put izrađena ili je li nešto neispravno, te postupa prema odgovoru.

1. Otvorite razgovor i upišite pitanje ili uputu. Zaustavi prekida odgovor koji se još ispisuje. [Naredbe](#commands-in-the-text-box) se upisuju u isto polje.
2. Ako ne želite navoditi resurs, otvorite razgovor sa stranice stroja ili repozitorija: resurs se tada prilaže kao kontekst.
3. Po želji odaberite model i razinu napora. Oboje prema zadanim postavkama dolazi iz profila pružatelja i vrijedi za sljedeću poruku.
4. Provjerite svaku naredbu koju razgovor zadrži radi odobrenja. Razgovor prikazuje cijelu naredbu, a odobrenje tu naredbu izvršava jednom. Za neka je odobrenja potreban dodir pristupnog ključa. „Opasno dopusti” ne obuhvaća naredbe koje predloži AI ([Odobrenja](/hr/docs/config-storage#approvals)).

AI može pogriješiti. Prije nekih koraka pita, a drugi se koraci mogu izvršiti bez pitanja: čita dnevnike i datoteke, uzima sigurnosne snimke stanja, izrađuje forkove i u forku radi promjene koje se mogu poništiti. Naredba ljuske koja je u forku dopuštena može ondje brisati datoteke. Prije nego što počnete, imajte provjerenu sigurnosnu kopiju.

Uređena poruka zadržava prethodnu verziju, a strelicama za verzije prelazite između grana. Razgovori su poredani prema nedavnoj upotrebi i mogu se prikvačiti, ponovno otvoriti i izbrisati. Za otvaranje spremljenog razgovora konfiguracija mora biti otključana. Brojači tokena uz odgovor prikazuju ulazne i izlazne tokene, a oznaka kredita prikazuje stanje kada je pružatelj Rediacc AI.

## Naredbe u tekstnom polju

Tekstno polje razgovora osim riječi prima i naredbe. Naredba se izvršava izravno i nijedan se model ne pita. To radi i ondje gdje nije postavljen nijedan pružatelj AI-ja.

1. Upišite `rdc` i razmak. Polje se pretvara u naredbeni redak s prijedlozima. Ili upišite `/` za izbornik onoga što chat može, na primjer naredbe, recepti, pokretanja, novi razgovor i pomoć. Ako nastavite pisati, pronalazi se i odgovarajuća naredba.
2. Pritisnite Enter za pokretanje retka. Naredba kojoj treba odobrenje najprije pita, kao i drugdje u konzoli. Redak kojem nešto nedostaje ne pokreće se, a **Ispuni kao obrazac** otvara njegov obrazac na istom mjestu.
3. Zalijepite više redaka od kojih svaki počinje s `rdc` da biste dobili jedan popis. On prikazuje svaki korak i što mu stoji na putu prije nego što se pokrene prvi, a prvi koji ne uspije zaustavlja ostale.
4. Pritisnite strelicu gore u praznom polju da biste vratili zadnju naredbu.

Poznata naredba bez `rdc` samo se nudi kao naredba. Enter je šalje asistentu kao riječi. **Radije pitaj asistenta** čini isto s retkom koji počinje s `rdc`.

**Čita li asistent ove naredbe?** Uz sljedeću poruku, da: naredba i do 4.000 znakova njezina ispisa šalju se pružatelju AI-ja. Svaka naredba to navodi, a jednim pritiskom skriva se od asistenta. **Skrivaj moje naredbe od asistenta** u izborniku postavki razgovora čini to za sve naredbe jedne osobe. Vlasnici i administratori mogu to učiniti za sve članove na stranici pružatelja AI-ja.

Naredbe koje se izvrše dok nijedan razgovor nije otvoren nalaze se pod **Moje naredbe**. Asistent ih nikada ne čita.

**Što se trenutačno izvršava?** Dok se neka naredba izvršava, nije uspjela a to još nitko nije vidio ili čeka odgovor, to pokazuje mali znak pokraj gumba za slanje. Pritisak na njega ili `/runs` u praznom polju otvara iznad polja kratak popis s kojeg se otvara svako pokretanje. Na drugim stranicama znak stoji pokraj gumba asistenta. Sva pokretanja iz zadnjih 30 dana nalaze se pod [Pokretanja](/hr/docs/portal-runs).

## Postavke portala u razgovoru

Razgovor može pomoći i sa samim portalom. Odgovara gumbima i karticama koje iscrtava stranica, a ništa se ne otvara niti mijenja prije klika.

1. **Pronađite postavku.** Pitajte gdje se neka postavka nalazi, na primjer „Gdje dodajem člana?“. Odgovor ima gumb **Pokaži mi** koji otvara stranicu i nakratko uokviri postavku. Kada neka uloga ne može otvoriti stranicu, razgovor kaže tko može.
2. **Dobijte sigurnosne savjete.** Pitajte „Što bi nas učinilo sigurnijima?“. Vlasnici i administratori vide najviše tri otvorene točke [sigurnosnog kontrolnog popisa](/hr/docs/organization-security), svaku s gumbom do njezine stranice. Taj popis izrađuje preglednik i AI ga ne vidi.
3. **Promijenite osobnu postavku.** Zatražite drugi jezik portala, tamni ili svijetli izgled ili uključivanje ili isključivanje skočnih obavijesti. Kartica prikazuje staru i novu vrijednost. **Promijeni** je postavlja, a **Poništi** vraća staru vrijednost.
4. **Postrožite pravilo.** Vlasnici i administratori mogu zahtijevati dvofaktorsku autentifikaciju za sve ili postaviti kraće vrijeme neaktivnosti. Kartica najprije kaže na koga pravilo utječe, a za svaku je promjenu potreban pristupni ključ. Pravilo se može ublažiti samo na njegovoj stranici.

Razgovor ne mijenja članove, uloge, pakete, plaćanja, lozinke ni trezor. Navodi stranicu na kojoj to čini osoba. Ne upisujte lozinke, ključeve ni kodove za oporavak u razgovor jer se razgovor sprema.

## AI pružatelji

Popis na adresi **/account/console/ai-providers** određuje koje modele asistent može koristiti. Pružatelj je profil: predložak (kao što je Anthropic ili prilagođena krajnja točka), osnovni URL, model, najveća veličina izlaza i po želji zadana razina napora. Ključevi se zapisuju u šifriranu konfiguraciju, a poslužitelj korisničkih računa pohranjuje ih samo u šifriranom obliku. Za razgovor hostirana usluga naredbi u svojoj radnoj memoriji otvara samo ključ pružatelja koji se koristi ([što otvara i na koliko dugo](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Uz uslugu naredbi koju sami pokrećete Rediacc ih ne može otvoriti.

1. Odaberite **Dodaj pružatelja**, ispunite profil i spremite. Uređivanje mijenja postojeći profil, a prazno polje ključa zadržava spremljeni ključ.
2. Odaberite **Testiraj**. Pravi poziv mora upotrijebiti testni alat i odgovoriti. Rezultat prikazuje je li test prošao ili nije uz razlog, HTTP status, kašnjenje i utvrđene mogućnosti (strujanje, alati).
3. Odaberite **Postavi kao zadano** da biste odredili profil s kojim asistent počinje. **Ukloni** ga briše iz konfiguracije.

Pružatelji vrijede unutar jedne konfiguracije. Pružatelji organizacije vrijede za svaki tim koji nema vlastite, a pružatelji tima imaju prednost za taj tim. Pružateljima organizacije upravljaju vlasnici i administratori, a pružateljima tima administratori tima. Blok s pravilima o modelima na istoj stranici ograničava koje modele članovi smiju koristiti.

Uz svaku poruku asistent modelu šalje jezik portala i ulogu osobe koja piše. Vlasnik ili administrator može uključiti da se šalju i ime te osobe, nazivi timova kojima ta osoba pripada i naziv organizacije. To je na početku isključeno. Za uključivanje je potreban pristupni ključ. Adrese e-pošte ne dodaju se. Model može ponoviti te podatke u odgovoru, a odgovori se spremaju uz razgovor.

## Rediacc AI

Rediacc AI je planiran za paket Enterprise i još nije dostupan. Uz njega organizaciji ne treba vlastiti ključ pružatelja. Rediacc bira model, a zahtjevi se plaćaju kreditima. Nudit će se uz paket Enterprise, u državama koje dopušta pružatelj modela.

1. Kad bude dostupan, vlasnik ili administrator otvara **/account/ai-credits** i za organizaciju prihvaća tekst o usluzi Rediacc AI. Članovi mogu pročitati tekst.
2. Privola se može povući na istoj stranici ili e-porukom na [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI tada prestaje raditi za organizaciju.

Anthropic Ireland, Limited odgovara u razgovoru, a Cloudflare, Inc. prosljeđuje ga. Oni su podizvršitelji obrade društva Rediacc i [Ugovor o obradi podataka](/hr/data-processing-agreement) ih navodi. Poznate tajne prethodno se maskiraju; nepoznate tajne i osobni podaci ne. Tajne s manje od šest znakova ne maskiraju se uvijek. Nemojte koristiti Rediacc AI s posebnim kategorijama osobnih podataka (na primjer zdravstvenim podacima) ni s podacima koji podliježu profesionalnoj tajni. [Politika privatnosti](/hr/privacy-policy) navodi koliko se dugo čuvaju tekst i zapisi.

## Upotreba AI-ja i krediti

Stranica na adresi **/account/ai-credits**, prikazana kao kartica AI u postavkama korisničkog računa, prikazuje upotrebu modela i stanje Rediacc AI kredita.

1. Odaberite razdoblje. Ono određuje vremenski raspon svake tablice.
2. Pregledajte upotrebu po danu, po modelu i po članu: pozivi, neuspjeli pozivi te ulazni, izlazni i predmemorirani tokeni. Vlasnici i administratori vide sve članove, a članovi vide samo vlastitu upotrebu.
3. Odaberite **Izvezi CSV** da biste preuzeli razdoblje.

U paketima koji uključuju Rediacc AI paketi kredita prikazuju što je dodijeljeno, kada koji istječe i njegovo stanje (aktivno, isteklo ili vraćen novac). Nisko stanje je istaknuto, a krediti se dodaju putem podrške. Stranica to navodi kada je Rediacc AI isključen za organizaciju ili pauziran za sve. Ovdje se prikazuje i upotreba s vlastitim ključevima pružatelja organizacije.

## Povezano

- [Agentske operacije](/hr/docs/agentic-operations)
- [Web-konzola](/hr/docs/web-console)
- [Pohrana konfiguracija](/hr/docs/config-storage)
