---
title: "Atsarginės kopijos atsisiuntimas"
description: "Nukopijuokite šifruotą saugyklos atvaizdą į vietinį katalogą ar išorinį diską, laikykite po vieną failą kiekvienai momentinei kopijai arba atkurkite jį iš atsarginių kopijų duomenų saugyklos be jokio įrenginio."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: lt
sourceHash: "081d4435f059ca03"
---

# Atsarginės kopijos atsisiuntimas

`rdc backup download` išsaugo šifruoto saugyklos atvaizdo kopiją vietiniame kataloge ar išoriniame diske. Kopija yra tas pats šifruotas tekstas, kuris yra įrenginyje, o ją atveriantis disko raktas lieka konfigūracijoje, todėl saugiausia jį išlaikyti įsiregistravus į [konfigūracijų duomenų saugyklą](/lt/docs/config-storage). Be disko rakto atvaizdo atverti neįmanoma.

## Atsisiuntimas iš įrenginio

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Prijunkite diską. `--to` turi būti esamas įrašomas katalogas, jis niekada nesukuriamas.
2. Paleiskite komandą. Kiekvieno vykdymo metu laikinai padaroma momentinė saugyklos kopija, skirtumai nusiunčiami su rsync, o sha256 palyginama su įrenginio momentine kopija.
3. Atvaizdą rasite kelyje `<machine>/<name>.<tag>.<time>.img`, šalia jo yra failas `.state.json`.

Kiekvienas vykdymas įrašo atskirą failą, todėl ankstesnės kopijos lieka. Norėdami sutaupyti perdavimo ir vietos, pridėkite `--update`: tada vykdymas naujausią ankstesnę kopiją rsync skirtumais paverčia nauja momentine kopija, ir paskirties vietoje pakanka vietos vienai kopijai, o ne dviem. Senesnės kopijos po to nebėra, o išvestyje nurodomos abi momentinės kopijos. `--update <file>` pasirenka kitą kopiją. Pirmiausia patikrinama laisva vieta.

Naudingos parinktys: `--all -m <machine>` nukopijuoja kiekvieną įrenginio pagrindinę (grand) saugyklą (`--include-forks` prideda atšakas), `--bwlimit <rate>` riboja spartą (`100Mbps`, `12.5M`), `--checkpoint` pirmiausia užfiksuoja saugyklos būseną, `--retries <n>` nustato pakartojimų skaičių po tinklo trikties (numatyta 3), `--skip-verify` praleidžia sha256 palyginimą, o `--skip-space-check` tik įspėja, užuot atsisakiusi, kai laisvos vietos gali neužtekti.

### Nutrauktas vykdymas

Būsenos faile įrašomas `status`, kuris lieka `incomplete` (naudoti negalima), kol vykdymas nepatikrintas. Po nutraukimo paleiskite tą pačią komandą dar kartą. Siunčiami tik skirtumai, o kai būsena tampa `complete`, komanda baigiasi kodu 0.

### Reikalavimai ir diskai

Perdavimui vietoje reikia rsync 3.1.3 ar naujesnės versijos, SFTP atsarginio varianto nėra. macOS paleiskite `brew install rsync`, nes su sistema pateikiamas openrsync to atlikti negali. Windows įdiekite MSYS2 su rsync arba naudokite darbalaukio programą. FAT32 negali laikyti didesnio nei 4 GiB failo, todėl vykdymas atmetamas. exFAT be retųjų (sparse) failų palaikymo išsaugo visą tariamąjį dydį.

## Atsisiuntimas iš atsarginių kopijų duomenų saugyklos

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` atkuria atvaizdą iš fragmentų duomenų saugyklos (chunk store) be jokio įrenginio. Nurodomas lygiai vienas saugyklos pavadinimas ir nė viena iš aukščiau aprašytų atsisiuntimo iš įrenginio parinkčių, nes gaunant iš duomenų saugyklos kiekvienas fragmentas patikrinamas ir darbas pratęsiamas savaime.

- **Žetonas.** `REDIACC_TOKEN` reikia apimčių `backup:read` ir `backup:restore`. CLI prisijungimas niekada neturi `backup:restore`, todėl žetoną sukurkite portalo puslapyje „API žetonai“, komandai, būdami organizacijos savininku ar administratoriumi.
- **Momentinė kopija.** Gaunama naujausia nurodytos saugyklos momentinė kopija. Atšaka turi savo momentines kopijas, todėl nurodykite ją kaip `name:tag`. `--at <time|snapshot>` pasirenka kitą, o `--from <storeId>` skaito vieną nurodytą [duomenų saugyklą](/lt/docs/backup-destinations).
- **Scenarijus.** Kai saugyklos atsarginės kopijos ateina iš dviejų įrenginių ir `rdc` negali nustatyti, kuris įrenginys turimas omenyje, scenarijus atmetamas. Vieną kartą nurodykite įrenginį kaip `mail@<machine>`, ir ta pati komanda veiks kas naktį. Jei įrenginio nėra konfigūracijoje, atmetimo pranešime pateikiamas kodas, kurį reikia naudoti vietoj jo pavadinimo.
- **Pratęsimas.** Nutraukus gavimą, dalinė kopija išlieka, ir ta pati komanda tęsia darbą.

Atvaizdas įrašomas į `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` yra momentinės kopijos UTC laikas ir trumpasis ID, todėl kiekviena momentinė kopija turi savo failą, ir vienas atsisiuntimas niekada nepakeičia kito. Ne Linux sistemoje atvaizdas lieka užšifruotas ir vietoje neatveriamas, todėl nusiųskite jį į Linux įrenginį komanda `rdc backup upload`.

Norint sutaupyti perdavimo ir vietos, `--update <file>` senesnį to paties katalogo atvaizdą paverčia gaunama momentine kopija. Senesnio atvaizdo po to nebėra, o išvestyje nurodomos abi momentinės kopijos.

## Kopijos įkėlimas atgal

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` nusiunčia atsisiųstą atvaizdą į įrenginį ir užregistruoja jį kaip naują saugyklą. Po nutraukimo perdavimas pratęsiamas, o įrenginys, prieš padėdamas atvaizdą į vietą, patikrina sha256 ir patvirtina, kad tai tinkama šifruota saugykla. Disko raktą pateikia šalia atvaizdo esantis būsenos failas, o jei failas prarastas, `--from-repo <name>` nurodo jį turinčią saugyklą. Kitos parinktys: `--as <name>` suteikia saugyklai pavadinimą, `--datastore <name>` pasirenka duomenų talpyklą, `--up` ją paleidžia, `--bwlimit` ir `--retries` veikia kaip atsisiunčiant, o `--skip-verify` praleidžia sha256 palyginimą.

Įkeltas atvaizdas yra paties kliento grįžtantys duomenys. Jo pirmoji licencija niekada nelaukia dėl įrenginių skaičiaus, net jei saugykla paleidžiama po kelių dienų ar iš kito kompiuterio su ta pačia konfigūracija. Jei paskyra nežino saugyklos, iš kurios nukopijuotas atvaizdas, licencija skaičiuojama kaip naujas darbas, ir `rdc` apie tai praneša prieš perdavimą. Senesnė `rdc` versija, pakeitusi konfigūraciją prieš tą pirmąją licenciją, pameta kilmės įrašą, ir licencija tada skaičiuojama kaip naujas darbas: pirmiausia atnaujinkite `rdc` visur, kur naudojama ši konfigūracija.

## Pasenusios perdavimo momentinės kopijos

Prievarta nutrauktas perdavimas gali palikti savo momentinę kopiją. Ją pašalina `rdc machine prune <machine>` (`--dry-run` pirmiausia parodo sąrašą).

## Susiję puslapiai

- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Kopijos tarp įrenginių](/lt/docs/backup-restore-machine-copy)
- [Išvalymas](/lt/docs/pruning)
