---
title: MI tīmekļa portālā
description: "MI tērzēšana portālā: ko tā var, kad pirms izmaiņām tā jautā un kad ne, MI sniedzēji, izmantošana un kredīti."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: lv
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Tīmekļa portālā ir trīs MI lapas: asistenta tērzēšana, sniedzēju saraksts, ko tērzēšana izmanto, un lapa, kurā redzama modeļu izmantošana un Rediacc AI kredītu atlikums. Tērzēšana savu MI profilu lasa no šifrētās konfigurācijas, tāpēc, kamēr konfigurācija ir bloķēta, sūtīšana nav pieejama ([Konfigurāciju krātuve](/lv/docs/config-storage)).

**Vai tērzēšana kaut ko maina, nejautājot?** Dažas lietas, jā. Pirms dažiem soļiem tā jautā, bet citas izmaiņas veic bez jautājuma, piemēram, rezerves momentuzņēmumus, atzarojumus un izmaiņas atzarojumā. Noteikumi ir sadaļā [Asistenta tērzēšana](#assistant-chat).

## Asistenta tērzēšana

Tērzēšana adresē **/account/console/ai** ir saruna ar modeli, kas var lasīt un pārvaldīt organizācijas infrastruktūru ar tām pašām komandām kā [tīmekļa konsole](/lv/docs/web-console). Tā atbild uz jautājumiem, piemēram, kuri repozitoriji darbojas, kad pēdējo reizi veidota katra rezerves kopija un vai viss ir kārtībā, un pēc tam attiecīgi rīkojas.

1. Atveriet tērzēšanu un ierakstiet jautājumu vai norādījumu. Apturēšanas poga pārtrauc atbildi, kas vēl tiek straumēta. [Komandas](#commands-in-the-text-box) ievada tajā pašā laukā.
2. Lai nebūtu jānosauc resurss, atveriet tērzēšanu no ierīces vai repozitorija lapas, un resurss tiks pievienots kā konteksts.
3. Ja vajag, izvēlieties modeli un piepūles līmeni. Pēc noklusējuma abus ņem no sniedzēja profila, un tie attiecas uz nākamo ziņu.
4. Pārbaudiet katru komandu, ko tērzēšana aiztur apstiprināšanai. Tērzēšana parāda pilnu komandu, un apstiprinājums to izpilda vienu reizi. Dažiem apstiprinājumiem vajag pieskārienu piekļuves atslēgai. Režīms „Atļaut ar risku” neattiecas uz komandām, ko piedāvā MI ([Apstiprinājumi](/lv/docs/config-storage#approvals)).

MI var kļūdīties. Pirms dažiem soļiem tas jautā, bet citi soļi var notikt bez jautājuma: tas lasa žurnālus un failus, veido rezerves momentuzņēmumus, veido atzarojumus un veic atzarojumā izmaiņas, kuras var atsaukt. Čaulas komanda, kas atzarojumā ir atļauta, var tur izdzēst failus. Pirms sākat, sagatavojiet pārbaudītu rezerves kopiju.

Rediģētai ziņai saglabājas iepriekšējā versija, un versiju bultiņas pārslēdz zarus. Sarunas ir sakārtotas pēc nesenās izmantošanas, un tās var piespraust, atvērt atkārtoti un dzēst. Lai atvērtu saglabātu sarunu, konfigurācijai jābūt atbloķētai. Skaitītāji pie atbildes rāda ievades un izvades tekstvienības, un, ja sniedzējs ir Rediacc AI, kredītu nozīmīte rāda atlikumu.

## Komandas teksta laukā

Tērzēšanas teksta lauks pieņem gan vārdus, gan komandas. Komanda izpildās uzreiz, un nevienam modelim nejautā. Tas darbojas arī tur, kur nav iestatīts neviens MI sniedzējs.

1. Ierakstiet `rdc` un atstarpi. Lauks pārvēršas par komandrindu ar ieteikumiem. Vai ierakstiet `/`, lai atvērtu izvēlni ar to, ko tērzēšana spēj, piemēram, komandas, receptes, izpildes, jaunu tērzēšanu un palīdzību. Turpinot rakstīt, tiek atrasta arī atbilstoša komanda.
2. Nospiediet Enter, lai izpildītu rindu. Komanda, kurai vajag apstiprinājumu, vispirms jautā, tāpat kā visur konsolē. Rinda, kurā kaut kā trūkst, netiek izpildīta, un **Aizpildīt kā veidlapu** turpat atver tās veidlapu.
3. Ielīmējiet vairākas rindas, kas katra sākas ar `rdc`, un iegūsiet vienu sarakstu. Pirms pirmā soļa izpildes tas parāda visus soļus un to, kas traucē, un pirmais neizdevies solis aptur pārējos.
4. Tukšā laukā nospiediet augšupvērsto bultiņu, lai atgūtu pēdējo komandu.

Zināma komanda bez `rdc` tiek tikai piedāvāta kā komanda. Enter to nosūta asistentam kā vārdus. **Tā vietā jautāt asistentam** to pašu dara ar rindu, kas sākas ar `rdc`.

**Vai asistents lasa šīs komandas?** Ar nākamo ziņu jā: komanda un līdz 4000 tās izvades rakstzīmēm tiek nosūtītas MI sniedzējam. Katra komanda to norāda, un ar vienu nospiešanu to var paturēt no asistenta. **Slēpt manas komandas no asistenta** tērzēšanas iestatījumu izvēlnē to dara ar visām viena cilvēka komandām. Īpašnieki un administratori to var izdarīt visiem dalībniekiem MI sniedzēju lapā.

Komandas, kas izpildītas, kamēr nav atvērta neviena saruna, ir sadaļā **Manas komandas**. Asistents tās nekad nelasa.

**Kas pašlaik izpildās?** Kamēr komanda izpildās, ir neizdevusies un to vēl neviens nav redzējis vai gaida atbildi, par to liecina maza zīme blakus sūtīšanas pogai. Nospiežot to vai tukšā laukā ierakstot `/runs`, virs lauka atveras īss saraksts, no kura var atvērt katru izpildi. Citās lapās zīme atrodas blakus asistenta pogai. Visas pēdējo 30 dienu izpildes ir sadaļā [Izpildes](/lv/docs/portal-runs).

## Portāla iestatījumi tērzēšanā

Tērzēšana var palīdzēt arī ar pašu portālu. Tā atbild ar pogām un kartītēm, ko zīmē lapa, un nekas neatveras un nemainās, kamēr nenoklikšķināt.

1. **Atrodiet iestatījumu.** Pajautājiet, kur ir kāds iestatījums, piemēram, „Kur pievienot dalībnieku?“. Atbildē ir poga **Parādīt**, kas atver lapu un uz brīdi apvelk iestatījumu ar rāmi. Ja ar kādu lomu lapu nevar atvērt, tērzēšana pasaka, kurš to var.
2. **Saņemiet drošības padomus.** Pajautājiet „Kas mūs padarītu drošākus?“. Īpašnieki un administratori redz ne vairāk kā trīs atvērtos [drošības kontrolsaraksta](/lv/docs/organization-security) punktus, katru ar pogu uz tā lapu. Šo sarakstu izveido pārlūks, un MI to neredz.
3. **Mainiet personīgu iestatījumu.** Palūdziet citu portāla valodu, tumšu vai gaišu izskatu vai ieslēgt vai izslēgt uznirstošos paziņojumus. Kartīte parāda veco un jauno vērtību. **Mainīt** to iestata, bet **Atsaukt** atjauno veco vērtību.
4. **Padariet noteikumu stingrāku.** Īpašnieki un administratori var prasīt divu faktoru autentifikāciju visiem vai iestatīt īsāku dīkstāves laiku. Kartīte vispirms pasaka, ko noteikums skar, un katrai izmaiņai vajag piekļuves atslēgu. Noteikumu mīkstināt var tikai tā lapā.

Tērzēšana nemaina dalībniekus, lomas, plānus, maksājumus, paroles vai seifu. Tā nosauc lapu, kurā cilvēks to izdara. Neierakstiet tērzēšanā paroles, atslēgas vai atkopšanas kodus, jo tērzēšana tiek glabāta.

## MI sniedzēji

Saraksts adresē **/account/console/ai-providers** nosaka, kurus modeļus asistents var izmantot. Sniedzējs ir profils: sagatave (piemēram, Anthropic vai pielāgots galapunkts), pamata URL, modelis, maksimālais izvades apjoms un neobligāts noklusējuma piepūles līmenis. Atslēgas ieraksta šifrētajā konfigurācijā, un kontu serveris tās glabā tikai šifrētā veidā. Tērzēšanai mitinātais komandu pakalpojums savā darba atmiņā atver tikai izmantotā pakalpojumu sniedzēja atslēgu ([ko tas atver un uz cik ilgu laiku](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Ja komandu pakalpojums ir pašu uzturēts, Rediacc tās atvērt nevar.

1. Izvēlieties **Pievienot sniedzēju**, aizpildiet profilu un saglabājiet. Rediģēšana maina esošu profilu, un, ja atslēgas lauku atstāj tukšu, saglabājas iepriekšējā atslēga.
2. Izvēlieties **Pārbaudīt**. Īstā izsaukumā modelim jāizmanto testa rīks un jāatbild. Rezultātā redzams, vai pārbaude izdevās, tās iemesls, HTTP statuss, aizkave un novērotās iespējas (straumēšana, rīki).
3. Izvēlieties **Noteikt kā noklusējumu**, lai norādītu profilu, ar kuru asistents sāk. **Noņemt** to izdzēš no konfigurācijas.

Sniedzēji attiecas uz konkrētu konfigurāciju. Organizācijas sniedzēji attiecas uz visām komandām, kurām nav savu, un komandas sniedzējiem šajā komandā ir priekšroka. Organizācijas sniedzējus pārvalda īpašnieki un administratori, komandas sniedzējus pārvalda komandas administratori. Modeļu politikas bloks tajā pašā lapā ierobežo, kurus modeļus dalībnieki drīkst lietot.

Ar katru ziņojumu asistents nosūta modelim portāla valodu un rakstītāja lomu. Īpašnieks vai administrators var ieslēgt, lai tiktu nosūtīts arī šīs personas vārds un uzvārds, tās lietotāju komandu nosaukumi un organizācijas nosaukums. Sākumā tas ir izslēgts. Lai to ieslēgtu, vajag piekļuves atslēgu. E-pasta adreses netiek pievienotas. Modelis var atkārtot šīs ziņas atbildē, un atbildes tiek saglabātas kopā ar tērzēšanu.

## Rediacc AI

Rediacc AI ir plānots Enterprise plānam un vēl nav pieejams. Ar to organizācijai nav vajadzīga sava pakalpojumu sniedzēja atslēga. Modeli izvēlas Rediacc, un par pieprasījumiem maksā ar kredītiem. To piedāvās Enterprise plānā tajās valstīs, kuras atļauj modeļa pakalpojumu sniedzējs.

1. Kad tas būs pieejams, īpašnieks vai administrators atver **/account/ai-credits** un organizācijas vārdā pieņem tekstu par Rediacc AI. Dalībnieki var tekstu izlasīt.
2. Piekrišanu var atsaukt tajā pašā lapā vai ar e-pastu uz [contact@rediacc.com](mailto:contact@rediacc.com). Pēc tam Rediacc AI organizācijai tiek izslēgts.

Anthropic Ireland, Limited atbild tērzēšanā, un Cloudflare, Inc. to pārsūta. Tie ir Rediacc apakšapstrādātāji, un tie ir nosaukti [Datu apstrādes līgumā](/lv/data-processing-agreement). Zināmie noslēpumi pirms tam tiek maskēti; nezināmi noslēpumi un personas dati netiek maskēti. Noslēpumi, kuros ir mazāk par sešām rakstzīmēm, ne vienmēr tiek maskēti. Nelietojiet Rediacc AI ar īpašu kategoriju personas datiem (piemēram, veselības datiem) vai informāciju, uz kuru attiecas profesionālais noslēpums. Cik ilgi glabā tekstu un ierakstus, norādīts [Privātuma politikā](/lv/privacy-policy).

## MI izmantošana un kredīti

Lapā **/account/ai-credits**, kas redzama kā MI cilne konta iestatījumos, ir pārskats par modeļu izmantošanu un Rediacc AI kredītu atlikumu.

1. Izvēlieties periodu. Tas nosaka laika logu visām tabulām.
2. Apskatiet izmantošanu pa dienām, modeļiem un dalībniekiem: izsaukumi, neizdevušies izsaukumi, ievades, izvades un kešotās tekstvienības. Īpašnieki un administratori redz visus dalībniekus, dalībnieki redz tikai savus datus.
3. Izvēlieties **Eksportēt CSV**, lai lejupielādētu periodu.

Plānos, kuros ietilpst Rediacc AI, kredītu partijās redzams, cik piešķirts, kad katrai beidzas termiņš, un tās stāvoklis (aktīva, beigusies vai atmaksāta). Zems atlikums tiek atzīmēts, un kredītus pievieno atbalsta dienests. Ja Rediacc AI organizācijai ir izslēgts vai visiem apturēts, tas ir norādīts lapā. Šeit redzama arī izmantošana ar organizācijas pašas sniedzēju atslēgām.

## Saistītās lapas

- [Aģentu darbības](/lv/docs/agentic-operations)
- [Tīmekļa konsole](/lv/docs/web-console)
- [Konfigurāciju krātuve](/lv/docs/config-storage)
