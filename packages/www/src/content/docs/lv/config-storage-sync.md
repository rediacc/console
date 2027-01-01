---
title: Konfigurāciju krātuves reģistrēšana un sinhronizēšana
description: "Savienojiet CLI ar konfigurāciju krātuvi, arī serverī bez pārlūka (ar ierīces noslēpumu), lasiet bezsaistē un atjaunojiet versijas."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: lv
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Reģistrēšana un sinhronizēšana

`rdc vault enable` savieno aktīvo CLI konfigurāciju ar šifrēto krātuvi. Pēc savienošanas konfigurācija sinhronizējas ar katru komandu, lasīšana darbojas bezsaistē un vecas versijas var atjaunot.

## CLI savienošana

1. Pierakstieties ar `rdc auth login`.
2. Izpildiet `rdc vault enable`. CLI izdrukā saiti un **savienošanas pārī kodu**, piemēram, `7KQ2-M9XD-P4RT`.
3. Atveriet saiti pārlūkā, kurā ir pierakstīts tas pats konts, un ievadiet termināļa parādīto savienošanas pārī kodu.
4. Atbloķējiet ar atbloķēšanas atslēgu.
5. CLI saglabā savu ierīces atslēgu operētājsistēmas atslēgu krātuvē un paziņo, ka viss izdevās.

Pieprasījuma derīgums beidzas pēc 10 minūtēm, un Ctrl+C to atceļ. CLI un pārlūks nekad nesazinās tieši, tāpēc tas darbojas serverī bez pārlūka, WSL vidē ar pārlūku sistēmā Windows vai ar tālruni. Ja saite ir viltota, savienošanas pārī kodi nesakrīt un nekas netiek izsniegts.

Ja krātuve ir tukša, ieslēgšana to aizpilda no lokālās konfigurācijas un nolasa atpakaļ, lai pārbaudītu pilno ciklu. Ja serverī esošā kopija vēl ir tukša, piemēram, pēc pirmās iestatīšanas portālā, CLI piedāvā tajā augšupielādēt lokālo konfigurāciju. Ja krātuvē jau ir saturs, ieslēgšana salīdzina abus un, ja tie patiešām atšķiras, pārtrauc darbu, ja vien nav norādīts `--force`. `--config-id <id>` pievienojas esošai konfigurācijai.

## Ierīces bez pārlūka

Serveris vai CI izpildītājs bez pārlūka reģistrējas ar ierīces noslēpumu.

1. Izveidojiet noslēpumu lapā **Ierīču noslēpumi**, kamēr krātuve ir atbloķēta. `RM1-` noslēpums kopā ar tā ID tiek parādīts vienreiz, un tas der portālā izvēlētajai komandai.
2. Izveidojiet tai pašai komandai API pilnvaru ar tvērumu `config:enroll`. Ar citas komandas pilnvaru nevar reģistrēt šo noslēpumu.
3. Reģistrējiet:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Noslēpumu ņem no `REDIACC_MACHINE_SECRET`. Ja tas nav iestatīts, to nolasa no standarta ievades vai prasa slēptā uzvednē. Tas nekad nav komandrindas arguments. Ierīces noslēpums darbojas tā dalībnieka vārdā, kurš to izveidoja. Ja to atsauc, jaunas reģistrācijas vairs nav iespējamas un tā pilnvaras zaudē spēku.

## Lasīšana un rakstīšana bezsaistē

- **Lasīšana darbojas bezsaistē** no šifrētas kešatmiņas, ar brīdinājumu par novecojušiem datiem, kurā norādīta kešotā versija un laiks.
- **Rakstīšanai vajadzīgs serveris.** Ja tas nav sasniedzams, komanda neizdodas. Ja komanda izdevās, izmaiņa ir serverī.
- **Vienlaicīgus labojumus** no divām ierīcēm apvieno, nolasot (pull), atkārtoti piemērojot un nosūtot (push), tāpēc vienlaikus citur veikts labojums netiek pārrakstīts.
- **Lokāla konfigurācija** bez `remote` bloka pilnībā darbojas bezsaistē.

## Aizzīmogota lokālā kešatmiņa
Konfigurācija ar ieslēgtu attālo krātuvi pēc noklusējuma diskā ir aizzīmogota. Katrs noslēpums kešatmiņas failā tiek glabāts šifrēts ar nejaušu atslēgu, kas atrodas operētājsistēmas atslēgu krātuvē (Secret Service, Keychain, DPAPI vai Linux kodola atslēgu krātuve). Publiskie lauki, piemēram, ierīču un repozitoriju nosaukumi, paliek nolasāmi, tāpēc to uzskaitīšanai atslēga nav vajadzīga.

- **Aizzīmogošana notiek nākamajā rakstīšanas reizē.** Esoša attālā konfigurācija tiek aizzīmogota, kad to nākamreiz saglabā, arī atsvaidzinot kešatmiņu, un tās `.bak` kopija tiek pārrakstīta ar aizzīmogotajiem baitiem. Lokāla konfigurācija šādi netiek aizzīmogota.
- **Neobligāta galvenā parole.** `rdc config master-password set` pievieno paroli papildus atslēgu krātuves atslēgai, un `change` un `remove` to pārvalda. Paroli nolasa no uzvednes vai no `--password-file`, nekad no karodziņa ar vērtību.
- **Atteikšanās.** `rdc config seal off` atstāj konfigurāciju neaizzīmogotu, `rdc config seal on` to atkal aizzīmogo, un `rdc config seal status` rāda stāvokli.
- **Ja atslēgu krātuves atslēga ir zudusi**, piemēram, pēc pārstartēšanas, kas iztukšo Linux kodola atslēgu krātuvi, CLI vēlreiz ielādē konfigurāciju no krātuves, aizzīmogo to ar jaunu atslēgu un izdrukā vienu paziņojumu. Bezsaistē uzskaitīšana joprojām darbojas, bet noslēpuma nolasīšanai vajag `rdc vault refresh`. Pēc atslēgas zuduma saglabāto API pilnvaru nevar nolasīt, tāpēc izpildiet `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` izslēdz aizzīmogošanu.** Atslēga atrastos atklātā tekstā blakus konfigurācijai, tāpēc rakstīšana turpinās bez aizzīmogošanas, parādot paziņojumu, un `rdc config seal on` neizdodas.
- **Krātuves izslēgšana** ar `rdc vault disable` vai `--local` atceļ konfigurācijas aizzīmogošanu un izdzēš ierakstu atslēgu krātuvē.

## Kas tiek sinhronizēts

Tiek sinhronizēts viss konfigurācijas saturs, izņemot šos ierīcei piesaistītos laukus: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` un `account.e2ePublicKey`.

## Versijas un atjaunošana

Serveris glabā pēdējās 50 katras konfigurācijas versijas.

```bash
rdc vault versions
rdc vault restore <version>
```

Atjaunošana publicē veco saturu kā jaunu versiju pēc pašreizējās, un katra ierīce to saņem nākamajā ielādē. `rdc vault status` rāda savienojumu, un `rdc vault disable` atvieno.

## Saistītās lapas

- [Konfigurāciju krātuve](/lv/docs/config-storage)
- [Konfigurāciju krātuves atslēgas un atkopšana](/lv/docs/config-storage-keys)
- [Konfigurācijas struktūra](/lv/docs/architecture-config)
