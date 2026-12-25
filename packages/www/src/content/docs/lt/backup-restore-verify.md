---
title: "Atsarginių kopijų patikra ir taisymas"
description: "Patikrinkite, ar momentinės kopijos atkuriamos, patvirtinkite disko raktą, pataisykite sugadintus fragmentus, išgelbėkite, kas liko, ir skaitykite įspėjimus apie nesėkmes."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: lt
sourceHash: "c85e91efbd4a61a6"
---

# Atsarginių kopijų patikra ir taisymas

Tai, kad momentinė kopija įkelta, dar nereiškia, kad ją pavyks atkurti. Kiekviena momentinė kopija turi patikros būseną, kurią keičia toliau aprašytos patikros.

| Būsena | Kas ją nustato | Ką įrodo |
|-------|--------|--------|
| `unverified` | Kiekviena nauja momentinė kopija | Kol kas nieko |
| `verified` | Atrankinė patikra po vykdymo, `--deep` arba sėkminga `--store` patikra | Inkaras (anchor) arba saugomi fragmentai atitinka savo maišas |
| `proven` | `rdc backup check` arba `--restore-test` | Disko raktas atveria tikrą turinį |
| `failed` | Bet kuri patikra, radusi problemą | Pasikliauti negalima |

Momentinės kopijos būsena `failed` nesikeičia, kol sėkmingai nepasibaigia patikra, perskaitanti tuos pačius duomenis. Saugojimo politika taip pat palieka naujausią `verified` ir naujausią `proven` kiekvieno srauto momentinę kopiją, o jas ištrinti neleidžiama.

## Patikros vykdymas

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` įrenginyje iš naujo apskaičiuoja kiekvieno langelio maišą.
- `--store` liepia serveriui iš naujo apskaičiuoti kiekvieno saugomo fragmento maišą ir nurodyti trūkstamus ar sugadintus. Patikra apima saugyklą kartu su jos atšakomis ir kopijomis kituose įrenginiuose, nes jos turi bendrų fragmentų.
- `--restore-test` atkuria inkaro (anchor) momentinę kopiją iš duomenų saugyklos laikinu pavadinimu, ją palygina ir ištrina. `--restore-to <machine>` atlieka tai kitame įrenginyje, kai šaltinyje trūksta laisvos vietos.
- `rdc backup check` paima naujausią šios saugyklos momentinę kopiją iš jos įrenginio, disko raktu atveria jos failų sąrašą ir atkuria vieną failą į laikiną katalogą. Atšaką tikrinkite kaip `name:tag`. `--path <file>` parenka failą. Momentinė kopija be išsaugoto sąrašo netampa `proven`.

Pirmųjų trijų derinti negalima. Suplanuotos užduotys disko rakto neturi, todėl `check` ir `--restore-test` paleidžiami iš CLI. Tinkamas dažnis: `check` kas mėnesį, o `--restore-test` kas ketvirtį.

## Suplanuota patikra

`rdc backup schedule` prideda atsitiktinių langelių atrankinę patikrą po kiekvieno vykdymo ir kasdienį laikmatį, kuris per vieną vykdymą visiškai patikrina vieną saugyklą ir paeiliui pereina visas. Tai derinama strategijos bloke `verify`.

## Įrodykite atkūrimą kiekviename įrenginyje

Kol įrenginio duomenys nė karto nebuvo ir įkelti, ir atkurti, laikykite, kad atsarginės kopijos nėra.

1. Įvykdykite `rdc backup snapshot my-app`.
2. Patvirtinkite komanda `rdc backup manifests my-app -o json`.
3. Įvykdykite `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Palyginkite kopiją, tada įvykdykite `rdc repo delete my-app-drill --yes`.

Veikianti saugykla neliečiama. Senesnę atsarginio kopijavimo tvarką palikite, kol ši patikra bus sėkmingai baigta.

## Taisymas ir gelbėjimas

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` liepia serveriui iš naujo perskaityti kiekvieną sugadintą objektą, ištrinti jį, tik jei jis vis dar neteisingas, ir iš naujo įkelti langelį iš įrenginio inkaro (anchor). Komanda atsisako veikti, kol daroma tos pačios saugyklos linijos atsarginė kopija, pažymi paveiktas momentines kopijas `failed` ir baigiasi nenuliniu kodu, kai inkare trūksta fragmento. `--dry-run` nieko nekeičia.

`--salvage` skirta momentinėms kopijoms, kurių pataisyti negalima. Ji atkuria tik nauju pavadinimu, sugadintus langelius įrašo kaip tuščias vietas, išvardija jas pagal baitų intervalus ir baigiasi nenuliniu kodu su `restored-damaged`. Tuščia vieta saugyklos šifravimo antraštėje reiškia, kad atvaizdo atverti nepavyks, tačiau atskirą failą, esantį toliau nuo sugadinto langelio, vis tiek galima atkurti su `--path`.

## Sąrašų raktai

Momentinių kopijų sąrašai užšifruojami viešuoju raktu, kurį CLI įdiegia diegiant tvarkaraštį. `rdc backup toc-key sync my-app --dry-run` jį patikrina, o `--replace` pakeičia kitu. Momentinė kopija be sąrašo vis tiek atkuriama visa.

## Įspėjimai apie nesėkmes

Nepavykusi momentinė kopija ar patikra arba nustojęs pranešinėti srautas paskyrą pasiekia vienu kasdieniu santraukos laišku kiekvienai prenumeratai. Tai valdoma atsarginių kopijų būklės nuostata portalo puslapyje „Pranešimų nustatymai“. `rdc machine health` parodo nepavykusią patikrą ir baigiasi nenuliniu kodu. Tikslai prideda savo įspėjimus, žr. [Kritinio lygio atsarginės kopijos](/lt/docs/backup-restore-critical).

## Susiję puslapiai

- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Momentinės kopijos](/lt/docs/backup-restore-snapshots)
