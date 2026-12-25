---
title: Partnerski portal
description: Strani za preprodajalce, priporočitveni program, območje prodajnih zastopnikov, zaslužki in lestvica.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: sl
sourceHash: "4b54a5a125460a9c"
---

# Partnerski portal

Partnerski portal je del spletnega portala za člane partnerskega programa Rediacc, na **/account/partner**. V njem se pridružite programu, pridobite certifikat, upravljate stranke in preizkusne licence, registrirate posle in pripravljate ponudbe. Kdor ima tako članstvo v programu kot običajni uporabniški račun, ob prijavi izbere enega in lahko preklopi v stranski vrstici. Uporabniški račun zunaj programa vidi obvestilo, da je potreben partnerski dostop. Stranke, posli in ponudbe so opisani na strani [Stranke, posli in ponudbe partnerjev](/sl/docs/partner-portal-customers).

Priporočitveni program in vloga prodajnega zastopnika imata svoje strani na **/account/partner-program**, opisane od razdelka [Pridružitev priporočitvenemu programu](#join-the-referral-program) naprej. Te strani se prikažejo, ko je program odprt.

## Pridružitev programu

1. Odprite povezavo v e-poštnem sporočilu s povabilom. Vodi na **/account/partner/invite/accept**.
2. Povezava vas pridruži partnerski organizaciji in vas pripelje v portal.

Če povezavi manjka žeton, če je potekla ali je bila že uporabljena, se prikaže razlaga. Partnerski skrbnik lahko pošlje novo povabilo. To povabilo spada v program za preprodajalce. Priporočitvenemu programu se pridružite v portalu.

## Nadzorna plošča, ekipa in profil

| Stran | Pot | Namen |
|---|---|---|
| Nadzorna plošča | `/account/partner` | Napredek po ravneh z zahtevami naslednje ravni, opozorilo, če certifikati potečejo v naslednjih 30 dneh, nedavni posli, dosežki in niz vaj |
| Ekipa | `/account/partner/team` | Člani in čakajoča povabila. Partnerski skrbniki lahko člana povabijo po službenem e-poštnem naslovu (**Povabi člana**), ga odstranijo (**Odstrani**) in prekličejo povabilo (**Prekliči**). Drugi člani vidijo samo seznam |
| Javni profil | `/account/partner/profile` | Vpis v javnem imeniku »Poiščite partnerja«. Vpis je prostovoljen. Polja so prikazno ime, opis, URL logotipa, države, jeziki in storitve. **Shrani vpis** jih shrani |
| Pogodba | `/account/partner/agreement` | Pogodba za preprodajalce v angleščini in nemščini za branje, podpis in prenos. Stran se pojavi, ko jo Rediacc odpre. Podpiše lahko samo lastnik ali skrbnik organizacije, brez podpisa pa se nič ne ustavi |

Vsak vpis odobri skrbnik, sprememba katerega koli javnega polja pa ga vrne v odobritev. Ureja lahko samo partnerski skrbnik.

## Pridobitev certifikata

1. Odprite **/account/partner/study**. Trije programi (prodaja, tehnika in gručenje) so zaporedja modulov.
2. Odprite modul. Njegova lekcija vsebuje interaktivne dejavnosti, **Označi kot končano** pa se odklene, ko preizkusite vsako dejavnost.
3. Ko so moduli programa končani, je naslednji korak **Na izpit**.
4. Odprite **/account/partner/exam/:track** in izberite **Začni izpit**. Izpit ima 20 vprašanj v 30 minutah. **Oddaj izpit** ga oceni.
5. Z 10 ali več točkami izpit opravite in prejmete standardni certifikat. S 17 ali več točkami prejmete certifikat Pro. Če izpita ne opravite, prikaz rezultata priporoči module za ponovitev.

Dnevna vaja na **/account/partner/drill** je pet vprašanj na dan brez časovne omejitve. Napačen odgovor ne stane nič, vsak odgovor pokaže razlago, povzetek pa trenutni in najdaljši niz.

## Certifikati

Stran na **/account/partner/certificates** našteje certifikate s številko, imetnikom, programom, datumi in stanjem. **Prenesi PDF** shrani enega, **Kopiraj povezavo za preverjanje** pa da povezavo, ki jo lahko odpre kdor koli. Datumi podaljšanja sprožajo opozorila na nadzorni plošči.

Javna stran na **/account/verify** preveri številko certifikata, **/account/verify/:certificateNumber** pa odpre rezultat neposredno. Prijava ni potrebna. Prikaže imetnika, program, partnerski program, stanje in datume ali pove, da številke ni bilo mogoče najti.

## Prodajno gradivo

Kazalo na **/account/partner/enablement** zbira izhodišča za pogovor in vodnike: kaj je Rediacc, kratka predstavitev, ključne zmožnosti, vodnik za prvi sestanek, odgovori na ugovore, položaj glede na konkurenco, izbirnik rešitev, izdelek v primerjavi s storitvami in razlaga cen. Vsaka tema se odpre na **/account/partner/enablement/:slug**.

## Pridružitev priporočitvenemu programu

Ko je program odprt, lahko organizacija postane priporočitveni partner na **/account/partner-program/join**. Prijavi se lahko samo lastnik ali skrbnik organizacije. Stran vodi skozi pet korakov:

1. **Država**: kje je podjetje registrirano in iz katere države se delo partnerja pretežno opravlja, ter vrsta dejavnosti, samozaposleni ali družba. Obe državi morata biti odprti. Stran pove, če katera ni, in takrat se nič ne shrani. Nekatere države zahtevajo potrditev ali številko vpisa v register. Stran pokaže, kaj tam velja, odgovori pa postanejo del pogodbe.
2. **Podjetje**: ime, spletna stran in identifikacijska številka za DDV ali številka vpisa v poslovni register.
3. **Koliko zaslužite**: tabela provizij, bonus, omejitev in pravila na eni strani, z veljavnimi zneski.
4. **Pravila**: pet kratkih vprašanj, ki jih lahko poskusite tolikokrat, kot je treba.
5. **Pogodba**: ime, delovno mesto in potrditev pravice do podpisa. Portal lahko pred tem zahteva preverjanje identitete.

Pogodba ima angleško in nemško besedilo, preklopnik pa pokaže eno ali drugo. Obe besedili se podpišeta skupaj in sta v enem PDF. Velja angleško besedilo. Kjer je nemško besedilo za partnerja ugodnejše, se lahko partner nanj sklicuje. Ob podpisu je eno vprašanje, ki ni del pogodbe: ali sme [lestvica](#leaderboard-and-leaving-it) prikazati ime. Nič ni izbrano vnaprej, podpišete pa lahko z odgovorom Da ali Ne.

Prijava lahko čaka, na primer na pregled, ki ga opravi oseba, na prosto partnersko mesto ali na preverjanje DDV. Stran navede razlog in naslednji korak. Zavrnjena prijava pokaže, kaj je napisal pregledovalec in kdaj je mogoča nova prijava. Po podpisu pozdravna stran pokaže osebno povezavo in kodo ter ponudi podpisano pogodbo. Partner, čigar pogodba se je končala, se lahko z začetne strani pridruži znova. Preverjanja se izvedejo še enkrat, kadar pa je prejšnjo pogodbo končal Rediacc ali je treba preveriti njeno zgodovino, najprej odloči oseba.

## Začetna stran in povezava

Stran na **/account/partner-program** je začetna stran priporočitvenega partnerja. Prikazuje osebno povezavo in kodo z gumbi za kopiranje ter pripravljeno sporočilo, ki odkrito pove, da je pošiljatelj plačan. Partner to pove povsod, kjer deli povezavo ali kodo, in ne pošilja nenaročenih e-poštnih sporočil ter ne opravlja nenaročenih klicev. To stran vidi samo lastnik ali skrbnik organizacije. Provizije, odpovedni rok in pravila izplačil izhajajo iz podpisane različice pogodbe, zato novi zneski za partnerja veljajo šele z novim podpisom. Pasica prosi za ta podpis, podpisane izvode pa lahko prenesete tukaj.

Podjetje šteje, ko se registrira prek povezave ali vnese kodo na svoji strani o naročnini. Koda se sprejme v roku, ki ga portal tam pokaže, šteto od prve registracije tega podjetja, in samo pred njegovim prvim plačilom. Podjetje šteje kot ena stranka, tudi z več uporabniškimi računi, na primer z istim lastnikom, isto poslovno e-poštno domeno ali isto identifikacijsko številko za DDV. Če isto podjetje priporočita dva partnerja, šteje zgodnejše priporočilo. Stranka vidi obvestilo, ki navede partnerja. Seznam priporočil pokaže stanje in dosedanjo provizijo, brez zasebnih podatkov stranke.

| Stanje | Pomen |
|---|---|
| Registrirana | Stranka ima uporabniški račun. Zasluženega še ni nič |
| Kupila | Naročilo obstaja. Provizija sledi plačilu |
| Plačuje | Stranka plačuje po delih, provizija raste z vsakim plačilom |
| Plačala | Stranka je plačala |
| Ne šteje | Provizije ni. Vrstica navede razlog, na primer, da je stranko prej priporočil drug partner |

Začasno ustavljen ali končan partnerski račun ohrani svoj seznam, stran pa pove, kaj to pomeni za povezavo.

Nekatera priporočila ne morejo prinesti provizije, ker ima partner tudi obveznosti do stranke. Zato stran pred prvim plačilom postavi nekaj vprašanj, na primer, ali partner odloča o nakupu za stranko ali ji za plačilo svetuje. Odgovor Da ni obtožba. Oseba ga pregleda in se pogovori s partnerjem. Odgovore lahko znova podate, ko se kaj spremeni. Enkrat na leto stran vpraša tudi, ali večina poslovnih prihodkov izvira od Rediacc. Zaradi tega odgovora se ne izgubi nobena provizija.

## Zaslužki in obračuni

Stran na **/account/partner-program/earnings** pokaže, kaj je zasluženo, kaj gre na naslednji obračun, kaj je preneseno naprej in kaj je plačano, z datumom naslednjega obračuna. Za vsak mesec je en obračun, denar pa prispe najpozneje zadnji dan naslednjega meseca. Vsak obračun si lahko ogledate ali ga prenesete kot PDF, popravek pa je naveden z razlogom.

Provizije se izračunajo v ameriških dolarjih in izplačajo v evrih. Obračun uporabi zadnji tečaj Evropske centralne banke pred svojim dnem. Po tem se znesek v evrih ne spremeni.

Pri priporočitvenem partnerju se znesek, nižji od najmanjšega izplačila, navedenega na strani, prenese naprej in se ne izgubi. Izplača se vsaj enkrat na leto, z obračunom za december, ali z naslednjim obračunom, če partner to zahteva na strani. Za prodajnega zastopnika najmanjši znesek ne velja.

Ko stranka dobi denar nazaj, je lahko provizija priporočitvenega partnerja nižja. Za eno stranko provizija nikoli ne preseže določenega deleža denarja, ki ga Rediacc obdrži. Pogodba ta delež navaja, majhno vračilo pa pogosto ne spremeni ničesar. Obračun pokaže, koliko je bilo prejeto, vrnjeno in obdržano ter koliko je lahko provizija potem največ. Provizija prodajnega zastopnika je nižja samo, če razlog za vračilo ni bil pri Rediacc.

Vsak obračun je tudi račun, razen če partner na strani Zaslužki izbere, da pošilja svoje račune. Od naslednjega obračuna naprej nato partner pošlje račun kot PDF na contact@rediacc.com in njegovo številko vpiše na strani obračuna. Plačilo čaka na to številko.

Z gumbom **Nekaj je narobe** na obračunu pošljete kratko sporočilo osebi. To je mogoče do datuma, ki je tam naveden, tudi po plačilu. Izplačila zneska na obračunu to ne ustavi. Na odgovor čaka samo del, na katerega se nanaša vprašanje.

**Ugovarjaj računu** je nekaj drugega in za napačen znesek ni potreben. Zakon partnerju dovoljuje, da ugovarja obračunu kot računu. Dokument nato takoj preneha biti račun, na strani pa tega ni mogoče preklicati. Znesek se vseeno izplača. Partner napiše svoj račun in njegovo številko vpiše na strani obračuna.

## Davčni in izplačilni podatki

Kartica na strani Zaslužki vsebuje uradni naziv, naslov in državo, identifikacijsko številko za DDV ali davčno številko, podatek, ali se obračuna DDV, imetnika bančnega računa, IBAN in neobvezni BIC. Za izplačilo morajo biti ti podatki popolni. Shranjevanje zahteva preverjanje identitete. Pozneje so prikazani samo zadnji štirje znaki davčne številke in IBAN, prazno polje pa ohrani shranjeno vrednost. Ob vsaki spremembi bančnega računa ali njegovega imetnika dobijo lastniki in skrbniki organizacije tudi e-poštno sporočilo.

Bančni račun mora biti na ime partnerja ali na ime njegovega podjetja. Bančni račun na drugo ime najprej pregleda človek pri Rediacc, partner pa prejme e-poštno sporočilo. Denar ostane partnerjev. Prvo plačilo na nov bančni račun počaka najmanj dva in največ sedem dni, Rediacc pa partnerja pokliče, preden denar odide. To varuje partnerjev denar.

## Kalkulator

Stran na **/account/partner-program/calculator** pokaže, koliko prinese naročilo. Upošteva paket, število licenc, mesečni ali letni obračun in neobvezni popust. Rezultat navede ceno za prvo leto, provizijo in največ, kar naročilo lahko prinese. Priporočitveni partner vidi tudi stopnje bonusa. Partner z obema vlogama izbere, katero prikazati. Preprodajalci ceno svojim ponudbam določajo v sestavljalniku ponudb. Partner s podpisano pogodbo vidi zneske iz podpisane različice pogodbe. Veliko naročilo priporočene stranke Rediacc proda neposredno, zanj pa pripada najvišja provizija, razen če je to stranko najprej registriral preprodajalec.

## Prodajni zastopniki

Prodajni zastopniki se pridružijo na povabilo. Stran na **/account/partner-program/agent** pokaže trenutni korak:

1. **Oddajte prijavo** s številom zaposlenih in navedbo, kje je to vidno, načinom vstopa (priporočitveni partner, katerega stranke so plačale, ali uveljavljeno podjetje), obema državama z njunimi vprašanji, podatki o podjetju ter odgovori na nekaj vprašanj o izkušnjah in referencah. Zastopniki so podjetja z vsaj 3 zaposlenimi. Manjše podjetje vidi pot v priporočitveni program in nič se ne shrani. Vsako prijavo prebere oseba.
2. Opravite [razgovor](#agent-interview).
3. Povabilo sprejmite pred navedenim datumom tako, da preberete in podpišete pogodbo. Nato podpiše še Rediacc in PDF lahko prenesete. Dva jezika in vprašanje o imenu delujeta kot v [priporočitvenem programu](#join-the-referral-program).

Aktivni zastopnik najde kartico z osebno povezavo in kodo, zaslužke, povezave do obračunov in kalkulatorja, stranke, gradivo, ki ga je treba prebrati pred pogovorom s strankami, in pogodbo. Podpisane izvode lahko prenese. Enkrat na leto kratka izjava potrdi, da je delo še vedno neodvisno. Nova različica pogodbe se prikaže za branje in podpis.

Včasih stranka pride zaradi dela zastopnika, vendar brez povezave ali kode, ali pa so sodelovali tudi drugi. Zastopnik lahko to stranko prijavi na isti strani, tudi po koncu pogodbe. Stran vpraša za ime, e-poštni naslov uporabniškega računa, dan prvega stika in kaj je zastopnik naredil. Zastopnik pred oddajo prijave to pove kontaktni osebi pri stranki. Odloči oseba in navede razlog. Če ima stranko drug partner, lahko zastopnik dobi delež.

## Razgovor za zastopnike

Stran na **/account/partner-program/interview** je namenjena povabljenemu kandidatu, stran zastopnika pa vodi nanjo. Pozdravna stran razloži, kaj se zgodi, pred prvim vprašanjem pa je besedilo privolitve. Odgovore lahko povete ali napišete. Oba načina uporabljata ista vprašanja in štejeta enako.

V pogovoru s kandidatom govori UI, ne oseba. Najprej je na vrsti preizkus mikrofona, pogovor pa lahko kadar koli ustavite in nadaljujete pisno. Pisni osnutek se shranjuje med tipkanjem, poslanih odgovorov pa ni mogoče spremeniti.

Odgovore prebere oseba in odloči. Točk ni. Odgovori se do datuma, navedenega na strani, hranijo kot besedilo, zvok pa se ne hrani. Na isti strani jih lahko prenesete ali izbrišete. Če o prijavi še ni odločeno, se vrne osebi, ki lahko kandidata povabi na nov razgovor. Po pogovoru lahko kandidat do odločitve prebere zapisano besedilo in pove, kaj je v njem napačno.

## Odpoved pogodbe

Podpisano pogodbo lahko konča katera koli stran. Lastnik ali skrbnik pogodbo odpove v portalu z gumbom **Odpovej**, na začetni strani priporočitvenega partnerja ali na strani zastopnika. Portal najprej pokaže datum konca in lahko zahteva preverjanje identitete. Velja tudi odpoved po pošti ali e-pošti, ki jo zabeleži oseba pri Rediacc. Do datuma konca vse teče kot prej. Odpovedni rok in pravila za čas po koncu so v pogodbi, ki ostane na voljo kot PDF. Prodajni zastopnik, ki sam odpove, lahko izgubi izplačilo ob koncu pogodbe, zato najprej preberite ta razdelek pogodbe.

Po koncu povezava in koda ne štejeta več novih strank, seznam priporočil ostane viden, zaslužene provizije pa vam ostanejo. Vrnitev je pozneje mogoča, včasih pa najprej odloči oseba.

Uporabniškega računa ni mogoče zapreti, dokler ima pogodbo, dokler mu dolgujemo denar ali lahko še zasluži provizijo od priporočene stranke. Po koncu priporočitvene pogodbe lahko lastnik na te provizije počaka ali se jim odpove in račun zapre takoj. Odpovedi provizijam ni mogoče preklicati. Proviziji prodajnega zastopnika se ni mogoče odpovedati, zato ta račun ostane odprt, dokler nova provizija ni več mogoča.

## Lestvica in izstop z nje

Stran na **/account/partner-program/leaderboard** pokaže osebni napredek in značke. Ko sodeluje dovolj partnerjev, doda primerjavo, nato skupne mejnike, pozneje pa prvih deset partnerjev, vsakega z razponom števila strank. Ime se pokaže samo, če je partner odgovoril z Da. Vsi drugi so prikazani kot »Partner«. Ta seznam se začne šele po predhodnem obvestilu s predogledom. Stran nikoli ne pokaže denarja ali tega, kdo so stranke.

Vprašanje o imenu se pojavi ob podpisu. Partner izbere ime za prikaz, ki se lahko razlikuje od imena podjetja. Odgovor lahko na tej strani kadar koli spremenite z enim klikom, na pogodbo ali plačilo pa ne vpliva. Oseba pri Rediacc lahko ime umakne, na primer, če pripada drugemu podjetju. Stran nato pokaže razlog, partner pa lahko izbere drugo ime.

**Zapusti lestvico** partnerja umakne iz pogleda drugih, takoj in kadar koli. Pogodba in provizije ostanejo enake, **Vrni se** pa vas znova pridruži.

## Partnerski klepet

Na strani **/account/partner-program/chat** UI odgovarja na vprašanja o izdelku in partnerskem programu iz javne dokumentacije in prodajnih vodnikov, s povezavami do virov. Lahko se zmoti, zato je vredno preveriti povezane strani. Najbolje je spraševati v angleščini. Imena strank in skrivnosti ne sodijo v klepet, stran pa pove, kako se ravna z besedilom. Klepet je namenjen aktivnim partnerjem.

## Priporočite in zaslužite

Stran na **/account/refer** je namenjena poslovnim strankam. Aktivni partner namesto tega deli partnersko povezavo. Opisana je na strani [Naročnina in licenciranje](/sl/docs/subscription-licensing#refer-and-earn).

## Povezane strani

- [Stranke, posli in ponudbe partnerjev](/sl/docs/partner-portal-customers)
- [Upravljanje partnerjev](/sl/docs/admin-portal-partners)
- [Naročnina in licenciranje](/sl/docs/subscription-licensing)
