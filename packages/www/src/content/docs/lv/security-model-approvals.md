---
title: "Drošības modelis: apstiprinājumi, atslēgas maiņa un atkopšana"
description: "Kāpēc dažas komandas prasa pieskārienu piekļuves atslēgai, kā tās atļaut līdz 8 stundām, ko dara atslēgas maiņa un ko iespējams atkopt."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: lv
sourceHash: "5d78d032166fbd28"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Drošības modelis: apstiprinājumi, atslēgas maiņa un atkopšana

Šajā lapā aprakstītas piekļuves atslēgas, kas atbloķē un apstiprina, bīstamu komandu apstiprināšanas režīmi, atslēgas maiņa un atkopšana. Kopējais modelis aprakstīts lapā [Drošības modelis](/lv/docs/security-model).

## Piekļuves atslēgu lomas

| Loma | Piekļuves atslēga | Uzdevums |
|---|---|---|
| Atbloķēšanas atslēga | Piekļuves atslēga ar PRF: drošības atslēga, tālrunis, iCloud Keychain, Google Password Manager, 1Password | Atver konfigurāciju |
| Apstiprināšanas atslēga | Jebkura piekļuves atslēga, arī Bitwarden | Paraksta apstiprinājumus; nekad neatver konfigurāciju |

Pēc noklusējuma viena piekļuves atslēga veic abus uzdevumus, ja tā spēj atbloķēt. Dalībnieks vai organizācija var prasīt atsevišķu apstiprināšanas atslēgu. Katrs dalībnieks patur atkopšanas kodu. Ieteicama atsevišķa apstiprināšanas atslēga citā ierīcē.

## Apstiprinājumi

- **Drošais režīms (noklusējums).** Viens pieskāriens katrai bīstamai komandai. Katrs apstiprinājums paraksta tieši šo komandu un der vienu reizi.
- **Atļaut ar risku.** To atļauj organizācija (pēc noklusējuma izslēgts). Dalībnieks to ieslēdz uz laiku no 15 minūtēm līdz 8 stundām. Šajā laikā bīstamas komandas izpildās bez pieskāriena, izņemot tālāk minētos izņēmumus. Kamēr režīms ir ieslēgts, redzama josla; tas beidzas, kad konfigurācija bloķējas.
- **Neattiecas.** Pamatrepozitoriji un visa repozitorija dzēšana prasa apstiprinājumu arī tad, kad ir ieslēgts režīms „Atļaut ar risku”, un šis režīms neattiecas uz komandām, ko piedāvā MI. Pirms dažiem soļiem MI jautā dalībniekam, bet citi soļi var notikt bez jautājuma.
- **Plānotās rutīnas.** Drošības pārbaudes, rezerves kopijas un darbspējas pārbaudes veic tikai tos labojumu veidus, ko administrators iepriekš apstiprinājis, apstiprinātajās ierīcēs un repozitorijos. Viss pārējais gaida cilvēka lēmumu.

## Kuras komandas prasa piekļuves atslēgu

Tīmekļa konsolē šīs komandas prasa piekļuves atslēgu. Visas pārējās komandas darbojas bez tās. Priekšskatījums (`--dry-run` vai komanda, kas tikai parāda priekšskatījumu, līdz tiek norādīts `--apply`) neko nemaina, un piekļuves atslēga tam nav vajadzīga.

| Joma | Komandas |
|---|---|
| Repozitoriji | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Rezerves kopijas | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Ierīces | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Klasteri un datu krātuves | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfigurācija un seifs | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Citi | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Dažas komandas to prasa tikai noteiktos gadījumos:

- **Sākotnējā repozitorijā, nevis kopijā:** `repo merge` un `repo pull`.
- **Ar opciju, kas nopērk ierīci:** `repo push --provision` un `repo migrate --provision`.
- **Ar opciju, kas izmet datus:** `ops up --discard-snapshots` un `ops up --discard-disks`.
- **Ar opciju, kas ļauj ierīces komandai izdarīt vairāk:** `machine repair --with-backup`, `machine repair --window-override` un `machine restart-services --include-docker`.
- **Ar paroli pirmajai pierakstīšanās reizei ierīcē:** `machine add --password`.

Saraksts norāda, kā komandu apstiprina, nevis to, ka katru komandu var izpildīt tīmekļa konsolē.

### rdc terminālī

Organizācija var noteikt, ka `rdc` prasa piekļuves atslēgu arī terminālī. Slēdzis ir **Prasīt piekļuves atslēgu terminālī** lapā „Organizācijas drošība”. Organizācijām, kas izveidotas, sākot ar versiju 5.0.0, tas sākumā ir ieslēgts, bet vecākām sākumā ir izslēgts. Īpašnieks vai administrators to ieslēdz pēc savas identitātes apstiprināšanas, bet izslēdz ar piekļuves atslēgu.

Kamēr slēdzis ir ieslēgts:

- `rdc` prasa piekļuves atslēgu tām pašām komandām kā tīmekļa konsole, kā arī tad, kad komanda parāda noslēpumu (`--reveal`) vai sasaista konfigurāciju ar ierīces noslēpumu (`vault enable --machine-secret`).
- `rdc` parāda saiti un salīdzināšanas kodu. Atveriet saiti pārlūkā vai tālrunī, salīdziniet kodu un apstipriniet ar piekļuves atslēgu. Pēc tam komanda turpinās.
- Piekļuves atslēgu prasa tikai konfigurācija no seifa. Konfigurācija, kas ir tikai fails datorā, to neprasa nekad.
- Skripts, ieplānots uzdevums un dators, kas sasaistīts ar ierīces noslēpumu, šīs komandas nevar izpildīt, jo nav neviena, kas atbildētu. `rdc` uzreiz apstājas ar kļūdu. Vienīgais veids tiem ir izslēgt slēdzi visai organizācijai.
- Cilvēks bez piekļuves atslēgas uzreiz saņem kļūdu. Viņš pievieno piekļuves atslēgu lapā Seifs un izpilda komandu vēlreiz. Kas ir vienīgais organizācijas īpašnieks un kam nav piekļuves atslēgas, vispirms dara to pašu, arī lai izslēgtu slēdzi.

Slēdzis pasargā no kļūdām. Tas neaptur cilvēku, kura rokās ir zagta ierīce: `rdc` versijas pirms 5.0.0 nejautā, bet pārveidota versija var jautājumu izlaist. Aizsargājiet ierīces ar diska šifrēšanu un ekrāna bloķēšanu, un pazaudētu ierīci noņemiet uzreiz.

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
| Pazaudēta atbloķēšanas atslēga, atsevišķā apstiprināšanas atslēga ir pie rokas | Atbloķējiet ar atkopšanas komplektu, noņemiet pazaudēto atslēgu ar apstiprināšanas atslēgu un pēc tam pievienojiet jaunu atbloķēšanas atslēgu |
| Pazaudēta atbloķēšanas atslēga, apstiprināšanas atslēgas nav | Atbloķējiet ar atkopšanas komplektu un lapā **Atslēgu sloti** ziņojiet, ka atslēga ir pazaudēta. To var noņemt pēc 3 līdz 7 dienām, pēc tam pievienojiet jaunu atbloķēšanas atslēgu |
| Pazaudēts komplekts | Izveidojiet to no jauna ar derīgu atbloķēšanas atslēgu; vecā izdruka vairs nedarbojas |
| Pazaudēts viss | Īpašnieks vai administrators pievieno dalībnieku no jauna |
| Pēdējais atslēgas turētājs pazaudē visu | Atkopt nevar, tāpēc tiek prasīts atkopšanas komplekts un otrs atslēgas turētājs |
| Dalībnieks noņemts | Viņa atslēgas un pilnvaras tiek dzēstas uzreiz |

Serveris atsaka atbloķēšanas atslēgas dzēšanu, dalībnieka noņemšanu vai dalībnieka aiziešanu, pēc kuras paliktu mazāk par diviem atslēgas turētājiem un nebūtu atkopšanas koda.

## Saistītās lapas

- [Drošības modelis](/lv/docs/security-model)
- [Drošības paziņojumi](/lv/docs/security-advisories#approvals)
- [MI aģentu drošība](/lv/docs/ai-agents-safety)
