---
title: "Kontrolpunkti un vēsture"
description: "Ko saglabā kontrolpunkts, kā lasīt vēsturi un izmaiņas, kā atgriezties jaunā kopijā un cik katrs kontrolpunkts izmaksā jūsu plānā."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: lv
sourceHash: "895d77c23b59d58b"
---

# Kontrolpunkti un vēsture

**Kontrolpunkts** ir saglabāts visa repozitorija stāvoklis: lietotne, tās datubāze un faili kopā. `rdc repo commit` to izveido vienā mirklī jebkura lieluma repozitorijā, jo kontrolpunktam ar darba kopiju ir kopīgi visi nemainītie dati. Kontrolpunkti dod operatoram vai viņa uzdevumā strādājošam MI aģentam lasāmu vēsturi, iespēju redzēt, kas mainījies, un drošu veidu, kā atgriezties.

## Kas ir kontrolpunkts

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Darba kopijai jābūt piemontētai, un tā drīkst darboties. Kontrolpunkts reģistrē ziņojumu, autoru, laiku un iepriekšējo kontrolpunktu, tā kontrolpunkti veido vēsturi. Darba kopija turpina darboties bez izmaiņām. Komanda izdrukā kontrolpunkta GUID un lokālajā konfigurācijā ieraksta, kur kontrolpunkts atrodas.

Kontrolpunkts ir tikai lasāms. To nevar piemontēt vai palaist, un vēlāk nekas to nevar mainīt, tāpēc tas ir uzticams punkts, kur atgriezties. Lai to palaistu vai rediģētu, atveriet to jaunā kopijā ar `checkout` (skatiet [Atgriešanās](#go-back)).

## Konsekvents kā pēc avārijas

Strādājošas lietotnes kontrolpunkts ir konsekvents kā pēc avārijas: tajā ir tas, ko pēkšņs strāvas pārtraukums atstātu diskā. Datubāzes ar žurnālu vai pirmsrakstīšanas žurnālu (PostgreSQL, MySQL, SQLite un vairums citu) nākamajā palaišanā atgūstas no šī stāvokļa, tāpat kā pēc strāvas pārtraukuma. Rakstīšanas darbības, kas vēl ir lietotnes atmiņā, kontrolpunktā nav. Lai stāvoklis būtu pilnīgi mierīgs, pirms kontrolpunkta izveides apturiet lietotni ar `rdc repo down`.

## Vēstures lasīšana

```bash
rdc repo log my-app:work
```

`log` uzskaita darba kopijas kontrolpunktus, jaunākos vispirms, ar katra ziņojumu, autoru un laiku. Tas lasa tikai vēstures ierakstus, tāpēc neko neatbloķē un paliek ātrs, lai cik daudz kontrolpunktu būtu.

## Kas ir mainījies

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` uzskaita failus, kas pievienoti, mainīti, dzēsti vai pārdēvēti starp diviem saistītiem stāvokļiem, piemēram, starp kontrolpunktu un darba kopiju vai starp diviem kontrolpunktiem. Tas darbojas, nelasot repozitorija datus, tāpēc tā izmaksas atbilst izmaiņu apjomam, nevis repozitorija izmēram. `--content <path>` parāda viena teksta faila atšķirības pa rindām. Visas iespējas skatiet lapā [rdc repo diff](/lv/docs/repo-diff).

## Atgriešanās

Atgriešanās neko nepārraksta. `checkout` iekopē kontrolpunktu **jaunā** rakstāmā kopijā, bet darba kopija un visi kontrolpunkti paliek, kā bija:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Pirmais arguments ir darba kopijas zara nosaukums (skatiet [Zaru nosaukumi](#branch-names)) vai, bez `--from`, pilns kontrolpunkta GUID, kādu izdrukā `rdc repo commit` un `rdc repo log`. Pierakstot kā `<guid>@<machine>`, tiek nosaukta arī ierīce, kurā atrodas kontrolpunkts. Palaidiet jauno kopiju, pārbaudiet to un paturiet vai izdzēsiet. Kad tai jāaizstāj produkcijas vide, `rdc repo promote my-app:rollback-test` padara to par produkcijas vides repozitoriju. Šī darbība ir destruktīva, jo aizstāj to, kas ir produkcijas vidē, tāpēc tā maina pamatrepozitoriju un vienmēr prasa apstiprinājumu: ja konfigurācija atrodas [konfigurāciju krātuvē](/lv/docs/config-storage), ar pieskārienu piekļuves atslēgai.

## Apvienošana

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Apvienošana apzināti ir rupja. Bez `--resolve` mērķis pārņem visu avota stāvokli. Ar `--resolve ours` vai `--resolve theirs` faili, kas mainīti vienā pusē, tiek ņemti no šīs puses, bet abās pusēs mainītie faili tiek ņemti veseli no karodziņā nosauktās puses. Apvienošanas pa rindām un konfliktu marķieru nav. Skatiet [Komitu apvienošana un tīrīšana](/lv/docs/repo-branching-merge).

## Sakopšana

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nekas netiek noņemts automātiski: saglabāšanas politikas nav. Kontrolpunkts aizņem vietu diskā tikai datiem, kas mainīti pēc tā, taču tas uzkrājas, tāpēc krātuve aug ar katru kontrolpunktu, līdz tiek palaists `gc`. `gc` dzēš kontrolpunktus, kurus nesasniedz neviens zara nosaukums un neviens `HEAD`, un tikai ar `--apply`. Tā neaiztiek to, ko aizstājusi paaugstināšana (promote), proti, ierakstus ar atzīmi `pre-promote-`.

## Zaru nosaukumi

```bash
rdc repo branch my-app:work --branch before-migration
```

Zara nosaukums norāda uz darba kopijas jaunāko kontrolpunktu, tāpēc `checkout` var nosaukt to GUID vietā. Zaru nosaukumi, `HEAD` un iepriekšējo pozīciju ieraksti atrodas lokālajā CLI konfigurācijā, nevis ierīcē, tāpat kā Git nodala objektus un atsauces. Nosūtot kontrolpunktu uz citu ierīci, tiek nosūtīts kontrolpunkts, nevis tā zaru nosaukumi.

## MI aģentiem

[MCP serveris](/lv/docs/ai-agents-mcp) piedāvā tās pašas darbības kā rīkus: `repo_commit`, `repo_log`, `repo_diff` un `repo_checkout`. Aģents var izveidot kontrolpunktu pirms riskanta soļa, izlasīt, ko tā darbs ir mainījis, un sākt no jauna no kontrolpunkta jaunā kopijā, neskarot produkcijas vidi. Produkcijas vides repozitorija mainīšana paliek aizliegta, ja vien cilvēks to neatļauj; skatiet [MI aģentu drošība](/lv/docs/ai-agents-safety).

## Cik izmaksā kontrolpunkts

Katrs kontrolpunkts ir jauns repozitorijs ar savu licenci, un tāpat katra ar checkout izveidota kopija.

- **Ar kontu** (Free konts vai maksas plāns) katrs kontrolpunkts un katra ar checkout izveidota kopija izmanto vienu servera uzstādīšanu no plāna mēneša apjoma. Uzstādīšanu skaits mēnesī ir [plāna ierobežojumos](/lv/docs/subscription-licensing). Viens kontrolpunkts izmanto tieši vienu uzstādīšanu, un vēlāka tā licences pagarināšana neizmanto nevienu.
- **Kontrolpunkti netiek ieskaitīti repozitoriju ierobežojumā.** Ierobežojumā tiek skaitīti tikai oriģinālie repozitoriji, tāpēc gara vēsture nekad nepārsniedz plāna ierobežojumu.
- **Bez konta** (bezmaksas licence) katrs kontrolpunkts un katra ar `checkout` izveidota kopija izmanto vienu no 3 bezmaksas licencēm, kas ierīcei var būt vienlaikus; katra ir derīga 48 stundas.

Vairāk kontrolpunktu ir viens no iemesliem pāriet uz maksas plānu: lielāks uzstādīšanu apjoms ļauj izveidot kontrolpunktus bieži, piemēram, pirms katras aģenta palaišanas.

**Saistītās lapas:** [Zarošana kā Git](/lv/docs/repo-branching), [rdc repo diff](/lv/docs/repo-diff), [Zarošanas pamācība](/lv/docs/tutorial-branching), [MI aģentu drošība](/lv/docs/ai-agents-safety).
