---
title: Proxy ja käitaja
description: Kuidas brauseri ja õhukeste klientide käsud jooksevad läbi käsuteenuse, mis tõendab oma identiteeti ja näeb ainult seda, mida iga käsk vajab
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: et
sourceHash: "0d448b1249e0eae7"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Proxy ja käitaja

Vaikimisi töötab `rdc` operaatori masinas tema konfiguratsiooni ja SSH-võtmetega ning ühendub serveritega otse. Proxy-mudel jagab selle kaheks: õhuke klient ja **käsuteenus** (executor), mis töö ära teeb. [Veebikonsooli](/et/docs/web-console) nupp Käivita ja CLI lipp `--proxy` on mõlemad õhukesed kliendid ning räägivad sama võrguprotokolli.

## Käsu kavatsus

Õhuke klient saadab käsu kavatsuse: käsu identifikaatori (selle tee CLI lepingus, näiteks `repo up`) ja parameetrid. Käsuteenus otsib käsu samast lepingust, lahendab selle aluseks oleva serveripoolse funktsiooni peale ja käivitab selle oma SSH-ühenduse kaudu. Väljund voogedastatakse kliendile tagasi.

Käsuteenus on CLI ise, mis käivitatakse serverina käsuga `rdc serve`. Sellel on kaks paigutust:

- **`--mode daemon`**: töötab hostil, mida organisatsioon kontrollib, ja registreeritakse pealdiseta nagu iga CLI (vt [Konfiguratsioonisalv](/et/docs/config-storage)), nii et ta tuletab konfiguratsioonivõtme ise. SSH ei lahku kunagi organisatsiooni võrgust ja ükski Rediacc süsteem ei näe saladust.
- **`--mode container`**: töötab regiooni kaupa hostitavas organisatsiooni võtmega konteineris. Ta ei hoia konfiguratsioonivõtit ja saab ainult selle, mida iga käsk vajab.

## Sessioonid hostitud teenusega

Hostitud käsuteenus ei saa kunagi organisatsiooni võtit. Iga sessioon kulgeb nii:

1. **Tõendatud identiteet.** Teenus avab sessiooni oma identiteedivõtmega allkirjastatud pakkumisega. Brauser ja CLI kontrollivad allkirja oma koodi kinnitatud võtmete vastu ning kontrollivad sessiooni, organisatsiooni, sihtregiooni ja aegumist. Ümberkirjutatud pakkumine ei läbi kontrolli ja selle jaoks ei pitseerita midagi.
2. **Seotud sessioonivõti.** Klient ja teenus lepivad kokku sessioonivõtmes, mis on seotud sessiooni, organisatsiooni ja sihtmärgiga, nii et midagi, mis on ühe sessiooni jaoks pitseeritud, ei avane teises.
3. **Käsupõhine materjal.** Iga käsu jaoks pitseerib brauser käsu, selle kinnituse ja ainult need saladused, mida see käsk vajab (sihtmasina aadress ja SSH-võti, repositooriumi mandaat). Teenus loobub neist, kui käsk lõpeb.
4. **Pitseeritud väljund.** Väljund tuleb tagasi sama sessioonivõtmega pitseeritult. Konto server ja edge kannavad ainult šifreeritud teksti.
5. **Piirangud.** Sessioon lõpeb 30 minuti tegevusetuse järel, hiljemalt 8 tunni pärast ja siis, kui konfiguratsioon brauseris lukustub.

Ohtlikud käsud kannavad kinnitust, mille liikme kinnitusvõti on allkirjastanud täpselt selle käsu jaoks, ja teenus täidab iga kinnituse ainult ühe korra. Järelevalveta töö, näiteks ajastatud rutiinid ja agendiload, saab ainult masinad ja repositooriumid, mis on selle jaoks kinnitatud.

Sama kasutajaidentiteet läbib iga etapi (sessiooni avamine, materjali pitseerimine, käskude täitmine). Konto server ei edasta teenusele kunagi oma mandaati. Iga etapi jaoks väljastab ta lühiealise tokeni, mis on seotud tegeliku kasutajaga, ning kontrollib selle kasutaja liikmesust iga kord uuesti.

Konfiguratsiooni `state`-pool (hostikohalised käitusandmed) ei jõua teenuseni kunagi.

## Ainult tuntud masinad

Käsuteenus keeldub masinast, mille hosti identiteeti pole registreeritud (`SSH_HOST_KEY_UNPINNED`). Administraator registreerib selle ühe korra: veebikonsool skannib masina hostivõtme ja administraator kinnitab sõrmejälje või registreerib `rdc machine scan-keys <machine>` selle CLI-st. Muutunud hostivõti lükatakse tagasi, kuni administraator uue kinnitab.

## Masinapääsmed

Inimesed ja käsuteenus jõuavad masinateni masinapääsmetega: umbes 8-tunnised SSH-sertifikaadid, mille allkirjastab organisatsiooni administraatorite käes olev autoriteet. Masinad usaldavad autoriteeti, mitte üksikuid võtmeid. Eemaldatud liige kaotab masinaligipääsu, kui tema pääse aegub, või kohe hädakatkestuse kaudu.

## Mis saab proxy kaudu töötada

Kõik käsud ei ole kaugkäivitamisel mõttekad. Iga lepingu käsk kannab lippu `proxyCapable` ja käsuteenus jõustab seda serveri poolel, sõltumata mis tahes poliitikaseadistusest:

- **Masinatasandi, mitteinteraktiivsed käsud** (deploy, backup, staatus, logid jms) on proxy-toega.
- **Konfiguratsioonitasandi käsud** ei ole: need muudavad konfiguratsiooni, mis sellel teel on brauseri ülesanne (veebikonsool suunab need selle asemel oma konfiguratsiooniredaktorisse).
- **Interaktiivsed käsud** (terminalid, VS Code seansid) ei ole: sellel juhtmel puudub TTY.
- **Kliendipoolsed ülekandekäsud** (`rdc repo sync`) ei ole: need liigutavad andmeid *kliendi* failisüsteemi ja masina vahel, käitajal pole ligipääsu kliendi failidele.

Veebikonsool loeb sama lippu, et otsustada, kas käsk saab üldse Käivita nupu, kuid käitaja keeldub mittetoetatud käskudest sõltumata sellest, mida klient saadab.

## Mock-käitaja

Arenduse ajal, kui ühtegi päris käitajat pole konfigureeritud, vastab kontoserver käsupäringutele ise mock-voogude ja selgelt võltsandmetega (ressursside nimed eesliitega `mock-`). See võimaldab kogu konsooli testida, sealhulgas vorme, voogedastust ja tulemuste kuvamist, ilma masina või avamiseta. Päris käivitamiseks on vaja päris käitajat.

## Piirang, kust käitaja ühendub

Konfiguratsiooni `access`-hoidla sisaldab SSH-võtmete lubatud IPv4 ja IPv6 lähtevahemikke. Vahemikke saab määrata kogu konfiguratsioonile, võtmele ja masinale, nii et masin aktsepteerib võtit ainult nendelt aadressidelt, kust tema käitaja ühendub.

- `rdc config access add <key> --public-key ... --hosted-executor` registreerib võtme ja lisab hostitava käitaja kaks vahemikku: `104.28.0.0/16` ja `2a09:bac0::/29`. Mõlemad on jälgitud Cloudflare'i väljuva liikluse vahemikud, mitte Cloudflare'i avaldatud loend, seega võivad need muutuda.
- `rdc machine access set <machine> --key <key>` määrab masinale võtme; `--ipv4`, `--ipv6` ja `--clear-ranges` kohandavad selle masina vahemikke.
- `rdc machine access push <machine>` kirjutab juurdepääsuread masinasse ning `--dry-run` näitab tulemust midagi muutmata.
- `rdc machine access show <machine>` kuvab kehtivad juurdepääsuread.

`machine setup` rakendab juurdepääsuread uuesti, nii et uuesti üles seatud masin saab oma piirangud tagasi.

Push, mis lukustaks praeguse SSH-seansi välja, kuna selle aadress jääb kasutatava võtme vahemikest välja, lükatakse tagasi veaga `ACCESS_LOCKOUT` ja midagi ei kirjutata. Push lükatakse tagasi veaga `ACCESS_FILE_CHANGED`, kui fail on masinas vahepeal muutunud; midagi ei rakendatud, seega võib pushi turvaliselt uuesti proovida.

## Tööd, piletid ja päring

Iga masinatasandi käsk töötab masinas tööna: renet haldab systemd üksust, mille olek ja sündmuste logi on masinas spoolis. Katkenud ühendus ei peata seetõttu tööd kunagi ning iga klient saab töö tema ID järgi uuesti üles võtta.

- **Haakimisaken.** Täitja voogedastab töö sündmusi kuni 20 sekundit ning saadab vaikse voo ajal iga 10 sekundi järel südamelöögirea. Aknas lõppev töö tagastab tulemuse samas päringus. Pikem töö tagastab tulemuse väärtusega `state: running` ja töö ID-ga pärast `job`-rida, mis kannab masinat ja kattuvaid töid.
- **Päring.** Seejärel küsib klient aadressilt `GET /v1/jobs/<id>/poll` viimati nähtud reast järgnevad sündmused koos töö olekuga ning pikendab päringute vahet, kuni vastused on tühjad. `POST /v1/jobs/<id>/cancel` tühistab töö. Mõlemad teed rakendavad sama poliitikat kui töö käivitanud käsk ning päring, mis esimesena lõppseisundi näeb, kirjutab auditisündmuse ainult ühe korra.
- **Piletid.** Iga käivitus kirjutab lisaks pileti CLI seadistuskataloogi (`jobs/<config>.jsonl`). `rdc job wait <id>` ootab tööd ja lõpeb selle väljumiskoodiga; `rdc job list`, `status`, `logs`, `cancel` ja `gc` haldavad ülejäänut. Ctrl-C jälgimise ajal eraldub tühistamata ja väljub koodiga 130. Jälgimine, mille ühendust ei õnnestunud taastada, väljub koodiga 16 ja jätab pileti alles.
- **Sammud.** Töö järel tehtav, näiteks tulemuse kirjutamine seadistusse või loendi kuvamine, on samm, mis on kirja pandud piletisse ja spoolis. Samm käivitub üks kord seal, kus töö lõppemist esimesena nähakse: käsk ise, `rdc job wait`, järgmise käsu trükitud teade või täitja päring. Nõue esitatakse masinas, mistõttu kaks jälgijat ei käivita kunagi sama sammu.
- **Kattuvused.** Käivitus, mis kattub sama hoidla või sama masina käimasoleva tööga, trükib hoiatuse käsuga, mis haakub käimasoleva tööga. Kui kattumispoliitika keeldub käivitusest, lõpeb käsk koodiga 15 (`BUSY`) ja keeldumine nimetab kattuvad tööd väljas `overlaps`.
- **Sammud kliendi äraoleku ajal.** Edusamm käivitub ainult siis, kui töö on `succeeded`, ja tõrkesamm, näiteks tagasivõtmine, ainult siis, kui töö on `failed` või tühistatud. Kui töö lõpeb haakimisaknas, hoiab täitja haakimist alles ka pärast kliendi lahtiühendamist ja käivitab sammud, nii et lühike käsk, mille klient vastuse kaotas, lõpetab oma sammud ikkagi. Sammud käivituvad ainult vaatlejal, kelle seadistus vastab tööd käivitanud seadistusele (haakimist hoidev täitja käivitab need selle seadistuse all, nii et tingimus on täidetud); iga muu seadistus näitab `N steps pending for config <name>`. Järgmise käsu teade käivitab ootel sammud kuni 20 sekundit selle käsu enda väljundi järel ja ainult interaktiivses tekstikäivituses. Valikuga `-o json`, `-q` või MCP kaudu ei käivita see midagi ja trükib stderr-i `steps pending: rdc job wait <id>`. Kuni ükski jälgija pole töö lõppemist näinud, teenus töötab edasi, kuid sammud ootavad: DNS-nimed, sertifikaatide sünkroonimine ja URL-ide loend pärast `repo up`, forki, migreerimise või taastamise varundusgraafikud ning baaskirje, mis teeb järgmisest push'ist deltapush'i. `rdc job list` näitab `steps pending`, kuni need on käivitunud.
- **Erandid.** Interaktiivsed käsud (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i` ja `repo logs -f`), kliendipoolsed ülekanded (`repo sync upload`, `download` ja `status` ning `backup upload` ja `download`), `job`-käsud, `serve`, `vscode serve status` ja `stop` ning käsud, mis ei tee ühtegi renet-kutset, näiteks `cluster kubeconfig` ja `machine access push`, ei tööta töödena. Käskude `machine provision` ja `deprovision` kohalikud OpenTofu etapid töötavad kliendil nagu varem. Iga muu masinatasandi käsk on töö.
- **Säilitus.** Lõppenud kirjutuskaitstud tööd hoitakse ühe tunni ja iga muud lõppenud tööd seitse päeva. Tööd, mille sammu keegi pole nõudnud, hoitakse seitse päeva olenemata klassist, ja käimasolevat tööd ei eemaldata kunagi. Spool mahutab kuni 2000 lõppenud tööd ja 256 MiB, vanimad lõppenud tööd lähevad esimesena; piirid jätavad vahele töö, mille samm on nõudmata, kuni selle seitse päeva on möödas. Puhastus käib töö käivitamisel, kuni kord tunnis. Töö systemd-üksus peatatakse esimesel olekulugemisel või puhastuskäigul, mis näeb tööd lõppenuna.

## Seotud

- [Veebikonsool](/et/docs/web-console), sellele mudelile ehitatud brauseriklient
- [Konfiguratsioonisalv](/et/docs/config-storage), krüpteeritud hoidla ja selle võtmed
- [Turvamudel](/et/docs/security-model), mida käsuteenus näha saab ja mida mitte
