---
title: Izpildes dati portālā
description: Vienas izpildes lapa ar tās stāvokli, autoru, ilgumu, soļiem un izvadi un pogām Izpildīt vēlreiz un Izpildīt tagad.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: lv
sourceHash: "774576272a299b44"
---

# Izpildes dati portālā

Katrai saglabātai izpildei ir lapa **/account/console/runs/:runId**, ko atver ar saiti **Izpildes dati** saraksta [Izpildes](/lv/docs/portal-runs) rindā. Virsrakstā ir komanda un ierīce, kurā tā izpildīta, bet zem tā mazā šriftā ir izpildes identifikators.

## Bloķēta konfigurācija

Izpildes izvade ir šifrēta ar organizācijas konfigurācijas atslēgu. Kamēr konfigurācija ir bloķēta, lapā redzama tikai slēdzene un **Atbloķējiet, lai skatītu šo izpildi** ar atbloķēšanas uzvedni. Nekas par izpildi netiek nolasīts vai parādīts, līdz konfigurācija ir atbloķēta, jo pat komanda un stāvoklis atklātu, kas tika izpildīts.

## Fakti

Pēc atbloķēšanas lapā redzams:

- **Stāvoklis** kā teksts un birka.
- **Izpildīja**: pierakstītais lietotājs vai komandas loceklis.
- **Sākts** pēc pārlūka vietējā laika.
- **Ilgums** vai **Notiek**, kamēr izpilde vēl turpinās.
- **Kļūdas kods** neizdevušai izpildei.

Zem faktiem atrodas izpildes kartīte. Sarunā un komandas lapā izpilde tiek rādīta ar tādu pašu kartīti.

## Rezultāts un izvade

Kartītei ir divas cilnes:

- **Izpilde** rāda soļus, katra tā soļa ilgumu, kas to paziņojis, un rezultātu. Neizdevusies izpilde pasaka, kāpēc tā neizdevās un kas pēc tās palicis.
- **Izvade** rāda tekstu tādu, kāds tas tika izdrukāts, ne vairāk kā pēdējos 8 KB. **Kopēt** to ievieto starpliktuvē, un, ja izvade bija garāka, uz pogas rakstīts **Kopēt (daļēji)**.

Asistenta izpildītas komandas saglabāto izvadi atver, vienreiz nospiežot **Parādīt izvadi**, jo tajā var būt vērtības, kas asistentam bija paslēptas. Izpildei, kas neko neizdrukāja, rakstīts **Izvade netika ierakstīta.** Ja izvadi ar pašreizējo atslēgu nevar atvērt, rakstīts **Izvadi neizdevās atvērt.**

## Darbs, kas turpinās

Atsaistīta izpilde, kas vēl notiek, seko savam darbam ierīcē, un soļi kartītē parādās, tiklīdz tie pienāk. Pabeigta izpilde neko nevaicā izpildītājam, tāpēc ierīce, kas darbu vairs nezina, nevar pārvērst saglabātu atbildi kļūdā.

## Izpildīt vēlreiz un Izpildīt tagad

**Izpildīt vēlreiz** ieraksta saglabāto komandrindu asistenta teksta laukā un neko neizpilda, tāpēc, nospiežot Enter, joprojām notiek visas parastās pārbaudes. Opcijas, ko noņēma noslēpumu maskēšana, paliek tukšas un ir nosauktas rindā **Ievadiet vēlreiz**, bet opcijas, kuru šajā versijā vairs nav, tiek izlaistas un nosauktas. Poga gaida, līdz izpilde ir atbildējusi, un, ja komandas vairs nav, tā nav pieejama un ir norādīts iemesls.

**Izpildīt tagad** redz tikai izpildes autors un tikai komandai, kas nav destruktīva un kurā nebija maskētu argumentu. Ar vienu klikšķi saglabātos argumentus iesniedz un atver jaunās izpildes lapu. Izpildei, ko sāka asistents, tā vietā ir **Atvērt sarunu**.

## Nepieejamas izpildes

Izpildei, kas pēc 30 dienām ir izdzēsta, nekad nav pastāvējusi vai pieder komandai, ko skatītājs neredz, ir viena neitrāla lapa: **Šī izpilde nav pieejama. Izpildes glabā 30 dienas.** ar saiti **Atpakaļ uz izpildēm**. Atbilde visos gadījumos ir vienāda, tāpēc tā neko neatklāj par citas komandas izpildēm. Ja nolasīšana neizdodas cita iemesla dēļ, redzams teikums un poga **Pārlādēt**, kas tikai nolasa vēlreiz.
