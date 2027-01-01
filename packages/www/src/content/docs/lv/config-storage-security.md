---
title: Konfigurāciju krātuves drošība
description: "Vai Rediacc var nolasīt saglabātās paroles un atslēgas? Ko konfigurāciju krātuve aizsargā, ko tā nevar aizsargāt un kā novērst biežākās kļūdas."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: lv
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Konfigurāciju krātuves drošība

Rediacc nevar nolasīt paroles, atslēgas vai citas vērtības no saglabātas konfigurācijas, jo tā serverī nav atslēgas, kas to atvērtu. Citādi ir ar komandu vai tērzēšanu, kas darbojas mitinātajā komandu pakalpojumā: šis pakalpojums vajadzīgās daļas uz ierobežotu laiku atver savā darba atmiņā ([ko tas atver un uz cik ilgu laiku](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Konfigurāciju krātuve ir veidota tā, lai servera glabāto datu kompromitēšana neatklātu konfigurāciju. Serveris, kas pasniedz izmainītu tīmekļa lietotni, ir cits gadījums. Šajā lapā ir aprakstīts, kas ir aizsargāts, ko nevar novērst neviens risinājums un kā novērst biežākās kļūdas.

## Kas ir aizsargāts

Saglabātās konfigurācijas paliek konfidenciālas arī tad, ja serveris ir kompromitēts: tajā nav ne organizācijas atslēgas, ne atbloķēšanas noslēpuma, ne privātās atslēgas. Katra konfigurācija ir piesaistīta savai krātuvei, komandai un versijai, tāpēc serveris nevar nevienu nepamanīti apmainīt vai pārveidot.

Pēc noklusējuma komandas nodala **servera puses piekļuves kontrole, nevis kriptogrāfiska izolācija**: visu komandu konfigurācijas šifrē viena organizācijas atslēga, un serveris nosaka, kuru komandu konfigurācijas dalībnieks drīkst lasīt. Ja ir ieslēgta [komandu izolācija](/lv/docs/config-storage#team-isolation), katrai komandai ir sava atslēga; organizācijas pāreja uz to šajā versijā nav pieejama.

## Ko nevar novērst neviens risinājums

Izstrādātāja rīkus paša cilvēka atbloķētā pārlūkā, skriptu, kas darbojas lapā, kamēr tā ir atbloķēta, ļaunprātīgu tīmekļa lietotni, ko piegādā neuzticams serveris, un pārlūka paplašinājumus ar piekļuvi lapai.

## Ko serveris var un ko nevar

| Serveris var | Serveris nevar |
|---|---|
| Redzēt konfigurāciju id, komandas, versiju numurus, laikspiedolus, datu objektu lielumus, lauku skaitu un veidus un klientu IP adreses | Redzēt ierīču, repozitoriju vai krātuvju nosaukumus (tie ir aizklāti) vai jebkādu konfigurācijas vērtību |
| Redzēt konfigurācijas aizzīmogoto daļu skaitu (katra ierīce, repozitorijs un MI pakalpojumu sniedzējs ir sava daļa, tāpat arī iestatījumi un atslēgas) un tādējādi redzēt, ka daļa ir pievienota vai noņemta | Redzēt daļas nosaukumu |
| Atteikt, aizkavēt vai dzēst konfigurācijas un to vēsturi | Pasniegt vienas konfigurācijas saturu kā citas vai to rediģēt tā, lai ierīce to nepamanītu |
| Pasniegt vecu versiju ierīcei, kas jaunāku nekad nav redzējusi | Pasniegt CLI versiju, kas vecāka par jau redzēto |
| Paslēpt no jums versiju vai paturēt jūsu izdzēstas versijas kopiju | Uzdot vienu versiju par citu |

## Pārlūkā

- Organizācijas atslēga paliek vienā pārlūka fona procesā, un to nevar eksportēt. Viena atbloķēšana der visām atvērtajām cilnēm.
- Noslēpumi tiek rādīti maskēti, un vienlaikus uz 2 minūtēm tiek atklāta viena vērtība.
- Konfigurācija bloķējas pēc pieprasījuma, izrakstoties vai pēc dalībnieka izvēlēta dīkstāves laika (no 5 minūtēm līdz 4 stundām, pēc noklusējuma 30 minūtes), kura augšējo robežu nosaka organizācija. Bloķēšana pārtrauc arī komandu sesijas un režīmu „Atļaut ar risku”.

## Citi aizsardzības pasākumi

- **Dzēšanai vajag zināšanas.** Lai noņemtu iesniegtu vērtību, jāpierāda, ka tā bija zināma, tāpēc aģents ar daļēju piekļuvi nevar nemanāmi izmest laukus.
- **Mainīgas pilnvaras.** Konfigurācijas pilnvaras nomainās katrā pieprasījumā, ir piesaistītas pirmās lietošanas IP adresei un zaudē derīgumu, ja tās nelieto 7 dienas.
- **Aizzīmogots glabāšanā.** Lokālā kešatmiņa un pilnvaru faili satur noslēpumus tikai šifrētā tekstā ar atslēgu OS atslēgu glabātavā, tāpēc nokopēts konfigurācijas fails vai rezerves kopija tos neatklāj, kamēr aizzīmogošana ir ieslēgta (`rdc config seal off` un `REDIACC_SECRET_STORE=file` to izslēdz; skatiet [Konfigurāciju krātuves reģistrēšana un sinhronizēšana](/lv/docs/config-storage-sync)).
- **Atsaukšana.** Noņemot dalībnieku, viņa atslēgas un pilnvaras tiek dzēstas nekavējoties. Tas, ko viņš jau ir ielādējis, paliek viņa ierīcē, un nākamā atslēgas maiņa neļauj ar veco atslēgu atvērt vēlākas versijas.

## Problēmu novēršana

| Kļūda | Cēlonis | Risinājums |
|---|---|---|
| PRF netiek atbalstīts | Piekļuves atslēga nevar radīt PRF noslēpumu | Lietojiet to kā apstiprināšanas atslēgu un atbloķējiet ar sniedzēju, kas atbalsta PRF, vai tālruni ar QR kodu |
| X25519 netiek atbalstīts | Pārlūks ir pārāk vecs | Atjauniniet uz Chrome 133+, Edge 133+, Firefox 130+ vai Safari 17+ |
| Jau konfigurēts | Organizācijai jau ir krātuve | Pārvaldiet to adresē `/account/config-storage` |
| Pilnvaras derīgums beidzies | 7 dienas bez aktivitātes vai tīkla maiņa | Palaidiet `rdc auth login` vai `rdc vault enable` |
| Konfigurācija atgriezās vecākā versijā | Serveris atdeva vecāku kopiju, nekā ierīce jau redzējusi | Mēģiniet vēlreiz un, ja tas atkārtojas, ziņojiet |
| Nevar noņemt pēdējo dalībnieku | Krātuve tiktu neatgriezeniski bloķēta | Vispirms pievienojiet citu dalībnieku |
| Apstiprinājums noraidīts | Komanda pēc apstiprināšanas mainījās vai apstiprinājums jau izmantots | Palaidiet komandu vēlreiz un apstipriniet to |

## Saistītās lapas

- [Konfigurāciju krātuve](/lv/docs/config-storage)
- [Drošības modelis](/lv/docs/security-model)
- [Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor)
