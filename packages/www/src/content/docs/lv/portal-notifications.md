---
title: Portāla paziņojumi un e-pasta paziņojumi
description: Lapa „Paziņojumi” licenču, rezerves kopiju un konta brīdinājumiem un lapa /account/notifications, kurā nosaka, kurus e-pastus portāls sūta.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: lv
sourceHash: "bb35d442e0f794b3"
---

# Portāla paziņojumi un e-pasta paziņojumi

Portāls par notikumiem ziņo divās vietās. Abas lapas portālā saucas „Paziņojumi”. Adresē **/account/notices** ir saraksts ar brīdinājumiem par licencēm, rezerves kopijām un kontu. Adresē **/account/notifications** nosaka, par kuriem no šiem notikumiem pienāk arī e-pasts.

## Paziņojumi

Lapa „Paziņojumi” adresē **/account/notices** ļauj uzzināt, kam jāpievērš uzmanība, negaidot e-pastu: licencei tuvojas atsvaidzināšanas termiņš, rezerves kopēšana neizdevās, sertifikāta derīgums drīz beigsies. Paziņojumus glabā 180 dienas. Zvaniņš portāla galvenē rāda nelasīto skaitu un atver dažus jaunākos, un „Skatīt visu” ved uz pilno lapu.

Galvenās darbības:

- **Atzīmēt kā lasītu** noņem nelasītā statusu vienam paziņojumam. **Atzīmēt visus kā lasītus** zvaniņā to noņem visiem.
- **Noraidīt** izņem paziņojumu no saraksta.
- **Rādīt informāciju** izvērš paziņojumu, kas apvieno vairākus repozitorijus vai licences. Repozitoriju nosaukumi parādās, kad konfigurāciju krātuve ir atbloķēta, un līdz tam katram vienumam redzamas tā GUID pirmās 8 rakstzīmes.
- **Atvērt laika līniju** parādās kriminālistikas anomālijas paziņojumā un pāriet uz skartā repozitorija laika līniju.
- **Tālāk** rāda senāku vēsturi.

Licences paziņojumā uzskaitīta katra licence ar tās atsvaidzināšanas termiņu un galīgā derīguma termiņa datumu. Precīzo komandu, kas katru pagarina, parāda `rdc plan status`. Licenci, kuras repozitorija vairs nav, noņem ar `rdc plan retire <guid>` vai ar „Noraidīt” lapā „Plāns”.

### Uznirstošie logi

Jauns paziņojums parādās arī kā uznirstošs logs portāla apakšējā labajā stūrī, vienlaikus tikai vienā pārlūka cilnē. Paziņojumi, kas bija jau pirms pirmā apmeklējuma attiecīgajā pārlūkā, neuznirst.

- **Atzīmēt kā lasītu** atzīmē paziņojumu kā lasītu un samazina zvaniņa skaitītāju.
- **Aizvērt** paslēpj uznirstošo logu un atstāj paziņojumu nelasītu.
- Informatīvie un brīdinājuma logi pazūd pēc 10 sekundēm, un laiks apstājas, kad uz tiem ir peles kursors vai fokuss. Kritiskie paliek redzami, līdz uz tiem reaģējat.
- Vienlaikus tiek rādīti ne vairāk kā trīs, un `+N more` atver zvaniņa sarakstu.

Slēdzis **Rādīt jaunus paziņojumus uznirstošos logos** sadaļā **Portālā** lapā **/account/notifications** izslēdz uznirstošos logus. Zvaniņš nemainās.

## Paziņojumu iestatījumi

Lapā „Paziņojumu iestatījumi” adresē **/account/notifications** izvēlas, kurus e-pastus portāls sūta. Katram dalībniekam ir savi iestatījumi, un katrs slēdzis stājas spēkā uzreiz.

Lapā ir trīs grupas:

- **Drošība.** E-pastus par paroles, e-pasta adreses un divu faktoru autentifikācijas izmaiņām sūta vienmēr, un tiem ir atzīme „Obligāts”. Var izslēgt ziņas par pierakstīšanos no jaunas ierīces, CLI ierīču apstiprinājumiem, API pilnvaras izveidi, bloķēšanu pēc neveiksmīgiem pierakstīšanās mēģinājumiem un atsauktām sesijām.
- **Organizācija un produkts.** Pieņemti uzaicinājumi, lomu un komandas izmaiņas, repozitoriju atsvaidzināšanas un termiņa beigu atgādinājumi, licences pagarināšanas atgādinājumi, rezerves kopiju stāvoklis, sertifikātu, testa licenču un deleģēšanas sertifikātu termiņa beigas un kriminālistikas anomāliju brīdinājumi. Notikumu nosūta tikai tad, ja dalībnieka lomai tas ir svarīgs.
- **Jaunumi e-pastā.** Vadīklas „Abonēt” un „Vairs neabonēt” pārvalda produkta jaunumus un jaunumu vēstules neatkarīgi no iepriekš minētajiem konta e-pastiem.
