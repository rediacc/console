---
title: MCP tööriistade viide
description: Kõik tööriistad, mida Rediacci MCP serverid pakuvad, koos kirjelduse ja märkega, kas need on hävitavad, ning näidisvestlused agentidega.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 35
language: et
sourceHash: "29e1f8d19087e3c9"
sourceCommit: "ffb012586945d893086c052ed863d3c99466c185"
---

Mõlemad MCP serverid võtavad oma tööriistad ühest registrist. Kaugserver pakub kõiki tööriistu peale ainult kohalike ja kohalik server pakub kõiki. Hävitav tööriist muudab või kustutab andmeid. Grand-hoidla puhul palub kohalik server esmalt inimeselt kinnitust. Kaugserver küsib inimese heakskiitu portaalis, kui see funktsioon on sisse lülitatud, ja nimetab muul juhul käsu, mille inimene saab ise käivitada. Kirjutuskaitstud luba peidab hävitavad tööriistad täielikult.

## Näidisvestlused

- **Masina kontroll.** „Mis on tootmismasina olek?“ Agent kutsub `machine_status` ja saab ühenduse andmed, konteinerid, teenused, hoidlad ja ressursikasutuse.
- **Juurutamine.** „Juuruta gitlab vaheetapi masinas.“ Agent kutsub `repo_up` hoidla ja masina nimedega.
- **Pika töö jälgimine.** „Taasta nextcloudi eilne õhtune varukoopia.“ Agent kutsub `backup_restore`, seejärel `job_wait` (kuni 50 sekundit kutse kohta) ja `job_logs`, kuni töö lõpeb.
- **Silumine.** „Nextcloudi hoidla on aeglane.“ Agent kutsub `machine_health`, `machine_containers` ja `repo_logs` ning pakub seejärel parandust.

## Kaug- ja kohalikud tööriistad

<!-- >>> translated-table: mcp-tools -->

| Tööriist | Hävitav | Kirjeldus |
|---|---|---|
| `advisory_check` | ei | Käivitab nõuande sondi nimetatud hoidlate igas töötavas konteineris (kui ühtegi pole nimetatud, siis konfiguratsiooni kõigis hoidlates) ja väljastab iga konteineri kohta ühe otsuse: exposed, vulnerable-unreachable, unaffected või unknown. |
| `advisory_list` | ei | Loetleb kontoserveri allkirjastatud voo ja käsuga rdc advisory import imporditud voofailide kureeritud nõuanded. |
| `advisory_show` | ei | Näitab üht kureeritud nõuannet: raskusaste, KEV-lipp, allikate ID-d, komponendid, sondi kirjeldus ja selle avaldamine. |
| `backup_browse` | ei | Loetleb hoidla sisalduvad failid. |
| `backup_cancel` | ei | Tühistab kaugmasinas käimasoleva varukoopia. |
| `backup_check` | ei | Tõestab, et selle hoidla uusim hetktõmmis, mis pärineb selle masinast, avaneb salafraasiga, taastades ühe faili |
| `backup_immutability_show` | ei | Näitab kehtivat edasilükatud kustutamise akent |
| `backup_list` | ei | Loetleb masina varukoopia artefaktid. |
| `backup_manifests` | ei | Loetleb serveris salvestatud varukoopia hetktõmmiste manifestid, igaüks koos hoidla ja masinaga, kust see pärineb |
| `backup_reconcile` | jah | Lähtestab hoidla salvestatud baitide pearaamatu selle peale, mida varukoopiahoidla hoiab (ei kustuta kunagi varukoopia andmeid) |
| `backup_repair` | jah | Laeb selle masina koopiast uuesti üles varukoopia andmed, mille varukoopiahoidla kaotas või mida hoitakse valena |
| `backup_restore` | jah | Muudab varukoopia artefakti töötavaks hoidlaks. |
| `backup_retention` | ei | Näitab hetktõmmiste säilituspoliitikat, mida server jõustab. |
| `backup_retention_preview` | ei | Näitab, milliseid hetktõmmiseid järgmine pühkimine kustutaks ja kui palju ruumi see vabastaks. |
| `backup_run` | ei | Käivitab varukoopia kohe. |
| `backup_snapshot` | ei | Laeb üles varukoopia hetktõmmise: esimesel korral kõik, edaspidi ainult muutunu. |
| `backup_status` | ei | Näitab varukoopia olekut ja taimeri olekut kaugmasinas. |
| `backup_strategy_list` | ei | Loetleb kõik varundusstrateegiad |
| `backup_strategy_show` | ei | Näitab varundusstrateegia üksikasju |
| `backup_toc-key_sync` | jah | Paigaldab hoidla loendivõtme selle masinasse või asendab teise |
| `backup_undelete` | ei | Tühistab edasilükatud hetktõmmise kustutamise enne selle jõustumist |
| `backup_usage` | ei | Näitab varukoopia salvestuskvooti, salvestatud baite ja hoidlapõhist kasutust |
| `backup_verify` | ei | Kontrollib hoidla varukoopia ankrut varukoopiahoidla vastu. |
| `blueprint_list` | ei | Loetleb rakendused, mida saab paigaldada, koos sellega, mida igaüks teeb ja vajab. |
| `blueprint_show` | ei | Näitab, mida rakendus vajab, milliseid küsimusi see esitab ja milline käsk selle paigaldab. |
| `cluster_snapshot_list` | ei | Loetleb klastri rühmahetktõmmised. |
| `cluster_status` | ei | Loetleb kõik klastrid või näitab klastri nime andmisel selle klastri täielikku konfiguratsiooni. |
| `config_access_list` | ei | Loetleb konfiguratsiooni ligipääsuvõtmed |
| `config_prune` | jah | Eemaldab surnud kaalu kohalikust konfiguratsioonifailist ~/.config/rediacc/&lt;config&gt;.json. |
| `config_reconcile` | jah | Ehitab kohaliku oleku ämbri uuesti selle põhjal, mida masin teatab. |
| `config_show` | ei | Näitab praeguse konfiguratsiooni üksikasju |
| `datastore_list` | ei | Loetleb nimega andmehoidlad, kuhu need on kinnitatud ja mida need hoiavad. |
| `datastore_snapshot_list` | ei | Loetleb andmehoidla hetktõmmised. |
| `datastore_status` | ei | Näitab ühte andmehoidlat: selle taustaprogrammi, kinnitust, kasutust, hoidlaid ja hetktõmmiseid. |
| `feedback_list` | ei | Loetleb sellele masinale nähtavad tagasisideraportid: ID, lühike sõrmejälg, olek ja kuupäevad. |
| `feedback_report` | ei | Koostab raporti viimasest ebaõnnestunud käsust (--last), salvestatud käsust (--command &lt;n&gt;) või ainult sõnumist, prindib täpselt, mis saadetaks, ja saadab pärast kinnitust. |
| `feedback_show` | ei | Näitab ühte tagasisideraportit selle ID (või selle ainulaadse eesliite) järgi, koos oleku, esinemiskordade arvu ja kuupäevadega. |
| `incident_status` | ei | Loetleb organisatsiooni intsidendid või näitab ühte koos ulatuse, akna, masinasammude ning varajase hoiatuse, teavituse ja lõpparuande tähtaja kelladega. |
| `job_cancel` | jah | Tühistab töötava eraldatud töö |
| `job_dismiss` | jah | Loobub tööpiletitest kohapeal: nende võlgnevad sammud jäetakse ära ja pilet lakkab ilmumast. |
| `job_gc` | jah | Eemaldab lõppenud tööd ja nende logid |
| `job_list` | ei | Loetleb masina eraldatud tööd, uusimad esimesena |
| `job_logs` | ei | Esitab uuesti või jälgib eraldatud töö sündmuste logi |
| `job_status` | ei | Näitab eraldatud töö olekut |
| `job_wait` | ei | Ootab kuni 50 s, kuni töö lõpeb. |
| `legal_credits` | ei | Näitab rdc-ga komplekteeritud kolmanda osapoole komponente koos nende versioonide, litsentside ja lähtekoodi arhiivi URL-idega. |
| `legal_terms` | ei | Prindib juriidiliste dokumentide lingid nõusolekutekstide keeles koos siduvate ingliskeelsete linkidega, kehtiva kasutustingimuste versiooni koos kontrollsumma ja arhiivi URL-iga, kirjetes oleva nõusoleku (kontoserverist sisselogituna, sellest konfiguratsioonist anonüümselt) ja lepinguosalise üksuse. |
| `machine_access_show` | ei | Näitab masinaga seotud ligipääsuvõtmeid ja vahemikke, millele igaüks seal lahendub |
| `machine_add` | ei | Registreerib olemasoleva masina, millele pääsed SSH kaudu. |
| `machine_containers` | ei | Loetleb masina Dockeri konteinerid. |
| `machine_converge` | jah | Käivitab uuesti iga hoidla deemoni, mis töötab veel vanemal käitusaja paigutusel, ühe hoidla kaupa, et see liiguks praegusele. |
| `machine_deprovision` | jah | Hävitab pilves loodud masina ja eemaldab selle konfiguratsioonist |
| `machine_gpu_list` | ei | Loetleb masinas tuvastatud GPU-d, nende spetsifikatsioonide määratud CDI seadmenimed ja hoidlad, kellele iga seade on antud. |
| `machine_health` | ei | Kontrollib masina tervist CI/CD torujuhtmete jaoks. |
| `machine_infra_show` | ei | Näitab masina infrastruktuuri konfiguratsiooni (baasdomeen, avalikud IP-d, pordid) ja jagatud TLS-i seadeid (sertifikaadi e-post, CF DNS-token) |
| `machine_infra_tls_status` | ei | Näitab vahemällu salvestatud sertifikaadi inventari |
| `machine_list` | ei | Loetleb masinad |
| `machine_provision` | jah | Loob uue masina pilveteenuse pakkujas OpenTofu abil. |
| `machine_prune` | jah | Eemaldab masinast orvuks jäänud andmehoidla ressursid ja aegunud hetktõmmised. |
| `machine_remove` | jah | Eemaldab masina konfiguratsioonist. |
| `machine_repos` | ei | Loetleb masina juurutatud hoidlad. |
| `machine_restart-services` | jah | Taaskäivitab masinas Rediacci teenused, mis veel asendatud versiooniga töötavad, ükshaaval, kinnitades enne järgmist, et igaüks töötab uue versiooniga. |
| `machine_scan-keys` | jah | Salvestab masina SSH hostivõtmed konfiguratsiooni ja asendab seal olevad võtmed. |
| `machine_services` | ei | Loetleb masinas Rediacci hallatavad teenused (nimi, olek, alamolek, taaskäivituste arv, mälu, hoidla nimeks lahendatud ja originaal väljal repository_guid) |
| `machine_setup` | jah | Lõpetab masina sisseseadmise: paigaldab Rediacci serveriagendi ja valmistab selle hoidlaid majutama. |
| `machine_status` | ei | Annab masina ühenduse andmed (ip, kasutaja, port, andmehoidla), süsteemiteabe, konteinerid (hoidla nimeks lahendatud, originaal väljal repository_guid, domeen, autoRoute), teenused (hoidla nimeks lahendatud), hoidlad (nimi GUID-ist lahendatud, originaal väljal guid) ja ressursikasutuse. |
| `provider_add` | ei | Lisab pilveteenuse pakkuja |
| `provider_list` | ei | Loetleb masinate loomiseks seadistatud pilveteenuse pakkujad |
| `provider_remove` | jah | Eemaldab pilveteenuse pakkuja konfiguratsiooni |
| `repo_admin_fsck` | ei | Valideerib konfiguratsiooni viited (harud/HEAD) masinas olevate objektide vastu; teatab rippuvad viited ja orvusissekanded. |
| `repo_cat` | ei | Loeb hoidlas oleva faili piiratud akna standardväljundisse (diagnostika läheb stderr'i). |
| `repo_checkout` | jah | Kloonib muutumatu sissekande (või haru otsa) koheselt uude kirjutatavasse töötavasse hargnemisse ja suunab HEAD sellele. |
| `repo_commit` | ei | Külmutab haagitud töötava hargnemise uueks muutumatuks sissekandeks (git-laadne). |
| `repo_create` | jah | Loob uue hoidla. |
| `repo_delete` | jah | Kustutab hoidla: originaal säilitatakse vähemalt seitse päeva ja selle saab tagasi tuua; hargnemine kustub kohe. |
| `repo_deleted_list` | ei | Loetleb kustutatud hoidlad, mida masinad veel säilitavad, koos masina, nime, GUID-i, suuruse ja varaseima ajaga, mil igaüks jäädavalt kustutatakse. |
| `repo_diff` | ei | Git-laadne failitaseme erinevus kahe hargnenud hoidla vahel. |
| `repo_down` | jah | Peatab hoidla Dockeri konteinerid (käivitab Rediaccfile'i down). |
| `repo_exec` | jah | Käivitab käsu hoidla konteineris. |
| `repo_flows` | ei | Loetleb hoidlale ajaaknas salvestatud võrguvood: aeg, protsess, sihtkoht, väljuvad ja sissetulevad baidid ning sihtkoha ASN ja riik, kui need on teada. |
| `repo_fork` | jah | Loob hoidlast peaaegu kohese hargnemise UUE GUID-i ja oma võrguga (täiesti sõltumatu koopia). |
| `repo_gc` | jah | Kättesaadavuse prügikoristus: kustutab masinas muutumatud sissekandeobjektid, milleni ükski haru/HEAD ei jõua. |
| `repo_health` | ei | Käivitab hoidla Rediaccfile'i health() kontrollid ja väljub koodiga 0 (korras), 1 (hoiatus) või 2 (viga). |
| `repo_list` | ei | Loetleb masina hoidlad. |
| `repo_log` | ei | Prindib sissekannete ajaloo, mis on kättesaadav töötava hargnemise praegusest sissekandest (või sissekande viitest), käies läbi vanemaahela, mille salvestas 'rdc repo commit'. |
| `repo_logs` | ei | Näitab hoidla konteinerite rakenduse logisid. |
| `repo_merge` | jah | Elutsüklile ohutu liitmine lähtesissekande/hargnemise sihtmärgiks olevasse töötavasse hargnemisse. |
| `repo_migrate` | jah | Liigutab hoidla ja selle hargnemised lühikese peatusega teise masinasse; vana masin säilitab vanad kettad vähemalt seitse päeva. |
| `repo_opens` | ei | Loetleb hoidlale ajaaknas salvestatud failiavamised: aeg, protsess ja tee, tundlikud teed märgitud. |
| `repo_own-port` | ei | Annab rakenduse pordile masinas oma numbri. |
| `repo_pull` | jah | Tõmbab hoidla teisest masinast. |
| `repo_push` | jah | Saadab hoidla varukoopia salvestusse või otse teise masinasse. |
| `repo_replicate` | ei | Loob hoidlale lugemisreplikad. |
| `repo_replicate_remove` | jah | Eemaldab hoidla kõik replikakomplektid: kustutab selle genereeritud k8s-objektid (sildiulatusega), loobub selle hargnemise andmehoidlatest, jätab maha selle hetktõmmise ja unustab oleku. |
| `repo_replicate_status` | ei | Näitab hallatavaid replikakomplekte: replikaid, majutavaid sõlmi, hargnemise andmehoidlaid, hetktõmmist ja värskendusaegu. |
| `repo_secret_get` | ei | Näitab saladuse SHA-256 sõrmejälge. |
| `repo_secret_list` | ei | Loetleb saladuste võtmed ja režiimid (mitte kunagi väärtusi ega sõrmejälgi). |
| `repo_status` | ei | Annab hoidla oleku (haakimise olek, Dockeri deemon töötab, konteinerite arv, kettakasutus). |
| `repo_trim` | jah | Nõuab andmehoidla kogumi ruumi tagasi haagitud hoidlatest (võrgus, ilma seisakuta). |
| `repo_undelete` | ei | Toob tagasi kustutatud hoidla, mille ketast selle masin veel säilitab, nime või GUID-i järgi; kui seda säilitab mitu masinat, lisa @machine. |
| `repo_up` | jah | Juurutab/uuendab hoidla (käivitab Rediaccfile'i up() sammud, käivitab selle, mis ei tööta). |

<!-- <<< translated-table -->

## Ainult kohalikud tööriistad

Need tööriistad loevad helistaja enda ketast, seega pakub neid ainult `rdc mcp serve`.

<!-- >>> translated-table: mcp-tools-local -->

| Tööriist | Hävitav | Kirjeldus |
|---|---|---|
| `cluster_kubeconfig` | ei | Toob klastri juhtsõlmest SSH kaudu kubeconfigi ja salvestab selle kohalikult vahemällu (0600) kubectl'i jaoks. |
| `config_audit_log` | ei | Loeb selle konfiguratsiooni kaudu tehtud muudatuste auditilogi. |
| `config_audit_verify` | ei | Kontrollib, et auditilogi räsiahelat pole rikutud. |
| `config_current` | ei | Näitab aktiivset konfiguratsiooni: nimi, fail, lahendatud server ja kanal, tokeni olek |
| `config_list` | ei | Loetleb kõik konfiguratsioonifailid |
| `forensics_verify` | ei | Arvutab uuesti tõendite kataloogi (rdc incident export kataloog) auditi päevafaili räsiahela ja allkirjastatud forensika partiiahelad ning loetleb iga lünga ja muudatuse. |
| `incident_export` | ei | Kirjutab intsidendi akna kataloogi: intsidendi kirje koos kelladega, ühendatud ajajoon, väljuvate baitide koondid, toores ahelamanifest ja selles loetletud toorfailid manifesti võtmete all. |
| `server_status` | ei | Näitab paigaldatud serveri tervist, taset, sertifikaati ja tõmmist |
| `version` | ei | Prindib CLI versiooni, platvormi, uuenduskanali ja aktiivse litsentsi: paketi sisselogituna, „anonymous (FREE per repository)“ ilma sisselogimiseta ja „unknown (server unreachable)“, kui kontoserverini ei jõua. |

<!-- <<< translated-table -->

## Seotud

- [MCP serveri seadistus](/et/docs/ai-agents-mcp)
- [Kaug-MCP server](/et/docs/ai-agents-mcp-remote)
- [AI agendi ohutus](/et/docs/ai-agents-safety)
