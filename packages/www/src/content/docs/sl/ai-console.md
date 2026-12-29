---
title: UI v spletnem portalu
description: "Klepet z UI v portalu: kaj zmore, kdaj vpraša, preden kaj spremeni, in kdaj ne, ponudniki UI ter poraba in krediti."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: sl
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Spletni portal ima tri strani o UI: klepet s pomočnikom, seznam ponudnikov, iz katerega klepet črpa, in stran, ki poroča o porabi modelov in stanju kreditov Rediacc AI. Klepet svoj profil UI bere iz šifrirane konfiguracije, zato je pošiljanje onemogočeno, dokler je konfiguracija zaklenjena ([Shramba konfiguracij](/sl/docs/config-storage)).

**Ali klepet kaj spremeni brez vprašanja?** Nekatere stvari da. Pred nekaterimi koraki vpraša, druge spremembe pa naredi brez vprašanja, na primer posnetke stanja za varnostne kopije, forke in spremembe znotraj forka. Pravila so v razdelku [Klepet s pomočnikom](#assistant-chat).

## Klepet s pomočnikom

Klepet na **/account/console/ai** je pogovor z modelom, ki lahko bere in upravlja infrastrukturo organizacije z istimi ukazi kot [spletna konzola](/sl/docs/web-console). Odgovarja na vprašanja, na primer kateri repozitoriji tečejo, kdaj je bila nazadnje narejena posamezna varnostna kopija in ali je kje kaj narobe, in na podlagi odgovora ukrepa.

1. Odprite klepet in vpišite vprašanje ali navodilo. Gumb Ustavi konča odgovor, ki se še izpisuje. [Ukazi](#commands-in-the-text-box) se vpisujejo v isto polje.
2. Če ne želite vpisovati imena vira, odprite klepet s strani stroja ali repozitorija. Ta ga priloži kot kontekst.
3. Po želji izberite model in vloženi trud. Oba privzeto izhajata iz profila ponudnika in veljata od naslednjega sporočila.
4. Preverite vsak ukaz, ki ga klepet zadrži za odobritev. Klepet prikaže celoten ukaz in odobritev ta ukaz izvede enkrat. Nekatere odobritve zahtevajo potrditev s ključem za dostop. Način Nevarno dovoli ne zajema ukazov, ki jih predlaga UI ([Odobritve](/sl/docs/config-storage#approvals)).

UI se lahko zmoti. Pred nekaterimi koraki vpraša, drugi koraki pa se lahko izvedejo brez vprašanja: bere dnevnike in datoteke, ustvarja posnetke stanja za varnostne kopije, ustvarja forke in v forku dela spremembe, ki jih je mogoče razveljaviti. Ukaz lupine, ki je v forku dovoljen, lahko tam izbriše datoteke. Pred začetkom imejte preizkušeno varnostno kopijo.

Urejeno sporočilo ohrani prejšnjo različico, puščice za različice pa preklapljajo med vejami. Pogovori so razvrščeni po nedavni uporabi in jih lahko pripnete, znova odprete in izbrišete. Za odprtje shranjenega pogovora mora biti konfiguracija odklenjena. Števci žetonov ob odgovoru kažejo vhodne in izhodne žetone, značka s krediti pa stanje, kadar je ponudnik Rediacc AI.

## Ukazi v besedilnem polju

Besedilno polje klepeta sprejema tako besede kot ukaze. Ukaz se zažene neposredno in noben model ni vprašan. To deluje tudi tam, kjer ni nastavljen noben ponudnik UI.

1. Vpišite `rdc` in presledek. Polje se spremeni v ukazno vrstico s predlogi. Ali vpišite `/` za meni tega, kar klepet zmore, na primer ukazi, recepti, zagoni, nov klepet in pomoč. Če tipkate naprej, se najde tudi ustrezen ukaz.
2. Pritisnite Enter, da zaženete vrstico. Ukaz, ki potrebuje odobritev, najprej vpraša, kot povsod v konzoli. Vrstica, v kateri nekaj manjka, se ne zažene, **Izpolni kot obrazec** pa na mestu odpre njen obrazec.
3. Prilepite več vrstic, od katerih se vsaka začne z `rdc`, in dobite en seznam. Pred zagonom prvega pokaže vsak korak in kaj je na poti, prvi neuspešni pa ustavi preostale.
4. V praznem polju pritisnite puščico gor, da prikličete zadnji ukaz.

Znan ukaz brez `rdc` je le ponujen kot ukaz. Enter ga pošlje pomočniku kot besede. **Raje vprašaj pomočnika** naredi enako z vrstico, ki se začne z `rdc`.

**Ali pomočnik bere te ukaze?** Z naslednjim sporočilom da: ukaz in do 4.000 znakov njegovega izpisa gredo ponudniku UI. Pri vsakem ukazu to piše in z enim pritiskom ga skrijete pred pomočnikom. **Skrivaj moje ukaze pred pomočnikom** v meniju z nastavitvami klepeta to naredi za vse ukaze ene osebe. Lastniki in skrbniki lahko to naredijo za vse člane na strani ponudnikov UI.

Ukazi, zagnani, ko ni odprt noben pogovor, so pod **Moji ukazi**. Pomočnik jih nikoli ne bere.

**Kaj se trenutno izvaja?** Dokler se kak ukaz izvaja, je neopaženo spodletel ali čaka na odgovor, to pokaže majhen znak ob gumbu za pošiljanje. Pritisk nanj ali `/runs` v praznem polju nad poljem odpre kratek seznam, s katerega se odpre vsak zagon. Na drugih straneh je znak ob gumbu pomočnika. Vsi zagoni zadnjih 30 dni so pod [Zagoni](/sl/docs/portal-runs).

## Nastavitve portala v klepetu

Klepet lahko pomaga tudi pri samem portalu. Odgovarja z gumbi in karticami, ki jih izriše stran, in pred klikom se nič ne odpre in nič ne spremeni.

1. **Poiščite nastavitev.** Vprašajte, kje je nastavitev, na primer »Kje dodam člana?«. V odgovoru je gumb **Pokaži mi**, ki odpre stran in nastavitev za trenutek obrobi. Kadar z določeno vlogo strani ni mogoče odpreti, klepet pove, kdo jo lahko.
2. **Pridobite varnostne nasvete.** Vprašajte »Kaj bi povečalo našo varnost?«. Lastniki in skrbniki vidijo največ tri odprte točke [varnostnega kontrolnega seznama](/sl/docs/organization-security), vsako z gumbom do njene strani. Ta seznam sestavi brskalnik in UI ga ne vidi.
3. **Spremenite osebno nastavitev.** Prosite za drug jezik portala, temen ali svetel videz ali za vklop oziroma izklop obvestil v pojavnih oknih. Kartica pokaže staro in novo vrednost. **Spremeni** jo nastavi, **Razveljavi** pa povrne staro.
4. **Poostrite pravilo.** Lastniki in skrbniki lahko dvofaktorsko preverjanje zahtevajo za vse ali nastavijo krajši čas nedejavnosti. Kartica najprej pove, koga pravilo zadeva, za vsako spremembo pa je potreben ključ za dostop. Pravilo je mogoče omiliti samo na njegovi strani.

Klepet ne spreminja članov, vlog, načrtov, plačil, gesel ali trezorja. Pove, na kateri strani to naredi človek. V klepet ne vpisujte gesel, ključev ali obnovitvenih kod, ker se klepet shranjuje.

## Ponudniki UI

Seznam na **/account/console/ai-providers** določa, katere modele lahko pomočnik uporablja. Ponudnik je profil: prednastavitev (na primer Anthropic ali lastna končna točka), osnovni URL, model, največja velikost izhoda in neobvezen privzeti vloženi trud. Ključi se zapišejo v šifrirano konfiguracijo, strežnik uporabniških računov pa jih hrani samo v šifrirani obliki. Za klepet gostovana ukazna storitev v svojem delovnem pomnilniku odpre samo ključ ponudnika, ki je v uporabi ([kaj odpre in za koliko časa](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Če ukazno storitev gostite sami, jih Rediacc ne more odpreti.

1. Izberite **Dodaj ponudnika**, izpolnite profil in shranite. Z gumbom Uredi spremenite obstoječi profil. Če polje za ključ pustite prazno, se shranjeni ključ ohrani.
2. Izberite **Preizkusi**. Pravi klic mora uporabiti preizkusno orodje in odgovoriti. Rezultat pokaže uspeh ali neuspeh z razlogom, stanje HTTP, zakasnitev in zaznane zmožnosti (pretakanje, orodja).
3. Izberite **Nastavi kot privzetega**, da določite profil, s katerim pomočnik začne. **Odstrani** ga izbriše iz konfiguracije.

Ponudniki veljajo za posamezno konfiguracijo. Ponudniki organizacije veljajo za vsako ekipo, ki nima svojih, ponudniki ekipe pa imajo pri tej ekipi prednost. Lastniki in skrbniki upravljajo ponudnike organizacije, skrbniki ekipe pa ponudnike svoje ekipe. Razdelek s pravilnikom o modelih na isti strani omeji, katere modele smejo uporabljati člani.

Z vsakim sporočilom pomočnik pošlje modelu jezik portala in vlogo osebe, ki piše. Lastnik ali skrbnik lahko vklopi, da se pošljejo tudi ime te osebe, imena njenih ekip in ime organizacije. Na začetku je to izklopljeno. Za vklop je potreben ključ za dostop. E-poštni naslovi se ne dodajajo. Model lahko te podatke ponovi v odgovoru, odgovori pa se shranijo skupaj s klepetom.

## Rediacc AI

Rediacc AI je načrtovan za paket Enterprise in še ni na voljo. Z njim organizacija ne potrebuje lastnega ključa ponudnika. Model izbere Rediacc, zahteve pa se plačajo s krediti. Na voljo bo s paketom Enterprise, in sicer v državah, ki jih dovoljuje ponudnik modela.

1. Ko bo na voljo, lastnik ali skrbnik odpre **/account/ai-credits** in za organizacijo sprejme besedilo o Rediacc AI. Člani lahko besedilo preberejo.
2. Privolitev je mogoče preklicati na isti strani ali z e-poštnim sporočilom na [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI se nato za organizacijo izklopi.

Na klepet odgovarja Anthropic Ireland, Limited, Cloudflare, Inc. pa ga posreduje. Sta podobdelovalca družbe Rediacc in navaja ju [Pogodba o obdelavi podatkov](/sl/data-processing-agreement). Znane skrivnosti se prej zakrijejo; neznane skrivnosti in osebni podatki se ne zakrijejo. Skrivnosti z manj kot šestimi znaki niso vedno zakrite. Rediacc AI ne uporabljajte s posebnimi vrstami osebnih podatkov (na primer z zdravstvenimi podatki) ali z informacijami, ki so poklicna skrivnost. Kako dolgo se hranijo besedilo in zapisi, pove [Politika zasebnosti](/sl/privacy-policy).

## Poraba UI in krediti

Stran na **/account/ai-credits**, prikazana kot zavihek UI v nastavitvah uporabniškega računa, poroča o porabi modelov in stanju kreditov Rediacc AI.

1. Izberite obdobje. Določa časovni razpon vseh tabel.
2. Oglejte si porabo po dnevih, po modelih in po članih: klici, neuspeli klici ter vhodni, izhodni in predpomnjeni žetoni. Lastniki in skrbniki vidijo vse člane, člani pa samo svojo porabo.
3. Izberite **Izvozi CSV**, da prenesete obdobje.

Pri paketih, ki vključujejo Rediacc AI, paketi kreditov kažejo, koliko je bilo dodeljeno, kdaj kateri poteče in njegovo stanje (aktivno, poteklo ali plačilo vrnjeno). Nizko stanje je označeno, kredite pa doda podpora. Stran vas opozori, kadar je Rediacc AI izklopljen za organizacijo ali začasno ustavljen za vse. Tu se prikaže tudi poraba prek lastnih ključev organizacije pri ponudnikih.

## Povezane strani

- [Agentske operacije](/sl/docs/agentic-operations)
- [Spletna konzola](/sl/docs/web-console)
- [Shramba konfiguracij](/sl/docs/config-storage)
