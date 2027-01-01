---
title: Tellimus ja litsentsid
description: "Kuidas paketid, masinad ja hoidla litsentsid kokku sobivad ning kuidas litsentsimist CLI-st kontrollida ja värskendada."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: et
sourceHash: "bbce4734116655b2"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Tellimus ja litsentsid

Litsentsimine otsustab, mitu masinat tellimus katab ja kas hoidlat tohib luua, selle suurust muuta või sellest varukoopiat teha. Koostööd teeb kolm osa. Kontoserver allkirjastab litsentse ja jälgib kasutust. `rdc` töökohas taotleb litsentse ja paigaldab need SSH kaudu masinatesse. Iga masina Rediacci agent kontrollib paigaldatud litsentsi kohapeal, kutsumata kontoserverit.

## Kaks piirangu liiki

- **Litsentsid** katavad masinaid: iga litsents katab kuni 5 masinat samal ajal. Lisatud masin on esimesed 7 päeva tasuta. Vaata [Masinad ja klastrid](/et/docs/subscription-licensing-slots).
- **Hoidla litsentsid** on allkirjastatud failid, mis volitavad ühte hoidlat ühes masinas. Need kannavad paketi piiranguid ja aegumist. Vaata [Mida iga toiming vajab](/et/docs/subscription-licensing-operations).

Paketi piirangud pärinevad ühest tabelist jagatud paketis ning test tagab, et [hinnalehe](/et/pricing) litsentside ja meeskondade lahtrid vastavad samale tabelile. Enterprise'i müüb sertifitseeritud partner kliendi riigis või Rediacc otse.

| Pakett | Litsentsid | Masinad | Hoidla suurus (GB) | Seadistusi kuus | Kasutajad | Hoidlad | Protsessoreid masina kohta |
|---|---|---|---|---|---|---|---|
| Tasuta litsents | 1 | Piiramata arv | 3 | 0 | 1 | 1 | 16 |
| Tasuta | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 kuni {{limit:PROFESSIONAL.floatingMax}} | 5 litsentsi kohta | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} litsentsi kohta | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 kuni {{limit:BUSINESS.floatingMax}} | 5 litsentsi kohta | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} litsentsi kohta | Piiranguta | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ja rohkem | 5 litsentsi kohta | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} litsentsi kohta | Piiranguta | Piiranguta | Piiranguta |

Enterprise paketi hoidla suurus ja seadistusi kuus on vaikeväärtused, mida Enterprise pakkumine saab tõsta.

## Kuidas hoidlakäsk litsentsitakse

1. Logi sisse käsuga `rdc auth login`.
2. Käivita hoidlakäsk, näiteks `rdc repo create` või `rdc repo up`.
3. Kui nõutav litsents puudub või on aegunud, taotleb `rdc` kontoserverilt uue.
4. `rdc` kirjutab allkirjastatud litsentsi masinasse, mis kontrollib selle kohapeal enne toimingu jätkumist.

Esimene litsentsitud toiming, mis litsentsi ei leia, algatab interaktiivses terminalis autoriseerimise üleandmise: CLI prindib URL-i, proovib brauseri avada ja proovib pärast kinnitust üks kord uuesti. Mitteinteraktiivsed keskkonnad ei oota kunagi brauserit. Need vajavad selle asemel ulatatud tokenit:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Töötab ka muutujate `REDIACC_TOKEN` ja `REDIACC_ACCOUNT_SERVER` seadmine keskkonnas. Ulata token toiminguteks, mida automatiseering vajab. Töökoha ja serveri jaotuse kohta vaata [CLI ja serveriagent](/et/docs/cli-and-server-agent).

<a id="license-check"></a>

## Mida litsentsikontroll saadab

`rdc` küsib kontoserverilt litsentsi, kui rakendus luuakse, kopeeritakse, teisaldatakse või taastatakse. Masin uuendab seda ise, umbes iga 30 päeva järel või koopia puhul umbes iga 4 päeva järel. Ilma kontota saadav litsents uueneb iga 48 tunni järel. Töötavad rakendused seda ühendust ei vaja.

| Saadetakse | Eesmärk | Säilitatakse |
|---|---|---|
| Masina kood: räsi riistvara ID-st, süsteemi ID-st ja võrgukaartide aadressidest | Siduda litsents masinaga ja lugeda masinaid | 13 kuud pärast viimast kasutust |
| CPU-de arv | Kontrollida paketi masinasuurust | 400 päeva |
| Rakenduse ja selle originaali ID, kas tegu on originaali või koopiaga, ning soovitud suurus | Väljastada õige litsents | Litsentsiajaloos 13 kuud pärast rakenduse viimast litsentsi või sama kaua kui ajalugu, kui rakendusele pole organisatsiooni salvestatud. Ülejäänu 400 päeva |
| Rakenduse ID koos organisatsiooniga, kellele see kuulub | Kliendi enda andmete taastamine igal ajal ja kaitse väärkasutuse eest | Seni kuni konto on olemas, seejärel 24 kuud ID kontrollsumma ilma kontota. Free License puhul pole ID-l lõppkuupäeva: üks selline litsents rakenduse kohta |
| Salvestuse ID | Siduda litsents sellega | 400 päeva |
| Rakendustel, mis ei ole üks krüptitud ketas, näiteks Kubernetes: salvestuse tüüp, suurus, muutmisaeg ja pääsuõigused. Muidu krüptitud ketta ID | Märgata mujal kasutatavat litsentsi | Ei säilitata |
| Sisse logitud konto | Teada, kes küsis | 400 päeva |
| Kas töö on uus või taastamine ja millise rakenduse oma | Taastamine ei oota kunagi | Ei säilitata |
| Kas `rdc` töötab tehisintellekti agendi jaoks | Masin märgitakse agendi omaks | Sama kaua kui masin |
| Uuendamisel praegune litsents või selle kuupäevad | Tõendada uuendamist ja jätta vahele see, mille aeg pole käes | Ei säilitata |
| `rdc` versioon | Keelduda liiga vanadest versioonidest | Ei säilitata. Free License puhul 3 aastat koos nõustumisega |
| Ainult Free License puhul nõustumine tingimustega ja kinnitus suletud riikide kohta | Tõend | Nõustumine 3 aastat, kinnitus 5 aastat selle andmise aasta lõpust |

IP-aadressi litsentsiga ei salvestata. Free License puhul säilitatakse selle võtmega räsi 72 tundi. Aadressi riik otsustab, kas uus litsents on seal võimalik. Seda riiki säilitame sama kaua kui kinnitust. Vaata [Suletud riigid](/et/docs/installation#closed-countries).

Litsentsipäring ei sisalda masinate ja rakenduste nimesid ega failide sisu. Eraldi kirjutab `rdc` teie organisatsiooni [tegevuslogi](/et/docs/account-security-activity): masina ja rakenduse nimi, käsk, selle tulemus ja veatekst, mida säilitatakse kolm kuud. [Oma kontoserveri](/et/docs/on-premise) puhul suhtlevad masinad ainult selle serveriga.

## Kuidas tasulised paketid algavad, uuenevad ja lõpevad

Tasulised paketid algavad kohe ja nende eest esitatakse arve. Maksetähtaeg on 14 päeva ning kui arve on umbes 7 päeva pärast seda veel tasumata, läheb konto tagasi juba tasutud paketile, muul juhul tasuta paketile. Kui ettevõtja tellib kontoportaalis aastase tellimuse ega ole meile kunagi ühtegi arvet tasunud, algab tema esimene litsents varasema lõppkuupäevaga, mille tellimisleht nimetab. Makse annab litsentsile täieliku kestuse alates esimesest päevast. Tasulistel pakettidel prooviperioodi ei ole. Sertifitseeritud Rediacci partner saab väljastada testlitsentsi kliendile, kes kaalub tõsiselt Enterprise'i: kuni 30 päevaks kuni 10 masinale, üks kord kliendi kohta.

Kuupakett pikeneb arve alusel. Järgmise kuu arve tuleb 14 päeva enne tasutud kuu lõppu ja selle maksetähtaeg on tasutud kuu viimane päev. Omanikud ja administraatorid saavad meeldetuletusi e-postiga. Alates maksetähtajast näitab ka portaal neile, kui palju on tasumata, pangaandmeid ja päeva, mil pakett muutuks.

Ka ettevõtte aastane pakett pikeneb arve alusel. 60 päeva varem saadetud e-kiri nimetab järgmise aasta hinna. Arve tuleb 30 päeva enne tasutud aasta lõppu ja selle maksetähtaeg on tasutud aasta viimane päev. Eraisiku aastane pakett lõpeb oma aasta möödudes: umbes kuu aega varem tuleb e-kiri ning sellest ajast saab sama paketi uuesti tellida, ilma et tasutud päevad kaotsi läheksid.

Kui teenuse kasutustingimused muutuvad, jätkub tasutud pakett aktsepteeritud versiooni alusel kuni tasutud perioodi lõpuni. Järgmise perioodi arve esitatakse siis, kui omanik või administraator on uue versiooniga nõustunud.

Tasuta pakett (registreeritud konto tasuta) on iga uue konto algus ja püsiv põhi. Konto naaseb sinna, kui tasuline tellimus lõpeb tühistamise või tasumata arve tõttu. Töötavad hoidlad töötavad edasi pärast tellimuse lõppu. Mis peatub ja millal, vaata [Mida iga toiming vajab](/et/docs/subscription-licensing-operations).

Edge'i ja Stable'i kanalil on sama konto, samad paketid ja samad piirangud. Vaata [Väljalaskekanalid](/et/docs/release-channels).

## Tellimine, hinnad ja käibemaks

Tellimisleht küsib, kes tellib: ettevõte, avaliku sektori asutus või muu organisatsioon või eraisik. Tellimisnupu kohal näitab see paketti, litsentside arvu, arveldusperioodi, hinda, käibemaksu ning seda, millal pakett pikeneb või lõpeb. Valuuta määrab arveldusriik: euro Euroopa Liidus, Islandil, Liechtensteinis, Norras, Šveitsis, Ühendkuningriigis, Andorras, Monacos, San Marinos ja Vatikanis, mujal USA dollar. Kui riigis on mitu valuutat, saab valida tellimislehel ja menüüs **Asukoht ja keel**. Hind tuleb siis selle valuuta hinnakirjast ja käibemaks arveldusriigist. Makstud periood säilitab oma valuuta. Arved tasutakse pangaülekandega.

| Kes tellib | Näidatud hind | Käibemaks arvel |
|---|---|---|
| Ettevõte teises ELi riigis, käibemaksukohustuslase number kinnitatud | Ilma käibemaksuta | Puudub, ettevõte deklareerib selle ise (pöördmaksustamine) |
| Ettevõte väljaspool ELi | Ilma käibemaksuta | Puudub, välja arvatud juhul, kui riigi või osariigi õigus nõuab seal maksu; seda näidatakse enne tellimist |
| Iga muu ettevõte | Ilma käibemaksuta | Lisandub ja seda näidatakse enne tellimist |
| Eraisik ELis | Koguhind koos käibemaksuga | Sisaldub hinnas ja on arvel märgitud |
| Eraisik väljaspool ELi | Koguhind | Selle riigi maks, kui see tuleb tasuda, arvel näidatud |

Eraisikud saavad tellida Professionali ja Businessi kuu või aasta kaupa. Leht [Kus Rediacc on saadaval](/et/availability) näitab iga riigi kohta, mida ettevõtted ja eraisikud saavad tellida ning miks miski pole veel võimalik. Enterprise, hinnapakkumised, tehisintellekti krediidid, hoolduspoliitikad ja tasulised teenused on ainult ettevõtetele ja muudele organisatsioonidele. [Hinnaleht](/et/pricing) näitab valiku **Eraisik (käibemaksuga)** all koguhinda iga ELi riigi kohta. Sellel lehel olevad ettevõtete hinnad on ilma käibemaksuta.

Lisalitsentsid või üleminek Professional-paketilt Business-paketile kehtivad kohe. Arve esitatakse ainult vahe eest tasutud perioodi järelejäänud päevade kohta ja perioodi lõpp jääb samaks. Kui see arve jääb tasumata, võetakse tagasi ainult muudatus ja tasutud pakett jätkub. Üleminek kuuarvelduselt aastasele alustab uut perioodi ja tasutud kuu kasutamata päevad arvatakse uuest arvest maha. Litsentside arvu saab vähendada alates järgmisest perioodist kasutajatoe kaudu.

## Ülesütlemine ja taganemine

Tasulise paketi saab igal ajal üles öelda. See kehtib juba tasutud perioodi lõpuni ja rohkem arveid ei esitata. Selleks on kolm võimalust:

1. Omanik ütleb paketi üles portaali tellimuse lehel (**/account/subscription**). Kuni viimase päevani saab ülesütlemise seal tagasi võtta.
2. Leht [Ütle lepingud üles siin](/et/cancel-contract) töötab sisse logimata. Selle link on veebisaidi iga lehe lõpus.
3. E-kiri aadressile [contact@rediacc.com](mailto:contact@rediacc.com).

Portaal ja leht kinnitavad kättesaamise kohe e-posti teel koos kuupäeva ja kellaajaga. Pärast lehel tehtud avaldust saab ka konto omanik e-kirja nupuga, mis selle täidab. Ilma nuputa teeb seda inimene ja avaldus kehtib selle saabumise hetkest.

Eraisik saab tellimusest ka 14 päeva jooksul põhjust esitamata taganeda, portaalis või lehel [Taganen lepingust](/et/withdraw-contract). Makstud raha tuleb 14 päeva jooksul pangaülekandega tagasi. Kasutuspäevade eest võetakse tasu ainult siis, kui klient palus tellimisel alustada enne nende 14 päeva lõppu. Kontol on seejärel pakett, mis oli enne tellimust. Pärast taganemist algab sama isiku järgmine pakett siis, kui tema makse on laekunud.

## Litsentside kontrollimine ja värskendamine

Näita tellimuse olekut või ühe masina olekut:

```bash
rdc plan status
rdc plan status -m <machine>
```

Värskenda ühe hoidla litsentsi masinas:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Viide `--repo` peab lahenduma kohalikus `rdc` konfiguratsioonis. Hoidlast, mis on masinas leitud, kuid puudub konfiguratsioonis, teatatakse tõrkena. Paigaldatud litsentsi üksikasjade, uuenduse oleku kaasa arvatud, jaoks käivita `rdc machine status <machine> --licenses`.

## Testlitsentsid

Konto seadete vahekaart Test licenses (**/account/eval-licenses**) loetleb organisatsioonile väljastatud testlitsentse, tavaliselt Rediacci partneri poolt kontseptsiooni tõestuse jaoks. Iga rida näitab väljaannet, väljastuskuupäeva, aegumist koos allesjäänud päevadega ja olekut. **Laadi alla** salvestab aktiivse testlitsentsifaili ja on pärast aegumist keelatud. Aegumine on kõva peatus. E-posti hoiatused järgivad testlitsentsi aegumise eelistust lehel [Portaali teated ja e-posti teavitused](/et/docs/portal-notifications).

## Soovita ja teeni

Kui programm on avatud, leiavad ärikliendid portaalis lehe **/account/refer**. Seal on isiklik link ja lühike jagamistekst. Leht nimetab auhinna, milleks on summa arvelt maha või rohkem hoidlaid, ja ka kutsutu võib saada auhinna. Reeglid ütlevad, millal auhind tuleb ja kas on ülempiir. Auhinda pole oma kontode või ettevõtte eest ega inimese eest, kelle on tutvustanud Rediacci partner. Uut kutsutut võib esmalt kontrollida inimene.

Arvelt maha minev summa toimib kahel viisil. Kutsutule on see allahindlus, mis vähendab hinda enne käibemaksu. Linki jaganud kliendile on see auhind: käibemaks arvutatakse täishinnalt ja auhind läheb maha kogusummast. Arve näitab seda kogusumma all. Auhind on summa USA dollarites. Eurodes arve näitab sama väärtust eurodes, euro hinnakirja kursiga. Kui arve on väiksem, läheb ülejääk kaotsi.

Klient, kes kuulis Rediaccist partnerilt, saab sisestada partneri koodi tellimuse lehel. Seal näidatud tähtaeg algab ettevõtte esimesest registreerimisest, mitte iga konto omast. See ei ole sooduskood.

## Seotud

- [Masinad ja klastrid](/et/docs/subscription-licensing-slots)
- [Mida iga toiming vajab](/et/docs/subscription-licensing-operations)
- [Litsentsi uuendamine masinates](/et/docs/subscription-licensing-renewal)
- [Litsentsiahelad ja delegeerimine](/et/docs/license-chain)
- [Kohapealne paigaldus](/et/docs/on-premise)
