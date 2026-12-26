---
title: "Drošības modelis: apstiprinājumi, atslēgas maiņa un atkopšana"
description: "Piekļuves atslēgu lomas, bīstamu komandu apstiprināšana, kas notiek, mainoties organizācijas atslēgai, un ko iespējams atkopt."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: lv
sourceHash: "96b3df9a9269fc57"
---

# Drošības modelis: apstiprinājumi, atslēgas maiņa un atkopšana

Šajā lapā aprakstītas piekļuves atslēgas, kas atbloķē un apstiprina, bīstamu komandu apstiprināšanas režīmi, atslēgas maiņa un atkopšana. Kopējais modelis aprakstīts lapā [Drošības modelis](/lv/docs/security-model).

## Piekļuves atslēgu lomas

| Loma | Piekļuves atslēga | Uzdevums |
|---|---|---|
| Atbloķēšanas atslēga | Piekļuves atslēga ar PRF: drošības atslēga, tālrunis, iCloud Keychain, Google Password Manager, 1Password | Atver konfigurāciju |
| Apstiprināšanas atslēga | Jebkura piekļuves atslēga, arī Bitwarden | Paraksta apstiprinājumus; nekad neatver konfigurāciju |

Pēc noklusējuma viena piekļuves atslēga veic abus uzdevumus, ja tā spēj atbloķēt. Dalībnieks vai organizācija var prasīt atsevišķu apstiprināšanas atslēgu. Katrs dalībnieks patur atkopšanas kodu un otru atbloķēšanas atslēgu.

## Apstiprinājumi

- **Drošais režīms (noklusējums).** Viens pieskāriens katrai bīstamai komandai. Katrs apstiprinājums paraksta tieši šo komandu un der vienu reizi.
- **Atļaut ar risku.** To atļauj organizācija (pēc noklusējuma izslēgts). Dalībnieks to ieslēdz uz laiku no 15 minūtēm līdz 8 stundām. Kamēr režīms ir ieslēgts, redzama josla; tas beidzas, kad konfigurācija bloķējas.
- **Neattiecas.** Pamatrepozitoriji un visa repozitorija dzēšana prasa apstiprinājumu arī tad, kad ir ieslēgts režīms „Atļaut ar risku”, un šis režīms neattiecas uz komandām, ko piedāvā MI. Pirms dažiem soļiem MI jautā dalībniekam, bet citi soļi var notikt bez jautājuma.
- **Plānotās rutīnas.** Drošības pārbaudes, rezerves kopijas un darbspējas pārbaudes veic tikai tos labojumu veidus, ko administrators iepriekš apstiprinājis, apstiprinātajās ierīcēs un repozitorijos. Viss pārējais gaida cilvēka lēmumu.

## Atslēgas maiņa

Organizācijas atslēgas maiņai ir četras sekas:

1. Katrs pašreizējais dalībnieks, kura kodu administrators ir salīdzinājis, saņem jauno atslēgu.
2. Katrai konfigurācijai un tās vēsturei nomaina atslēgu.
3. Servera paša noslēpumu nomaina.
4. Noņemtie dalībnieki nesaņem neko.

Divus kodus salīdzina pa tālruni vai klātienē: administrators ieraksta katra dalībnieka kodu, un katrs dalībnieks ieraksta seifa kodu, pirms jaunā atslēga tiek izmantota. Serveris nerāda nevienu no šiem kodiem. Organizācija tā vietā pēc atslēgas maiņas var uzaicināt visus dalībniekus no jauna.

## Ko iespējams atkopt

![Atbloķēšanas un atkopšanas ceļi](/img/security-unlock-recovery.svg)

| Situācija | Atkopšana |
|---|---|
| Pazaudēta ierīce | Atbloķējiet ar otru atbloķēšanas atslēgu un pēc tam pievienojiet aizstājēju |
| Pazaudētas atbloķēšanas atslēgas | Atbloķējiet ar atkopšanas komplektu un pēc tam reģistrējiet jaunu atbloķēšanas atslēgu |
| Pazaudēts komplekts | Izveidojiet to no jauna ar derīgu atbloķēšanas atslēgu; vecā izdruka vairs nedarbojas |
| Pazaudēts viss | Īpašnieks vai administrators pievieno dalībnieku no jauna |
| Pēdējais atslēgas turētājs pazaudē visu | Atkopt nevar, tāpēc tiek prasīta otra atbloķēšanas atslēga un otrs atslēgas turētājs |
| Dalībnieks noņemts | Viņa atslēgas un pilnvaras tiek dzēstas uzreiz |

Serveris atsaka atbloķēšanas atslēgas dzēšanu, dalībnieka noņemšanu vai dalībnieka aiziešanu, pēc kuras paliktu mazāk par diviem atslēgas turētājiem un nebūtu atkopšanas koda.

## Saistītās lapas

- [Drošības modelis](/lv/docs/security-model)
- [Drošības paziņojumi](/lv/docs/security-advisories#approvals)
- [MI aģentu drošība](/lv/docs/ai-agents-safety)
