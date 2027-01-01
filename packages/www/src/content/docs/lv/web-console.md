---
title: Tīmekļa konsole
description: Palaidiet visu rdc CLI pārlūkā ar veidlapām, resursu atlasītājiem, apstiprinājumiem un izpilžu vēsturi
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: lv
sourceHash: "e6ce3d4fb23bbd02"
---

# Tīmekļa konsole

Tīmekļa konsole ir `rdc` CLI pārlūka saskarne adresē `/account/console`. Tā tiek ģenerēta no CLI līguma, tāpēc katrai komandai ir veidlapa ar ievades pārbaudi un resursu atlasītājiem, un jaunas komandas parādās automātiski. Katrai komandai, ko var [izpildīt caur starpniekserveri](/lv/docs/proxy-and-executor#what-can-run-through-a-proxy), ir arī poga Izpildīt.

Konsole ir maksas funkcija, kas bezmaksas plānā ir paslēpta, un tā ir ierobežota pēc lomas, tāpēc organizācijas administrators nosaka, kas to redz.

## Konfigurācijas atbloķēšana

Konsole nolasa ierīces, repozitorijus un citus resursus no šifrētās [konfigurāciju krātuves](/lv/docs/config-storage) un atšifrē tos pārlūkā.

- **Bloķētā** stāvoklī var pārlūkot komandu katalogu un visas veidlapas.
- **Atbloķētā** stāvoklī komandas darbojas un atlasītāji aizpildās no konfigurācijas. Atbloķējiet ar atbloķēšanas atslēgu vai atkopšanas kodu.

Viena atbloķēšana der visām atvērtajām cilnēm, un pēc lapas pārlādes tā paliek atbloķēta. Noslēpumi tiek rādīti maskēti, un vienlaikus uz 2 minūtēm tiek atklāta viena vērtība. Konfigurācija bloķējas pēc pieprasījuma, izrakstoties vai pēc dalībnieka izvēlēta dīkstāves laika (no 5 minūtēm līdz 4 stundām, pēc noklusējuma 30 minūtes), kura augšējo robežu nosaka organizācija. Ja komandai ir vairākas konfigurācijas, konsole atver komandas noklusējuma konfigurāciju. Skatiet [Konfigurācijas katrai komandai](/lv/docs/config-storage#configs-per-team).

## Komandas izpilde

1. Atrodiet komandu katalogā vai komandu paletē (Cmd-K vai Ctrl-K).
2. Aizpildiet veidlapu. Atlasītāji uzskaita ierīces, repozitorijus, datu krātuves, krātuves, klasterus, mākoņa pakalpojumu sniedzējus un rezerves kopiju stratēģijas; var ievadīt arī vērtību ar roku.
3. Noklikšķiniet uz **Izpildīt**. Ja komanda vispirms jautā, jautājums ir redzams lapā zem veidlapas ([Apstiprinājumi](#approvals)). Komanda un to konfigurācijas daļu atslēgas, kuras pakalpojums tai atver, tiek šifrētas nosūtītas komandu pakalpojumam, un izvade tiek straumēta atpakaļ. Skatiet, [ko atver mitinātais komandu pakalpojums un uz cik ilgu laiku](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Veidlapā redzamo atbilstošo CLI komandrindu iekopējiet terminālī vai skriptā.

Izpilde tiek rādīta kā kartīte: soļi un rezultāts ir sadaļā **Izpilde**, bet izdrukātais teksts sadaļā **Izvade**. Ilga komanda turpinās fonā, un lapu var atstāt. Ja pa to laiku konfigurācija bloķējas, kartīte prasa atbloķēšanu un pēc tam turpina.

Atlasītāji ir savstarpēji saistīti: kad izvēlaties ierīci, repozitoriju atlasītājs rāda tikai tās repozitorijus, un atsauču veidotājs saliek `name:tag@machine`. Daži atlasītāji datus iegūst, izpildot komandu reāllaikā, piemēram, ierīces konteineru sarakstu.

Arī daudzas komandas, kas maina konfigurāciju, piemēram, `config set` vai `machine add`, izpildās komandu pakalpojumā. Pakalpojums atdod izmaiņu, un pārlūks to pārbauda un saglabā. Komandas, kas tur nevar izpildīties, piemēram, `config edit`, nonāk konsoles konfigurācijas redaktorā, kur izmaiņa tiek šifrēta un nosūtīta. Par to, kuras komandas darbojas attālināti, skatiet [Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor).

## Ierakstiet komandu

Asistenta teksta lauks pieņem arī komandas, gan savā lapā, gan panelī blakus katrai citai lapai. Rinda, kas sākas ar `rdc`, izpildās uzreiz, un nevienam modelim nejautā. Ierakstot `/`, atveras izvēlne ar komandām un receptēm. Skatiet [Komandas teksta laukā](/lv/docs/ai-console#commands-in-the-text-box).

## Receptes

Recepte izved cauri uzdevumam, uzdodot pa vienam jautājumam, piemēram, pirmais serveris, lietotnes kopija vai rezerves kopija ar pārbaudi. Receptes atrodas virs visu komandu saraksta, lapā **Sākt**, tukšā tērzēšanā un izvēlnē, ko atver `/`.

1. Izvēlieties recepti. Kartītē ir rakstīts, ko tā dara, kādas komandas tā šeit izpilda un kas pēc tam paliek.
2. Uz katru jautājumu atbildiet **Jā** vai **Ne tagad**. Tiek jautāts tikai par to, kā šajā sistēmā trūkst, un katra komanda prasa apstiprinājumus, kas tai vajadzīgi vienmēr.
3. Beigās recepte piedāvā izdzēst to, ko izveidoja, vai paturēt.

Atverot citu lapu, recepte turpinās. **Ne tagad** to beidz un nosauc, kas līdz šim izveidots.

## Apstiprinājumi

Bīstama komanda maina vai dzēš datus ierīcē vai repozitorijā, un tai vajag apstiprinājumu.

- **Drošais režīms (noklusējums).** Konsole parāda visu komandu un prasa vienu pieskārienu apstiprināšanas atslēgai, kas der šai komandai vienu reizi. Komanda, kas kaut ko iznīcina, prasa arī ar roku ierakstīt mērķa nosaukumu.
- **Atļaut ar risku.** Ja organizācija to atļauj, dalībnieks šo režīmu ieslēdz uz laiku no 15 minūtēm līdz 8 stundām. Josla rāda beigu laiku, un režīms beidzas agrāk, ja konfigurācija bloķējas.
- **Neattiecas.** Pamatrepozitoriji un visa repozitorija dzēšana prasa apstiprinājumu arī tad, kad ir ieslēgts režīms „Atļaut ar risku”, un šis režīms neattiecas uz komandām, ko piedāvā MI. Pirms dažiem soļiem MI jautā dalībniekam, bet citi soļi var notikt bez jautājuma.

Pēc noklusējuma atbloķēšanas piekļuves atslēga arī apstiprina. Skatiet [Atbloķēšanas un apstiprināšanas atslēgas](/lv/docs/config-storage#unlock-keys-and-approval-keys).

## Ierīces pievienošana

Komandu pakalpojums pieslēdzas tikai ierīcēm ar reģistrētu resursdatora identitāti. Jaunai ierīcei konsole parāda nospiedumu, un administrators to vienreiz apstiprina. Mainīta resursdatora atslēga tiek noraidīta, līdz administrators apstiprina jauno.

## Navigācija

- Izvēlnes sadaļā **Komandas** ir receptes, pa vienai flīzei katram resursu veidam un visas komandas.
- **Resursu lapās** ir ierīču, repozitoriju un darbu saraksti ar komandām kā darbībām.
- **[Izpildes](/lv/docs/portal-runs)** glabā pēdējo 30 dienu komandas, lai pārskatītu rezultātu un izpildītu komandu vēlreiz.

## Saistītās lapas

- [Konfigurāciju krātuve](/lv/docs/config-storage)
- [Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor)
- [Drošības modelis](/lv/docs/security-model)
