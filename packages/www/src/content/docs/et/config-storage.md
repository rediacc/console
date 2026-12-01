---
title: Konfiguratsioonisalv
description: Kliendipoolselt krüpteeritud konfiguratsioonisünkroonimine avamisvõtmete, kinnitusvõtmete ja taastekomplektiga
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: et
sourceHash: "d7d21ab1892d2c84"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Konfiguratsioonisalv

Konfiguratsioonisalv hoiab organisatsiooni CLI konfiguratsioonid seadmete ja meeskonnaliikmete vahel sünkroonis. Üks organisatsiooni võti krüpteerib kõigi meeskondade konfiguratsioonid seadmes ning server salvestab ainult šifreeritud teksti. Server ei hoia organisatsiooni võtit kunagi, mistõttu ta ei dekrüpteeri ühtegi konfiguratsiooni. Jaotis [Turvalisus](#security) selgitab täpselt, mille vastu see kaitseb ja mille vastu mitte.

## Kuidas võtmed kokku sobivad

- **Organisatsiooni võti.** Üks võti organisatsiooni kohta avab kõik konfiguratsioonid. Igal liikmel on oma pitseeritud koopia.
- **Isiklik võtmepaar.** Igal liikmel on isiklik võtmepaar. Organisatsiooni võti pitseeritakse selle avaliku poole jaoks ning liikme avamisvõtmed avavad privaatse poole.
- **Avamisvõtmed.** PRF-i toetav passkey või taastekood. Mis tahes üks liikme avamisvõtmetest avab konfiguratsiooni.
- **Kinnitusvõtmed.** Mis tahes passkey. Kinnitusvõti allkirjastab ohtlike käskude kinnitusi ega ava kunagi konfiguratsiooni.

## Avamisvõtmed ja kinnitusvõtmed

| Roll | Millised passkey'd | Mida see teeb |
|------|----------------|--------------|
| **Avamisvõti** | Passkey, mis suudab anda PRF-saladuse: YubiKey või muu FIDO2 turvavõti, telefon QR-koodi kaudu, iCloudi võtmehoidja, Google Password Manager, 1Password | Avab konfiguratsiooni |
| **Kinnitusvõti** | Mis tahes passkey, ka Bitwarden | Kinnitab ohtlikke toiminguid allkirjaga |
| **Taastekood** | Loodud kood kujul `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` prinditud või alla laaditud komplektis | Avab konfiguratsiooni, kui passkey'd pole käepärast |

Vaikimisi teeb üks passkey mõlemat, kui ta saab avada. Liige võib nõuda enda jaoks eraldi kinnitusvõtit ja organisatsioon võib nõuda seda kõigile, nii et avatud sülearvuti üksi ei kinnita kunagi ohtlikku käsku.

Iga liige hoiab taastekoodi ja lisab teise avamisvõtme, näiteks turvavõtme telefoni kõrvale, et ühe seadme kaotus ei tähendaks lukku jäämist. Avamisvõtmeid lisatakse ja eemaldatakse konfiguratsioonisalve lehel ilma midagi uuesti krüpteerimata. Organisatsioon, kes soovib ainult riistvaralist avamist, lülitab sisse poliitika **passkey nõutav**, mis lubab ainult passkey'sid ja taastekoode.

Avamine on seadmepõhine: uus seade avatakse üks kord ning pärast seda töötavad igapäevased CLI toimingud ilma passkey puudutuse või taastekoodita.

## Eeltingimused

- Kontol lubatud **kaheastmeline autentimine**
- **Avamisvõti**: PRF-i toega passkey pakkuja seadmes või telefon QR-koodi kaudu
- **Brauser**: Chrome 133+, Edge 133+, Firefox 130+ või Safari 17+

## Seadistamine

1. Ava külgribal **Konfiguratsioonisalv** ja klõpsa **Seadista konfiguratsioonisalv**.
2. Nõuete kontrollnimekiri kontrollib brauserit, 2FA-d ja seansi olekut.
3. Registreeri avamisvõti ja klõpsa seejärel **Loo konfiguratsioonihoidla**. Brauser loob organisatsiooni võtme ja isikliku võtmepaari ning pitseerib mõlemad enne, kui miski serverini jõuab.
4. Salvesta **taastekomplekt**. Seadistus ei lõpe ilma selleta.
5. Lisa teine avamisvõti ja kinnitusvõti, kui organisatsioon nõuab eraldi võtit.

### Telefon QR-koodi kaudu

Töölaud, millel pole kohalikku PRF-autentikaatorit, võib kasutada telefoni: brauser näitab QR-koodi, telefon kinnitab passkey päringu WebAuthn hübriidi kaudu ja PRF-tulemus avab nagu kohalik passkey. Kui PRF-tulemus võtit ei ava, palub leht passkey uuesti registreerida, mitte ei teata dekrüpteerimisveast. Hübriid-PRF vajab iOS 18.4+ või uuemat Androidi.

### Taastekomplekt

Iga liige saab registreerimisel taastekomplekti: hoidla nime, konto e-posti, loomise kuupäeva, koodi gruppidena, koodi QR-i ja taastamise sammud. Salvestamise kontroll küsib enne registreerimise jätkamist koodi viimast 4 märki või selle QR-i skannimist. Taastekoodiga avamine teavitab kõiki hoidla liikmeid ning liige jätab koodi alles või asendab selle.

### Turvavõrk

Server keeldub avamisvõtme kustutamisest, liikme eemaldamisest või liikme lahkumise vastuvõtmisest, kui hoidlasse jääks alla kahe võtmehoidja ja taastekoodi poleks. Masinasaladusi ja agendilube võtmehoidjatena ei arvestata. Kui viimane võtmehoidja kaotab kõik avamisvõtmed ja komplekti, ei saa hoidlat taastada.

## PRF-pakkuja ühilduvus

| Pakkuja | Avamisvõti (PRF) | Kinnitusvõti | Platvormid |
|----------|:----------------:|:------------:|-----------|
| YubiKey / FIDO2 turvavõtmed | ✅ | ✅ | Windows 11, macOS, Linux |
| iCloudi võtmehoidja | ✅ | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | ✅ | Android |
| 1Password | ✅ | ✅ | Android, iOS |
| Dashlane | ✅ | ✅ | Platvormideülene |
| Bitwardeni laiendus | ❌ | ✅ | Platvormideülene |
| Windows Hello | ❌ | ✅ | Windows |

## Kinnitused

Ohtlik käsk on käsk, mis muudab või kustutab andmeid masinas või repositooriumis.

- **Turvarežiim (vaikimisi).** Iga ohtlik käsk küsib ühe puudutuse kinnitusvõtmega. Kinnitus katab täpselt selle käsu, ühe korra: muudetud parameeter või teine käivitus küsib uuesti.
- **Dangerously allow.** Vaikimisi väljas; organisatsiooni omanik või administraator lülitab selle organisatsioonile sisse. Liige lülitab selle seejärel ühe kinnitusega sisse 15 minutiks kuni 8 tunniks. Ribaviide püsib igal lehel kuni lõpuni ning režiim lõpeb varem, kui konfiguratsioon lukustub.
- **Küsib alati.** Muudatused grand-repositooriumides, kogu repositooriumi kustutamine ja iga tehisintellekti pakutud käsk küsivad kinnitust igas režiimis.
- **Ajastatud rutiinid.** Turva- ja CVE-kontrollid, varundused ja tervisekontrollid jooksevad ise ainult nende parandustüüpide jaoks, mille administraator on nende jaoks kinnitanud, ja nende jaoks kinnitatud masinatel ja repositooriumidel. Kõik muu ootab inimest.

## Liikmed

Liikmeid hallatakse jaotises **Konfiguratsioonisalv → Liikmed**.

- **Liikme lisamine.** Uus liige loob brauseris isikliku võtmepaari. Administraatori avatud brauser pitseerib sellele organisatsiooni võtme.
- **Kinnituskood.** Liikmete leht näitab iga liikme kohta lühikest kinnituskoodi ning liige näeb sama koodi oma võtmelehel. Kahe võrdlemine kinnitab, et serveri väljastatud võti on liikme enda oma.
- **Liikme eemaldamine.** Liikme võtmed ja tokenid kustutatakse kohe (vajalik 2FA ja uuesti autentimine). Pärast järgmist võtmevahetust ei saa ta midagi.

Hoidla konfiguratsioonid on meeskonniti piiritletud ja see piiritlus on **serveripoolne ligipääsukontroll, mitte krüptograafiline isolatsioon**: üks organisatsiooni võti krüpteerib kõigi meeskondade konfiguratsioonid ning server jõustab, milliseid meeskondi liige lugeda tohib.

## Võtmevahetus

Organisatsiooni võtme vahetamine (konfiguratsioonisalve lehel või käsuga `rdc vault rotate-key`):

- Pitseerib uue võtme automaatselt igale praegusele liikmele. Liikmed säilitavad oma avamisvõtmed ja taastekoodi ning uut kutset ei vaja.
- Krüpteerib iga konfiguratsiooni, selle ajaloo ja poliitika uuesti ning asendab serveri enda saladuse.
- Ei anna eemaldatud liikmetele midagi.
- Lõpetab masinasaladused ja agendiload, mis antakse uuesti välja.

Organisatsioon võib selle asemel valida **uuesti kutsumise pärast võtmevahetust**: uus võti läheb ainult administraatorile ja iga teine liige liitub uuesti kutse kaudu.

## Pealdiseta CLI registreerimine

Brauserita masin (server, CI-käivitaja, isehostitud käsuteenus) registreeritakse masinasaladusega:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Nõuded:

- **Masinasaladus**, mis luuakse masinasaladuste lehel, kui hoidla on avatud. `RM1-` saladus kuvatakse ühe korra koos oma ID-ga ja selle ulatus on organisatsioon, meeskond või üks konfiguratsioon.
- **API token skoobiga `config:enroll`**.

Saladus tuleb muutujast `REDIACC_MACHINE_SECRET`, muidu standardsisendist, muidu peidetud küsimusest; see ei ole kunagi käsurea argument. Masinasaladus tegutseb liikmena, kes selle lõi, ja selle tühistamine masinasaladuste lehel peatab uued registreerimised ja selle tokenid.

## Kuidas võtmed CLI-ni jõuavad

`rdc vault enable` annab CLI-le seadmevõtme konto serveri kaudu. CLI ja brauser ei räägi kunagi omavahel, nii et see töötab ühtmoodi brauserita serveris, WSL-is koos Windowsi brauseriga või telefoniga.

1. Logi CLI-sse sisse käsuga `rdc auth login`. Server seob päringu selle kontoga.
2. CLI prindib lingi ja **sidumiskoodi**, näiteks `7KQ2-M9XD-P4RT`. Link hoiab oma saladusi `#` järel, mida brauserid serverile kunagi ei saada.
3. Ava link brauseris, kus on sisse logitud sama konto, ja sisesta terminalis näidatud sidumiskood.
4. Ava avamisvõtmega. Brauser pitseerib CLI jaoks seadmevõtme ja server edastab ploki, mida ta lugeda ei saa.
5. CLI salvestab seadmevõtme operatsioonisüsteemi võtmehoidlasse ja teatab õnnestumisest.

Päring aegub 10 minuti pärast ja **Ctrl+C** CLI-s tühistab selle. Sidumiskood tuletatakse lingi sees olevast võtmest, nii et vahetatud link ei läbi võrdlust ja midagi ei vabastata.

## Lubamine ja võrguühenduseta lugemine

`rdc vault enable` ühendab aktiivse konfiguratsiooni hoidlaga. Kui hoidla on tühi, täidab lubamine selle kohaliku konfiguratsiooniga ja tõmbab tagasi, et tõendada edasi-tagasi tee. Kui hoidlas on juba sisu, ühitab lubamine sellega ja katkestab tegeliku lahknevuse korral, kui just `--force` pole antud.

Pärast lubamist hoiab konfiguratsioon krüpteeritud lugemisvahemälu:

- **Lugemine töötab võrguühenduseta**, stderr-is on aegumishoiatus, mis nimetab vahemällu salvestatud versiooni ja aega.
- **Kirjutamine vajab serverit ja ebaõnnestub suletult.** Kui kirjutav käsk õnnestus, on muudatus serveris.
- **Samaaegsed muudatused** kahelt masinalt lahendatakse tõmbamise, kordusrakenduse ja saatmisega, nii et mujal tehtud samaaegset muudatust üle ei kirjutata.
- **Kohalik konfiguratsioon** (ilma `remote` plokita) töötab täielikult võrguühenduseta.

## Mida sünkroonitakse

Sünkroonitakse kõik konfiguratsioonis, sealhulgas iga repositooriumi võrgu ID, välja arvatud need seadmekohased väljad: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier` ning sisselogimisväljad `account.accountServer` ja `account.e2ePublicKey`.

## Versioonid ja taastamine

Server hoiab iga konfiguratsiooni viimast 50 versiooni.

```bash
rdc vault versions
rdc vault restore <version>
```

Taastamine avaldab vana sisu uue versioonina praeguse peale ja iga seade saab selle järgmisel tõmbamisel.

## Brauseris

- Organisatsiooni võti jääb brauseri ühte taustatöölisse ega ole eksporditav. Üks avamine teenindab kõiki avatud vahelehti.
- Lehed näitavad saladusi maskeeritult. Korraga tehakse nähtavaks üks väärtus 2 minutiks.
- Konfiguratsioon lukustub soovi korral, väljalogimisel või pärast liikme valitud tegevusetuse aega (5 minutist 4 tunnini, vaikimisi 30), mille ülempiiri määrab organisatsioon. Lukustamine lõpetab ka käsusessioonid ja Dangerously allow.

## Turvalisus

**Mis on kaitstud.** Salvestatud konfiguratsioonid on konfidentsiaalsed serveri salvestusruumi ja koodi kompromiteerimise vastu: serveril pole organisatsiooni võtit, avamissaladust ega privaatvõtit. Iga konfiguratsioon on seotud oma hoidla, meeskonna ja versiooniga, nii et server ei saa ühtegi märkamatult välja vahetada ega muuta.

**Mida ükski lahendus ei suuda peatada.** Arendajatööriistad inimese enda avatud brauseris, leheküljel töötav skript, kui see on avatud, usaldamatu serveri pakutav pahatahtlik veebirakendus ja lehele ligipääsuga brauserilaiendid.

| Server saab | Server ei saa |
|---|---|
| Näha konfiguratsiooni ID-sid, meeskondi, versiooninumbreid, ajatempleid, plokkide suurusi, väljade arvu ja tüüpe ning kliendi IP-aadresse | Näha masinate, repositooriumide ega salvestusruumide nimesid (need on pimestatud) ega ühtegi konfiguratsiooni väärtust |
| Konfiguratsioone ja nende ajalugu tagasi lükata, edasi lükata või kustutada | Esitada ühe konfiguratsiooni sisu teise omana ega seda muuta nii, et seade seda ei märka |
| Anda vana versioon seadmele, mis pole kunagi uuemat näinud | Anda CLI-le versioon, mis on vanem kui juba nähtud versioon |

Muud kaitsemeetmed:

- **Kustutamine nõuab teadmist.** Kinnistatud väärtuse eemaldamine nõuab tõestust, et väärtust teati, nii et osalise ligipääsuga agent ei saa välju vaikselt maha jätta.
- **Pöörlevad tokenid.** Iga päring pöörab konfiguratsiooni tokenit; token on seotud esimese kasutuse IP-aadressiga ja aegub 7 päeva pärast.
- **Tühistamine.** Liikme eemaldamine kustutab tema võtmed ja tokenid kohe; juba alla tõmmatu jääb tema seadmesse ning järgmine võtmevahetus takistab alles hoitud võtmel hilisemaid versioone avada.

## Tõrkeotsing

| Viga | Põhjus | Lahendus |
|-------|-------|-----|
| PRF-i ei toetata | Passkey ei suuda anda PRF-saladust | Kasuta seda kinnitusvõtmena; ava PRF-pakkuja või telefoniga QR-koodi kaudu |
| X25519 ei toetata | Brauseri versioon on liiga vana | Uuenda versioonile Chrome 133+, Edge 133+, Firefox 130+ või Safari 17+ |
| Juba seadistatud | Organisatsioonil on hoidla olemas | Halda aadressil /account/config-storage |
| Token aegunud | 7 päeva tegevust pole või masin vahetas võrku | Uueneb sisselogimise kaudu; muidu käivita `rdc auth login` või `rdc vault enable` |
| Konfiguratsioon tuli tagasi vanema versiooniga | Server tagastas vanema koopia, kui see seade on juba näinud | Proovi uuesti ja teata, kui jätkub |
| Viimast liiget ei saa eemaldada | See lukustaks hoidla jäädavalt | Lisa kõigepealt teine liige |
| Kinnitus tagasi lükatud | Käsk muutus pärast kinnitust või kinnitust on juba kasutatud | Käivita käsk uuesti ja kinnita see |

## Seotud lehed

- [Turvamudel](/et/docs/security-model), kes mida näha saab, võtmete ulatus, kinnitused ja taastamine
- [Veebikonsool](/et/docs/web-console), avamine brauseris ja käskude käivitamine
- [Proxy ja Executor](/et/docs/proxy-and-executor), kuidas käsuteenus käsku täidab
