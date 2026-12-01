---
title: Turvamudel
description: Kes mida konfiguratsioonisalves näha saab, kuidas võtmete ulatus piiritletakse, kuidas ohtlikke käske kinnitatakse, millele agendid ligi pääsevad ja mida saab taastada.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: et
sourceHash: "40c46bd4e0729add"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Turvamudel

See leht selgitab, mida konfiguratsioonisalv kaitseb, milline võti mida avab, kuidas ohtlikke käske kinnitatakse ja millele iga helistajatüüp ligi pääseb. Seadistamise sammud leiad lehelt [Konfiguratsioonisalv](/et/docs/config-storage); sessioonide ja tokenite kohta vaata [Konto turvalisus ja API](/et/docs/account-security).

## Reegel

Üks organisatsiooni võti (CEK) krüpteerib kõigi meeskondade konfiguratsioonid. Server salvestab ainult šifreeritud teksti ega hoia kunagi CEK-i, liikme avamissaladust ega liikme privaatvõtit, nii et ta ei dekrüpteeri ühtegi konfiguratsiooni.

## Kes mida näha saab

![Võtmete hierarhia](/img/security-key-hierarchy.svg)

*Server hoiab SDK ja organisatsiooni paroolifraasi võtmeid; CEK-i avavad ainult liikmed.*

![Kes näeb konfiguratsiooni sisu](/img/security-who-can-see.svg)

*Mida iga ründajatüüp lugeda saab.*

Salvestatud konfiguratsioon on krüpteeritud kolmes kihis. Välimise ja sisemise kihi võtmeid haldab server. Keskmine kiht on konfiguratsiooni enda võti CEK-i all, mille avavad ainult liikmed: liikme avamisvõti avab tema isikliku privaatvõtme ja see avab tema pitseeritud CEK-i koopia.

| Ründajal on | Näeb konfiguratsiooni sisu | Miks |
|---|---|---|
| Ainult andmebaasi koopia | Ei | Konfiguratsiooniplokid asuvad objektisalves, mitte andmebaasis |
| Andmebaas ja objektisalv | Ei | Organisatsiooni paroolifraasi kiht vajab Workeri saladust ja CEK-i kiht liikme avamisvõtit |
| Serveri täielik kompromiteerimine | Ei | Serverikihid langevad, kuid serveris pole CEK-i, avamissaladust ega privaatvõtit |
| Eemaldatud liikme seade | Seda, mis on juba alla tõmmatud | Järgmine võtmevahetus ei anna talle midagi |
| Lekkinud agendi URL | Üks konfiguratsioon, selle kasutajana | Vt [Agendid ja kaug-MCP](#agents-and-remote-mcp) |

Server näeb endiselt metaandmeid (konfiguratsiooni ID-d, meeskonnad, versioonid, ajatemplid, plokkide suurused) ning võib päringuid tagasi lükata, edasi lükata või kustutada. Iga plokk on seotud oma salve, konfiguratsiooni, meeskonna ja versiooniga, nii et server ei saa ühtegi märkamatult välja vahetada ega muuta, ja CLI keeldub versioonist, mis on vanem kui juba nähtud versioon.

## Võtmete ulatus

![Võtmete ulatus](/img/security-key-scope.svg)

*Üks salv ja üks CEK organisatsiooni kohta; meeskonnad on ligipääsukontroll, mitte eraldi võtmed.*

- Üks konfiguratsioonisalv organisatsiooni kohta ja üks CEK salve kohta. Meeskonnad on serveripoolne ligipääsukontroll, mitte krüptograafiline isolatsioon.
- Igal liikmel on isiklik võtmepaar. CEK pitseeritakse selle avaliku poole jaoks ja iga liikme avamisvõti (PRF-i toega passkey'd ja taastekood) avab privaatse poole.
- Igal konfiguratsioonil on CEK-i all oma sisuvõti. Agendiluba kannab ühe konfiguratsiooni sisuvõtit, nii et sellega ei avane ükski teine.
- Iga konfiguratsiooni autoriseerimispoliitika on eraldi kirje CEK-ist tuletatud võtme all.
- Masinasaladus registreerib ühe pealdiseta masina ja tegutseb liikmena, kes selle lõi.

## Passkey rollid

| Roll | Passkey | Otstarve |
|---|---|---|
| Avamisvõti | PRF-iga passkey: turvavõti, telefon, iCloudi võtmehoidja, Google Password Manager, 1Password | Avab konfiguratsiooni |
| Kinnitusvõti | Mis tahes passkey, ka Bitwarden | Allkirjastab kinnitusi; ei ava kunagi konfiguratsiooni |

Üks passkey teeb vaikimisi mõlemat, kui ta saab avada. Liige või organisatsioon võib nõuda eraldi kinnitusvõtit. Iga liige hoiab taastekoodi ja teist avamisvõtit.

## Kinnitused

- **Turvarežiim (vaikimisi).** Üks puudutus ohtliku käsu kohta. Iga kinnitus allkirjastab täpselt selle käsu ja kehtib ühe korra.
- **Dangerously allow.** Organisatsioon lubab selle (vaikimisi väljas). Liige lülitab selle sisse 15 minutiks kuni 8 tunniks; kuni see on sees, näitab ribaviide seda, ja see lõpeb, kui konfiguratsioon lukustub.
- **Küsib alati.** Grand-repositooriumid, kogu repositooriumi kustutamine ja iga tehisintellekti pakutud käsk.
- **Ajastatud rutiinid.** Turva- ja CVE-kontrollid, varundused ja tervisekontrollid rakendavad ainult neid parandustüüpe, mille administraator on ette kinnitanud, nende jaoks kinnitatud masinatel ja repositooriumidel; kõik muu ootab inimest.

## Võtmevahetus

CEK-i vahetamine pitseerib uue võtme automaatselt iga praeguse liikme jaoks, krüpteerib iga konfiguratsiooni, selle ajaloo ja poliitika uuesti ning asendab serveri enda saladuse. Eemaldatud liikmed ei saa midagi. Administraatorid võrdlevad iga liikmega lühikest kinnituskoodi, et veenduda, et server andis välja liikme tegeliku võtme. Organisatsioon võib selle asemel valida, et iga liige kutsutakse pärast võtmevahetust uuesti.

## Käsuteenus

Käsuteenus täidab käske [veebikonsooli](/et/docs/web-console) jaoks (vt [Proxy ja Executor](/et/docs/proxy-and-executor)).

- Brauser kontrollib teenuse allkirjastatud võtit, mis on kinnitatud veebirakendusse ja CLI-sse, enne kui ta sellele midagi pitseerib.
- See, mida brauser pitseerib, on seotud sessiooni, organisatsiooni ja sihtmärgiga. Sessioonid lõpevad 30 minuti tegevusetuse järel ja hiljemalt 8 tunni pärast.
- Iga käsk ja selle väljund on pitseeritud otsast lõpuni. Hostitud teenus saab ainult selle, mida iga käsk vajab, ning järelevalveta töö saab ainult selle jaoks kinnitatud masinad ja repositooriumid.
- Masin, mille hosti identiteeti pole registreeritud, lükatakse tagasi, kuni administraator selle ühe korra registreerib (skannimine, siis kinnitamine).

Hostitud teenus näeb ainult seda, mida üks käsk vajab, ja seda mõne minuti jooksul. Isehostitud teenus ja CLI töötavad organisatsiooni enda hostidel, nii et ükski Rediacc süsteem ei näe saladust.

## Masinaligipääs

Inimesed jõuavad masinateni lühiealiste masinapääsmetega: umbes 8-tunnised SSH-sertifikaadid autoriteedilt, mida administraatorid hoiavad. Eemaldatud liige kaotab masinaligipääsu, kui tema pääse aegub, või kohe hädakatkestuse kaudu.

## Agendid ja kaug-MCP

![Kaug-MCP voog](/img/security-remote-mcp-flow.svg)

*Kliendi kõne läbib MCP Workeri organisatsiooni executorini; aegunud luba saadab kliendi uuesti autoriseerima.*

Agendiluba on võtmehoidja kaug-MCP URL-i taga. See kannab ühe konfiguratsiooni sisuvõtit ning loa enda meeskonnakonfiguratsiooni ja organisatsioonitaseme konfiguratsiooni poliitikavõtmeid, mitte kunagi CEK-i, nii et agent loeb täpselt seda, mida loeb tema inimene.

- **Eluiga.** URL kehtib vaikimisi 7 päeva ja kuni 30 päeva, seejärel aegub või tühistatakse. Aegunud luba lükatakse tagasi ja klient autoriseerib uuesti.
- **Ulatus.** Luba ulatub ühe konfiguratsioonini ja kuulub ühte regiooni (eu, us või asia). Teise regiooni esitatud URL lükatakse tagasi õige regiooni nimetamisega ja seda ei edastata kunagi. On-premise paigaldused on üks regioon.
- **Poliitika.** Agent tegutseb ainult seal, kus inimese nõusolek ja poliitika lagi seda mõlemad lubavad, ning iga tema pakutud ohtlik käsk ootab inimese kinnitust. Agent ei saa poliitikat muuta, saladuste väärtusi lugeda ega oma luba laiendada.
- **Kahju ulatus.** Lekkinud URL tegutseb selle kasutajana oma ühel konfiguratsioonil, kuni see aegub või tühistatakse.

Tööriista väljund jõuab mudelipakkujani, kelle kasutaja ühendab ja keda Rediacc ei vali.

### On-premise

Teel pole Cloudflare'i. Pilve Workeri saladused muutuvad kliendi hostis keskkonnamuutujateks või konfiguratsiooniks, nii et hostile ligipääs asendab ülaltoodud tabeli Workeri saladuse piiri ning tööriistakõned jooksevad kliendi enda käsuteenusel.

## Poliitika

![Poliitika lagi](/img/security-policy-ceiling.svg)

*Agent tegutseb ainult seal, kus inimese nõusolek ning organisatsiooni ja meeskonna poliitika ühisosa seda mõlemad lubavad.*

Poliitika on eraldi kirje, mis pitseeritakse iga konfiguratsioonikirje kohta autenditud andmetega, mis seovad salve, konfiguratsiooni, meeskonna, versiooni ja võtmepõlvkonna. Server ei saa seda lugeda ning uuesti esitatud või välja vahetatud kirje ei läbi oma terviklikkusemärgendi kontrolli.

Organisatsiooni poliitikat kirjutab ainult organisatsiooni omanik või administraator ja meeskonna poliitikat ainult meeskonna administraator (või omanik või administraator). Kirjutamine nõuab 2FA-d, tõstetud õigustega sessiooni ja kinnitust. Seda loevad kõik liikmed ja iga neid teenindav käsuteenus. Võti, mille organisatsioon lukustab, jäetakse meeskonna poliitikas arvestamata.

## Brauseris

- CEK jääb ühte taustatöölisse ja seda ei saa eksportida.
- Lehed näitavad saladusi maskeeritult ja avavad korraga ühe väärtuse 2 minutiks.
- Range sisuturbepoliitika lubab skripte ainult veebirakenduse enda päritolust.

Mida ükski lahendus ei suuda peatada: arendajatööriistad inimese enda avatud brauseris, leheküljel töötav skript, kui see on avatud, usaldamatu serveri pakutav pahatahtlik veebirakendus ja lehele ligipääsuga brauserilaiendid.

## Mida saab taastada

![Avamise ja taastamise teed](/img/security-unlock-recovery.svg)

*Iga avamismeetod lõpeb CEK-iga ja taastekomplekt on kohustuslik.*

| Olukord | Taastamine |
|---|---|
| Seade kadunud | Ava teise avamisvõtmega, seejärel lisa asendus |
| Avamisvõtmed kadunud | Ava taastekomplektiga, seejärel registreeri uus passkey |
| Komplekt kadunud | Loo see uuesti toimivast avamisvõtmest; vana väljatrükk lakkab töötamast |
| Kõik kadunud | Omanik või administraator lisab liikme uuesti |
| Viimane võtmehoidja kaotab kõik | Taastamatu, mistõttu küsitakse teist avamisvõtit ja teist võtmehoidjat |
| Liige eemaldatud | Tema võtmed ja tokenid kaovad kohe; järgmine võtmevahetus ei anna talle midagi |

Server keeldub avamisvõtme kustutamisest, liikme eemaldamisest või liikme lahkumisest, kui järele jääks alla kahe võtmehoidja ja taastekoodi poleks.
