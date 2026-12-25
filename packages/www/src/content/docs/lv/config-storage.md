---
title: "Konfigurāciju krātuve"
description: "Šifrēta CLI konfigurāciju sinhronizācija starp ierīcēm un komandas dalībniekiem ar atbloķēšanas atslēgām, apstiprinājumiem un atsevišķām konfigurācijām katrai komandai"
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: lv
sourceHash: "1ee5ff3f323743c4"
---

# Konfigurāciju krātuve

Konfigurāciju krātuve sinhronizē organizācijas CLI konfigurācijas starp ierīcēm un komandas dalībniekiem. Konfigurācijas pirms augšupielādes šifrē ierīcē, tāpēc serveris glabā tikai šifrētu tekstu un nekad netur atslēgu, kas to atvērtu. Lapā [Konfigurāciju krātuves drošība](/lv/docs/config-storage-security) aprakstīts, pret ko tas aizsargā un pret ko neaizsargā.

## Kā tas darbojas

- **Organizācijas atslēga.** Pēc noklusējuma viena atslēga šifrē visu komandu konfigurācijas. Katram dalībniekam ir aizzīmogota kopija.
- **Atbloķēšanas veidi.** Atbloķēšanas atslēga, tas ir, piekļuves atslēga, kas atver seifu, vai atkopšanas kods. Jebkurš no tiem atver konfigurāciju.
- **Apstiprināšanas atslēgas.** Jebkura piekļuves atslēga. Tā paraksta bīstamas komandas un nekad neatver konfigurāciju.

Atbloķēšana notiek katrā ierīcē atsevišķi. Pēc vienas atbloķēšanas ikdienas darbam CLI piekļuves atslēgai vairs nav jāpieskaras.

## Iestatīšana

Priekšnosacījumi: kontā ieslēgta divu faktoru autentifikācija, piekļuves atslēgu sniedzējs ar PRF atbalstu (vai tālrunis, izmantojot QR), kā arī Chrome 133+, Edge 133+, Firefox 130+ vai Safari 17+.

1. Portāla iestatījumos atveriet **Seifs** un noklikšķiniet uz **Iestatīt seifu**.
2. Reģistrējiet atbloķēšanas atslēgu un noklikšķiniet uz **Izveidot krātuvi**.
3. Saglabājiet **atkopšanas komplektu**. Bez tā iestatīšanu nevar pabeigt.
4. Pievienojiet otru atbloķēšanas atslēgu, lai vienas ierīces zaudēšana neliegtu piekļuvi.
5. Savienojiet CLI:

```bash
rdc vault enable
```

Komanda izdrukā saiti un savienošanas pārī kodu. Atveriet saiti pārlūkā, kurā ir pierakstīts tas pats konts, apstipriniet kodu un atbloķējiet. Sīkāk skatiet [Reģistrēšana un sinhronizēšana](/lv/docs/config-storage-sync).

## Atbloķēšanas un apstiprināšanas atslēgas

Pēc noklusējuma viena piekļuves atslēga veic abus uzdevumus, ja tā spēj atbloķēt. Dalībnieks vai visa organizācija var prasīt atsevišķu apstiprināšanas atslēgu. Piekļuves atslēgu saderība un atkopšanas komplekts aprakstīti lapā [Atslēgas un atkopšana](/lv/docs/config-storage-keys).

## Apstiprinājumi

Bīstama komanda maina vai dzēš datus ierīcē vai repozitorijā.

- **Drošais režīms (noklusējums).** Katrai bīstamai komandai vajag vienu pieskārienu apstiprināšanas atslēgai, un tas der šai komandai vienu reizi.
- **Atļaut ar risku.** Pēc noklusējuma izslēgts. Īpašnieks vai administrators to atļauj organizācijai, pēc tam dalībnieks to ieslēdz uz laiku no 15 minūtēm līdz 8 stundām. Līdz tā beigām redzama josla.
- **Neattiecas.** Pamatrepozitoriji un visa repozitorija dzēšana prasa apstiprinājumu arī tad, kad ir ieslēgts režīms „Atļaut ar risku”, un šis režīms neattiecas uz komandām, ko piedāvā MI. Pirms dažiem soļiem MI jautā dalībniekam, bet citi soļi var notikt bez jautājuma.

## Konfigurācijas katrai komandai

Organizācijas iestatījums nosaka, cik konfigurāciju var būt komandai. Īpašnieks vai administrators to maina lapā Seifs pēc savas identitātes apstiprināšanas.

| Iestatījums | Darbība |
|---|---|
| **Viena** (noklusējums) | Katrai komandai ir viena konfigurācija. |
| **Vairākas** | Komandai var būt vairāk par vienu. |

- Organizācijas, kurās komandai jau bija vairākas konfigurācijas, sāk ar **Vairākas**. Pārslēgties atpakaļ uz **Viena** nevar, kamēr kādai komandai ir vairāk par vienu.
- Komandas pirmā konfigurācija ir tās **noklusējuma** konfigurācija, un konsole atver to. Ja noklusējuma konfigurāciju izdzēš, par noklusējuma kļūst vecākā no atlikušajām.
- Ja ir iestatīts **Viena**, `rdc vault enable` komandā, kurai jau ir konfigurācija, piedāvā pievienoties tai. Bez termināļa tā beidzas ar kļūdu, kurā nosaukts konfigurācijas id. Lai pievienotos, palaidiet vēlreiz ar `--config-id <id>`.

## Konfigurāciju nosaukumi

Konfigurācijai var būt nosaukums, piemēram, `prod-eu`. Nosaukumu pirms augšupielādes šifrē pārlūkā vai CLI, tāpēc serveris glabā tikai šifrētu tekstu un nekad to nelasa. Nosaukumi komandā ir unikāli, tos salīdzina, neņemot vērā burtu lielumu un liekas atstarpes, un to garums ir no 1 līdz 64 rakstzīmēm. Konfigurācijai bez nosaukuma redzams tās īsais id.

```bash
rdc vault enable --name prod-eu
```

- **Esošs nosaukums.** CLI bez uzvednēm pievienojas komandas konfigurācijai ar šo nosaukumu.
- **Jauns nosaukums.** CLI izveido konfigurāciju ar šo nosaukumu.
- **Aizņemts nosaukums.** Komanda beidz darbu un nosauc esošās konfigurācijas id. Izvēlieties citu nosaukumu vai, lai pievienotos, norādiet `--config-id <id>`.
- **Noklusējums.** Bez `--name` izmanto lokālās konfigurācijas nosaukumu.

Portālā **Nosaukt** piešķir nosaukumu konfigurācijai, kurai tā nav, bet pārdēvēšana to maina. Atslēgas maiņa no jauna šifrē visus nosaukumus.

## Citu dalībnieku izmaiņas

Kad cits dalībnieks nosūta izmaiņas, portāls uzzina par jauno versiju piecu minūšu laikā vai uzreiz, kad logs kļūst aktīvs, un katrs lasītājs redz, kas to ierakstījis.

- **Uznirstošais paziņojums.** Atbloķēts portāls pats ielādē jaunāko versiju un parāda paziņojumu, piemēram, `v43 by <name>, 2 min ago: machines/x changed`, ar pirmajiem diviem mainītajiem ceļiem un pārējo skaitu.
- **Bloķēts.** Bloķēts portāls neko neielādē un vienreiz katrai versijai parāda `Config changed (v43 by <name>). Unlock to load.`
- **Apvienošana redaktorā.** Konfigurācijas redaktors nekad nepārraksta nesaglabātas izmaiņas. Tas parāda joslu, ka ir jaunāka versija, un apvieno saglabāšanas brīdī: izmaiņas dažādos laukos tiek apvienotas, bet abās pusēs mainīts lauks tiek uzskaitīts, lai katrā rindā var paturēt savu labojumu vai ņemt otru versiju. Saglabāt nevar, līdz izvēlēta katra rinda un rezultāts iztur shēmas pārbaudi.
- **CLI.** `rdc vault status` rāda kešatmiņā esošo versiju un servera versiju, kā arī to, kas un kad to ierakstījis. Bezsaistē tā izdrukā `serverVersion: unknown`. Ja nosūtīšana pēc trim mēģinājumiem joprojām konfliktē, tiek nosaukta servera versija un autors un norādīta komanda `rdc vault refresh`.

## Komandu izolācija

Pāreja uz atsevišķu seifu katrai komandai šajā versijā nav pieejama.

Organizācijas īpašnieks var piešķirt katrai komandai savu konfigurāciju krātuvi un atslēgu. Īpašnieks to apstiprina ar piekļuves atslēgu un pēc tam tur lapu atvērtu, kamēr pārlūks katras komandas visas saglabātās konfigurāciju versijas pārceļ zem šīs komandas jaunās atslēgas. Beigās vienreiz parāda atkopšanas komplektu, kas atver visas jaunās krātuves. Ikviens, kam pirms izmaiņas bija organizācijas atslēga, to patur, tāpēc viņa jau iegūtais paliek lasāms; izolācija aizsargā to, kas ierakstīts pēc tam.

## Kas vēl nav pieejams

Citu noklusējuma konfigurāciju portālā vēl nevar izvēlēties. Kamēr komandu izolācija nav ieslēgta, visu komandu konfigurācijām ir viena organizācijas atslēga, un komandu tvērums ir servera puses piekļuves kontrole, nevis kriptogrāfiska izolācija.

## Saistītās lapas

- [Atslēgas un atkopšana](/lv/docs/config-storage-keys): piekļuves atslēgas, atkopšanas komplekts, dalībnieki un atslēgas maiņa
- [Reģistrēšana un sinhronizēšana](/lv/docs/config-storage-sync): reģistrācija bez grafiskās vides, lasīšana bezsaistē, versijas
- [Konfigurāciju krātuves drošība](/lv/docs/config-storage-security): aizsardzība, ierobežojumi un problēmu novēršana
- [Drošības modelis](/lv/docs/security-model): kas ko var redzēt
- [Tīmekļa konsole](/lv/docs/web-console): atbloķēšana pārlūkā
