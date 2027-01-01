---
title: "Vpis in sinhronizacija shrambe konfiguracij"
description: "Povežite CLI s shrambo konfiguracij, tudi na strežniku brez brskalnika (s skrivnostjo stroja), berite brez povezave in obnavljajte različice."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: sl
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Vpis in sinhronizacija

`rdc vault enable` aktivno konfiguracijo CLI poveže s šifrirano shrambo. Po povezavi se konfiguracija sinhronizira ob vsakem ukazu, branje deluje brez povezave in stare različice je mogoče obnoviti.

## Povežite CLI

1. Prijavite se z `rdc auth login`.
2. Zaženite `rdc vault enable`. CLI izpiše povezavo in **kodo za seznanitev**, na primer `7KQ2-M9XD-P4RT`.
3. Povezavo odprite v brskalniku, prijavljenem v isti uporabniški račun, in vpišite kodo za seznanitev iz terminala.
4. Odklenite s ključem za odklepanje.
5. CLI shrani ključ svoje naprave v shrambo ključev operacijskega sistema in sporoči, da je uspelo.

Zahteva poteče po 10 minutah, s Ctrl+C pa jo prekličete. CLI in brskalnik se nikoli ne pogovarjata neposredno, zato to deluje na strežniku brez brskalnika, v WSL z brskalnikom v sistemu Windows ali s telefonom. Zamenjana povezava ne prestane primerjave kode za seznanitev in nič se ne izroči.

Če je shramba prazna, jo ukaz napolni iz lokalne konfiguracije in vsebino prenese nazaj, da preveri prenos v obe smeri. Če je kopija na strežniku še prazna, na primer po prvi nastavitvi v portalu, CLI ponudi, da vanjo naloži lokalno konfiguracijo. Če shramba že ima vsebino, ukaz konfiguraciji uskladi in se ob resničnem razhajanju prekine, razen če podate `--force`. `--config-id <id>` se priklopi na obstoječo konfiguracijo.

## Stroji brez zaslona

Strežnik ali izvajalnik CI brez brskalnika se vpiše s skrivnostjo stroja.

1. Ustvarite skrivnost na strani **Skrivnosti strojev**, medtem ko je shramba odklenjena. Skrivnost `RM1-` se prikaže enkrat skupaj s svojim ID-jem in velja za ekipo, izbrano v portalu.
2. Za isto ekipo ustvarite žeton API z obsegom `config:enroll`. Žeton druge ekipe skrivnosti ne more vpisati.
3. Vpišite stroj:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Skrivnost se prebere iz `REDIACC_MACHINE_SECRET`, sicer s standardnega vhoda, sicer iz skritega poziva, in nikoli ni argument ukazne vrstice. Skrivnost stroja deluje v imenu člana, ki jo je ustvaril. Njen preklic ustavi nove vpise in njene žetone.

## Branje in pisanje brez povezave

- **Branje deluje brez povezave** iz šifriranega predpomnilnika, z opozorilom o zastarelosti, ki navede različico in čas v predpomnilniku.
- **Pisanje zahteva strežnik** in se brez njega zavrne. Uspešen ukaz pomeni, da je sprememba na strežniku.
- **Sočasna urejanja** z dveh strojev se združijo s postopkom pull, replay in push, zato se hkratno urejanje drugje ne prepiše.
- **Lokalna konfiguracija** brez bloka `remote` deluje popolnoma brez povezave.

## Zapečaten lokalni predpomnilnik

Konfiguracija z omogočeno oddaljeno shrambo je na disku privzeto zapečatena. Vsaka skrivnost v datoteki predpomnilnika je shranjena kot šifrirano besedilo pod naključnim ključem, ki je v shrambi ključev operacijskega sistema (Secret Service, Keychain, DPAPI ali shramba ključev jedra Linux). Javna polja, kot so imena strojev in repozitorijev, ostanejo berljiva, zato za njihov izpis ključ ni potreben.

- **Zapečatenje se zgodi ob naslednjem zapisu.** Obstoječa oddaljena konfiguracija se zapečati ob naslednjem shranjevanju, vključno z osvežitvijo predpomnilnika, njena kopija `.bak` pa se prepiše z zapečatenimi bajti. Lokalna konfiguracija se tako ne zapečati.
- **Izbirno glavno geslo.** `rdc config master-password set` doda geslo poleg ključa iz shrambe ključev, `change` in `remove` pa ga upravljata. Geslo se prebere iz poziva ali iz `--password-file`, nikoli iz zastavice z vrednostjo.
- **Izklop.** `rdc config seal off` ohrani konfiguracijo nezapečateno, `rdc config seal on` jo znova zapečati, `rdc config seal status` pa pokaže stanje.
- **Če se ključ iz shrambe ključev izgubi**, na primer po ponovnem zagonu, ki izprazni shrambo ključev jedra Linux, CLI znova prevzame konfiguracijo iz shrambe konfiguracij, jo zapečati z novim ključem in izpiše eno obvestilo. Brez povezave izpis še vedno deluje, branje skrivnosti pa zahteva `rdc vault refresh`. Shranjenega žetona API po izgubi ključa ni mogoče prebrati, zato zaženite `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` onemogoči zapečatenje.** Ključ bi bil shranjen nešifriran poleg konfiguracije, zato se zapisi z obvestilom nadaljujejo brez zapečatenja, `rdc config seal on` pa ne uspe.
- **Onemogočanje shrambe** z `rdc vault disable` ali `--local` konfiguracijo odpečati in odstrani vnos iz shrambe ključev.

## Kaj se sinhronizira

Sinhronizira se vse v konfiguraciji, razen teh polj, vezanih na napravo: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` in `account.e2ePublicKey`.

## Različice in obnovitev

Strežnik hrani zadnjih 50 različic vsake konfiguracije.

```bash
rdc vault versions
rdc vault restore <version>
```

Obnovitev objavi staro vsebino kot novo različico po trenutni, vsaka naprava pa jo prejme ob naslednji sinhronizaciji. `rdc vault status` pokaže povezavo, `rdc vault disable` pa jo prekine.

## Povezane strani

- [Shramba konfiguracij](/sl/docs/config-storage)
- [Ključi in obnovitev](/sl/docs/config-storage-keys)
- [Zgradba konfiguracije](/sl/docs/architecture-config)
