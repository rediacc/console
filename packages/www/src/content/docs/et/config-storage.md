---
title: Konfiguratsioonisalv
description: Kliendipoolselt krüpteeritud konfiguratsioonisünkroonimine passkey ja taastekomplektiga avamisega
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: et
sourceHash: "6cb4107b7f2f0e45"
sourceCommit: "b07dd84cca89956697c6a04cde34be57f4725dc9"
---

# Konfiguratsioonisalv

Konfiguratsioonisalv sünkroonib CLI konfiguratsiooni seadmete vahel. Konfiguratsioonid krüpteeritakse seadmes sisukrüpteerimisvõtmega (CEK), mida server kunagi ei oma. Jaotis [Turvalisus](#security) kirjeldab täpselt, mille eest see kaitseb ja mille eest mitte.

## Avamismeetodid (võtmepesad)

Igal salvel on üks CEK, mis on iga avamismeetodi jaoks eraldi mähitud (sarnaselt LUKS-i võtmepesadele). Iga üksik pesa avab sama võtme ning pesasid saab lisada või eemaldada ilma andmeid uuesti krüpteerimata:

| Meetod | Mis see on | Märkused |
|--------|-----------|-------|
| **Passkey** | WebAuthn passkey PRF-laiendusega, selles seadmes või QR-koodi kaudu telefonis | Kõige tugevam valik; riistvarapõhine |
| **Taastekomplekt** | Genereeritud `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` kood, salvestatud prinditud või alla laaditud komplektina | Kohustuslik igale liikmele; kood kuvatakse ainult komplekti salvestamise ajal, seega hoia komplekt turvalises kohas |

**Masinasaladus** ei ole pesa: see registreerib pealdiseta masina (vt [Pealdiseta CLI registreerimine](#headless-cli-enrollment)) ega loe inimese jaoks salve avavaks viisiks.

Iga meetod läbib sama protsessi: pesa annab saladuse, mis kombineeritakse serveripoolse saladusega CEK-i lahtimähkimiseks. Kummastki poolest üksi ei piisa ja pesa saladus ei jõua kunagi serverisse. Mõlemal saladusel on piisavalt entroopiat, nii et serveril, mis hoiab mähitud võtit ja oma poolt mähkimisvõtmest, pole offline midagi arvata.

Pesasid hallatakse portaalis Konfiguratsioonisalve lehel. Organisatsioonid, kes soovivad ainult riistvarapõhist avamist, saavad lubada **nõua passkey** poliitika, mis keeldub mitte-passkey pesadest ja tühistab need kogu salve jaoks.

Avamine on seadmepõhine: sa avad salve uuel seadmel üks kord ja pärast seda toimivad igapäevased CLI toimingud (push/pull) ilma passkey'i puudutamata või taastekoodi sisestamata.

## Eeltingimused

- **Kahefaktoriline autentimine** on kontol lubatud
- **Passkey** meetodi jaoks: PRF-toega passkey-pakkuja, näiteks FIDO2 turvavõti (nt YubiKey), iCloud Keychain, Google Password Manager, 1Password või Dashlane, selles seadmes või telefonis QR-koodi kaudu
- **Brauser**: Chrome 133+, Edge 133+, Firefox 130+ või Safari 17+

PRF-nõue kehtib ainult passkey-pesa kohta. Taastekomplekt toimib igas toetatud brauseris.

## Seadistamine

1. Naviseeri külgribal **Konfiguratsioonisalv** ja klõpsa **Seadista konfiguratsioonisalv**
2. Nõuete kontrollnimekiri kontrollib brauserit, 2FA-d ja seansi olekut
3. Registreeri pääsuvõti ja klõpsa **Loo konfiguratsioonihoidla**. Pakkuja peab toetama PRF-i: puudutad turvavõtit kaks korda, üks kord registreerimiseks ja teist korda krüpteerimisvõtmete tuletamiseks.
   - **Taastekood** luuakse koos hoidlaga ja näidatakse ainult üks kord taastekomplektis. Salvesta komplekt enne hoidla loomist; ilma selleta seadistus ei lõpe.
4. Seadistus on valmis. CLI hoiab lukust avamise saladust sinu operatsioonisüsteemi võtmehoidlas.

Pääsuvõtme saab hiljem lisada Config Storage lehelt.

### Telefon QR-koodi kaudu

Lauaarvuti, millel pole kohalikku PRF-autentikaatorit, saab kasutada telefoni: brauser kuvab QR-koodi, telefon kinnitab passkey taotluse WebAuthn hübriidi kaudu ning PRF-tulemus avab salve nii nagu kohalik passkey. Passkey-pesa jätab meelde mandaadi ja transpordi, millega see registreeriti. Kui PRF-tulemus ei vabasta võtit, näiteks kuna telefon tagastas teistsuguse PRF-väljundi kui seade, mis passkey registreeris, palub leht passkey uuesti registreerida, selle asemel et näidata dekrüpteerimisviga. Hübriid-PRF vajab iOS 18.4+ või värsket Androidi.

### Taastekomplekt

Iga liige saab registreerimisel taastekomplekti ja seadistus ei lõpe enne, kui see on salvestatud. Komplektis on salve nimi, konto e-posti aadress, loomise kuupäev, kood rühmadena, koodi QR ja taastamise sammud. Salvestuskontroll küsib koodi viimast 4 märki või selle QR-koodi skannimist, enne kui registreerimine jätkub. Komplekti vahele jätta ei saa ning väljaprindi turvaline hoidmine on liikme enda vastutus.

- **Kaotatud passkey** taastatakse komplektiga ning seejärel registreeritakse uus passkey.
- **Kaotatud komplekt** genereeritakse uuesti töötava passkey abil; vana väljaprint lakkab töötamast.
- **Mõlemad kaotatud**: omanik või admin lisab liikme uuesti liikme üleandmise kaudu.

### Turvavõrk

Server keeldub pesa kustutamisest, liikme eemaldamisest ja liikme lahkumise vastuvõtmisest, kui salvele jääks pärast seda alla kahe võtmehoidja ja taastepesa puuduks. Võtmehoidja on eraldi kasutaja, kellel on kehtiva võtmegeneratsiooni passkey- või taastepesa; masinasaladused ja agendiload ei loe. Kaotatud väljaprint on serverile nähtamatu, seetõttu soovitab Konfiguratsioonisalve leht teist võtmehoidjat, kuni neid on ainult üks. Kui viimane võtmehoidja kaotab nii passkey kui ka komplekti, ei saa salve taastada.

## PRF-pakkuja ühilduvus

| Pakkuja | PRF tugi | Platvormid |
|----------|:-----------:|-----------|
| YubiKey / FIDO2 turvavõtmed | ✅ | Windows 11, macOS, Linux |
| iCloud Keychain | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | Android |
| 1Password | ✅ | Android, iOS |
| Dashlane | ✅ | Platvormideülene |
| Bitwarden laiendus | ❌ | Kasuta riistvaravõtit või mõnda muud passkey-pakkujat |
| Windows Hello | ❌ | Pole toetatud |

## Pealdiseta CLI registreerimine

Brauserita masin (server, CI-käitaja, käitaja teenus) saab liituda olemasoleva salvega masinasaladuse abil:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Nõuded:

- Portaali kaudu loodud **masinasaladus** (brauser hoiab võtit, kuni mähib selle saladuse alla, seega see samm ise ei saa olla pealdiseta). Portaal näitab `RM1-` saladust ainult üks kord koos selle id-ga; saladus kehtib organisatsiooni, ühe meeskonna või ühe konfiguratsiooni kohta
- **API-token `config:enroll` õigusega** kutse autentimiseks

Saladus võetakse muutujast `REDIACC_MACHINE_SECRET`, vastasel juhul standardsisendist, kui see tuleb torust, vastasel juhul peidetud küsimusest; see ei ole kunagi käsurea argument. Registreerimine on lugemistoiming: CLI toob saladuse avalikud KDF-parameetrid ja mähitud võtme, tuletab mähkimissaladuse lokaalselt ning mähib CEK-i seadmes lahti. See annab seadmele õiguse konfiguratsiooni dekrüpteerida ja sünkroonida; see ei muuda salve. Saladuse tühistamine portaalis peatab uued registreerimised sellega.

## Kuidas võtmed sinu CLI-ni jõuavad

`rdc vault enable` (ja `rdc vault rotate-key`) annavad avamissaladuse CLI-le kätte kontoserveri kaudu. CLI ja brauser ei suhtle kunagi otse, seega töötab see ühtmoodi brauserita serveris, WSL-is (kui brauser on Windowsis) ja telefonis.

1. Logi CLI esmalt sisse käsuga `rdc auth login`. Server seob päringu selle kontoga.
2. CLI loob lühiealise päringu ning kuvab lingi ja **sidumiskoodi**, näiteks `7KQ2-M9XD-P4RT`. Link hoiab kõike, mida see kannab, märgi `#` taga, mida brauserid serverile kunagi ei saada.
3. Ava link mis tahes brauseris, kus oled sisse logitud samal kontol. Teise konto päring lükatakse tagasi.
4. Sisesta sidumiskood oma terminalist, kui leht seda küsib. Avamisnupp jääb keelatuks, kuni kood klapib.
5. Ava pääsuvõtmega (selles seadmes või telefonis QR-koodi kaudu) või taastekomplektiga. Brauser pitseerib võtme CLI-le ning server edastab andmeploki, mida ta lugeda ei saa.
6. CLI dekrüpteerib andmeploki, salvestab saladuse operatsioonisüsteemi võtmehoidlasse (keyring) ja teatab õnnestumisest.

Päring aegub 10 minuti pärast. Selle tühistamiseks vajuta CLI-s **Ctrl+C**: CLI palub serveril lingi tühistada, mispeale see lakkab kohe töötamast, ja leht palub käsu uuesti käivitada. Kui see päring kohale ei jõua, jääb link kasutatavaks päringu aegumiseni. Kui link avatakse pärast aegumist või kui sisselogimise ümbersuunamine kaotas `#` järgse osa, käivita käsk uuesti.

Sidumiskood tuletatakse lingis olevast võtmest. Kui keegi vahetab lingi enda omaga välja, ei lange sinu terminalis olev kood kokku sellega, mida leht ootab, ja seega ei vabastata midagi.

See kaitseb lingi võltsimise ning sellise vahendaja eest, mis andmeploki asendab või võltsib. See ei kaitse serveri eest, mis levitab muudetud lehekoodi: avatava lehe serveerib kontoserver ja võtmed on sama turvalised kui see kood. Sama usaldus kehtib kõigile portaali lehtedele, mis konfiguratsioonivõtmega tegelevad.

## Lubamine ja võrguühenduseta lugemine

`rdc vault enable` ühendab aktiivse konfiguratsiooni salvega. Kui salv on tühi, **lubamine täidab selle sinu praeguse kohaliku konfiguratsiooniga**: kohalikud ressursid saadetakse (push) salve esimese versioonina ja seejärel tuuakse (pull) tagasi, et tõestada ringtee toimimist. Kui salves on juba sisu, lepitab lubamine seda selle asemel, et üle kirjutada (see katkestab tegeliku lahknevuse korral, kui sa ei kasuta `--force`).

Pärast lubamist hoiab konfiguratsioon täielikku **lugemise vahemälu**, mis on puhkeolekus krüpteeritud sama mehhanismiga nagu iga kohalik konfiguratsioon, nii et salv jääb kasutatavaks ka siis, kui kontoserver pole kättesaadav:

- **Lugemine toimib võrguühenduseta.** Vahemälus olev sisu edastatakse koos aegumishoiatusega stderr-is, märgistatuna vahemällu salvestatud versiooni ja ajatempliga (`cachedVersion` / `cachedAt`).
- **Kirjutamine nõuab serverit ja ebaõnnestub turvaliselt.** Võrguühenduseta kirjutusjärjekorda ei ole: kirjutamine, mis ei jõua serverini, lõpeb veaga, mis nimetab serverit. Kui kirjutuskäsk õnnestus, on muudatus serveris.
- **Samaaegsed muudatused kahest masinast** lahendatakse pull-replay-repush põhimõttel: server võtab vastu ainult pushi, mis on asendatava versiooni peal, ja kaotanud push mängitakse värske koopia peal uuesti läbi, nii et samaaegne muudatus mujal ei kirjuta sinu oma üle.
- **Kohalikku konfiguratsiooni** (ilma `remote` plokita) see kõik ei mõjuta ja see töötab täielikult võrguühenduseta.

## Mis sünkroonitakse

Konfiguratsiooni kõik sisu sünkroonitakse, sealhulgas iga repositooriumi võrgu ID, välja arvatud järgmised seadmepõhised väljad: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier` ning sisselogimisväljad `account.accountServer` ja `account.e2ePublicKey`. Sisse- ja väljalogimine toimub seadmepõhiselt.

## Versioonid ja taastamine

Server hoiab iga konfiguratsiooni viimast 50 versiooni.

```bash
rdc vault versions
rdc vault restore <version>
```

Taastamine avaldab vana sisu uue versioonina praeguse peal; versiooninumber ei liigu kunagi tagasi. Iga seade saab taastatud sisu järgmisel tõmbamisel (pull) ja taastamine registreeritakse auditilogisse.

## Võtme pööramine

Salve CEK-i pööramine mähib selle uude põlvkonda:

- **Taastekomplektid muutuvad pööramisel alati kehtetuks**, genereeri ja salvesta pärast seda uus
- Vana põlvkonda jäänud pesa märgitakse aegunuks, mitte ei ebaõnnestu arusaamatu dekrüpteerimisveaga
- Teiste liikmete konfiguratsioonitokenid tühistatakse ning seadmele, mis hoiab veel vana võtit, kuvatakse juhis uuesti aktiveerida käsuga `rdc vault enable`

## Liikmete haldamine

Konfiguratsioonisalv on organisatsioonipõhine. Liikmeid hallatakse veebiportaali kaudu:

- **Liikmete vaatamine**: Konfiguratsioonisalv → Liikmed
- **Liikme lisamine**: Praegu ainult CLI kaudu (veebi UI planeeritud)
- **Liikme eemaldamine**: Klõpsa eemaldamise nuppu Liikmete lehel (nõuab 2FA + uuesti autentimist)

Turvamehhanismid takistavad viimase aktiivse liikme eemaldamist või enda eemaldamist.

Salves olevad konfiguratsioonid on lisaks piiritletud meeskonna kaupa, kuid see piiritlus on **serveripoolne juurdepääsukontroll, mitte krüptograafiline isolatsioon**: üks organisatsiooniülene CEK krüpteerib kõigi meeskondade konfiguratsioonid ning server jõustab, milliseid meeskondi liige tohib lugeda.

## Masinasaladused

Masinasaladuste leht aadressil **/account/config-storage/machine-secrets** on selleks, et anda peata masinale, näiteks serverile, CI töötajale või täitja deemonile, ligipääs konfiguratsioonisalve juurde ilma pääsuvõtmeta (passkey). Masinasaladus tegutseb selle liikmena, kes selle lõi.

Peamised toimingud:

- **Loo masinasaladus** küsib sildi, näiteks `build-server-1`. Salv peab enne olema lukustamata, sest brauser mähib võtme uue saladuse alla. `RM1-` saladus ja registreerimiskäsk `rdc vault enable --machine-secret <id>` kuvatakse üks kord ning saladus antakse masinale üle stdin kaudu või muutujas `REDIACC_MACHINE_SECRET`, mitte kunagi käsureal.
- **Loe loendit.** Omanikud ja administraatorid näevad kõiki salve masinasaladusi, teised liikmed oma omi, igaühel viimane kasutus ning aktiivne või tühistatud olek.
- **Tühista** lõpetab saladuse ja sellest loodud konfiguratsioonimärgendid.

## Turvalisus

**Mis on kaitstud.** Salvestatud konfiguratsioonid on konfidentsiaalsed serveri salvestuse kompromiteerimise ja passiivse operaatori vastu. Iga blob on seotud oma salve, konfiguratsiooni, meeskonna ja versiooniga, seega ei saa server vahetada ühe konfiguratsiooni blobi teise vastu ega muuta seda avastamatult.

**Mis ei ole kaitstud.** Operaator, kes serveerib pahatahtlikku portaalikoodi, saab lugeda võtit brauseris. Operaator võib ka jätta seadmele, mis pole kunagi uuemat versiooni näinud, selle uusima versiooni edastamata.

| Server saab | Server ei saa |
|---|---|
| Näha konfiguratsioonide ID-sid, meeskondi, versiooninumbreid, ajatempleid, blobi suurusi, mitut välja konfiguratsioon kommiteerib ja iga välja tüüpi, ning kliendi IP-aadresse | Näha masina, repositooriumi ega salve nimesid (need on varjatud) ega ühtegi konfiguratsiooni väärtust |
| Keelduda, viivitada või kustutada konfiguratsioone ja nende ajalugu | Serveerida ühe konfiguratsiooni sisu teise omana või seda muuta ilma, et seade seda tuvastaks |
| Serveerida vana versiooni seadmele, mis pole kunagi uuemat näinud | Serveerida CLI-le versiooni, mis on vanem kui see, mida ta juba nägi: CLI keeldub sellest |

Muud kaitsemeetmed:

- **Jagatud võti**: dekrüpteerimiseks on vaja nii pesa saladust (seadmes) kui ka serveri saladust
- **Kustutamine nõuab teadmist**: kommiteeritud väärtuse eemaldamine konfiguratsioonist nõuab tõestust, et väärtus oli teada, nii et osalise juurdepääsuga agent ei saa vaikimisi välju kustutada
- **Pöörlevad tokenid**: iga päring pöörab konfiguratsioonitokenit; token on seotud selle esimese kasutamise IP-aadressiga ja aegub 7 päeva pärast
- **Tühistamine**: liikme eemaldamine kustutab korraga tema võtmepesad ja tokenid; see, mida ta juba oli tõmmanud, jääb tema seadmesse, ning CEK-i pööramine takistab tal säilinud võtmega hilisemaid versioone avamast

## Tõrkeotsing

| Viga | Põhjus | Lahendus |
|-------|-------|-----|
| PRF pole toetatud | Autentikaatoril puudub PRF-laiendus | Kasuta YubiKey, iCloud Keychain, 1Password, Dashlane või telefoni QR-koodi kaudu |
| X25519 pole toetatud | Brauseri versioon on liiga vana | Uuenda Chrome 133+, Edge 133+, Firefox 130+ või Safari 17+ |
| Juba konfigureeritud | Salv on sinu organisatsiooni jaoks olemas | Külasta /account/config-storage haldamiseks |
| Konfiguratsioonisalv pole seadistatud | Serveril puudub blob-salvestus | Võta ühendust administraatoriga R2/RustFS seadistamiseks |
| Token aegunud | Tegevust pole olnud 7 päeva või seade vahetas võrku | Uueneb automaatselt sisselogimise kaudu; kui sisselogimist pole salvestatud, käivita `rdc auth login` või `rdc vault enable` |
| Konfiguratsioon tuli tagasi vanema versiooniga | Server tagastas vanema koopia kui see, mida seade juba nägi | Kohalikult ei muutunud midagi; proovi uuesti ja anna sellest teada, kui see kordub |
| Viimast liiget ei saa eemaldada | Salv lukustaks end jäädavalt | Lisa esmalt teine liige |
| Aegunud pesa | Pesa pärineb enne viimast võtme pööramist | Lisa pesa uuesti (taastekomplekt tuleb pärast iga pööramist uuesti genereerida) |

## Seotud

- [Turvamudel](/et/docs/security-model), kes mida näha saab, võtmete ulatus, agendid ja mida saab taastada
- [Veebikonsool](/et/docs/web-console), salve avamine brauseris käskude käivitamiseks
- [Proxy ja käitaja](/et/docs/proxy-and-executor), kuidas avatud võti käitajale antakse
