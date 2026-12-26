---
title: "Varnostni model: odobritve, menjava ključa in obnovitev"
description: "Vloge ključev za dostop, kako se odobrijo nevarni ukazi, kaj se zgodi, ko se zamenja ključ organizacije, in kaj je mogoče obnoviti."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: sl
sourceHash: "ed66a23f2d519ccb"
---

# Varnostni model: odobritve, menjava ključa in obnovitev

Ta stran pokriva ključe za dostop, ki odklepajo in odobravajo, načine odobritve nevarnih ukazov, menjavo ključa in obnovitev. Širši model je na strani [Varnostni model](/sl/docs/security-model).

## Vloge ključev za dostop

| Vloga | Ključ za dostop | Namen |
|---|---|---|
| Ključ za odklepanje | Ključ za dostop s PRF: varnostni ključ, telefon, iCloud Keychain, Google Password Manager, 1Password | Odpre konfiguracijo |
| Ključ za odobritve | Kateri koli ključ za dostop, tudi Bitwarden | Podpisuje odobritve; konfiguracije nikoli ne odpre |

Privzeto en ključ za dostop opravlja obe vlogi, kadar zna odklepati. Član ali organizacija lahko zahteva ločen ključ za odobritve. Vsak član hrani obnovitveno kodo in drugi ključ za odklepanje.

## Odobritve

- **Varni način (privzeto).** En dotik za vsak nevaren ukaz. Vsaka odobritev podpiše natanko ta ukaz in velja enkrat.
- **Nevarno dovoli.** Omogoči ga organizacija (privzeto izklopljeno). Član ga vklopi za čas od 15 minut do 8 ur. Dokler je vklopljen, je prikazana pasica, konča pa se, ko se konfiguracija zaklene.
- **Ni zajeto.** Glavni repozitoriji in brisanja celotnih repozitorijev zahtevajo odobritev tudi takrat, ko je vklopljen način Nevarno dovoli, ta način pa ne zajema ukazov, ki jih predlaga UI. UI pred nekaterimi koraki vpraša člana, drugi koraki pa se lahko izvedejo brez vprašanja.
- **Načrtovane rutine.** Varnostni pregledi, varnostne kopije in preverjanja stanja izvedejo samo vrste popravkov, ki jih je skrbnik vnaprej odobril, na odobrenih strojih in repozitorijih. Vse drugo počaka na človeka.

## Kateri ukazi zahtevajo ključ za dostop

V spletni konzoli ti ukazi zahtevajo ključ za dostop. Vsak drug ukaz se izvede brez njega. Predogled (`--dry-run` ali ukaz, ki samo prikazuje predogled, dokler ni podan `--apply`) ničesar ne spremeni in ne potrebuje ključa za dostop.

| Področje | Ukazi |
|---|---|
| Repozitoriji | `repo delete`, `repo down`, `repo gc`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete` |
| Varnostne kopije | `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup strategy remove`, `backup toc-key sync` |
| Stroji | `machine access push`, `machine access remove`, `machine deprovision`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `plan machines remove`, `plan retire` |
| Gruče in shrambe podatkov | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfiguracija in trezor | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Drugo | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Nekateri ukazi ga zahtevajo samo v določenih primerih:

- **Na izvirnem repozitoriju, ne na kopiji:** `repo merge` in `repo pull`.
- **Z možnostjo, ki kupi stroj:** `repo push --provision` in `repo migrate --provision`.
- **Z možnostjo, ki zavrže podatke:** `ops up --discard-snapshots` in `ops up --discard-disks`.
- **Z geslom za prvo prijavo v stroj:** `machine add --password`.

Seznam pove, kako se ukaz potrdi, in ne, da je mogoče vsak ukaz izvesti v spletni konzoli.

## Menjava ključa

Menjava ključa organizacije ima štiri učinke:

1. Vsak trenutni član, čigar kodo je skrbnik primerjal, prejme novi ključ.
2. Vsaka konfiguracija in njena zgodovina se šifrirata z novim ključem.
3. Lastna skrivnost strežnika se zamenja.
4. Odstranjeni člani ne prejmejo ničesar.

Dve kodi se primerjata po telefonu ali osebno: skrbnik vnese kodo vsakega člana, vsak član pa vnese kodo trezorja, preden se novi ključ uporabi. Strežnik ne prikaže nobene od teh kod. Organizacija lahko namesto tega po menjavi ključa vsakega člana znova povabi.

## Kaj je mogoče obnoviti

![Poti odklepanja in obnovitve](/img/security-unlock-recovery.svg)

| Položaj | Obnovitev |
|---|---|
| Izgubljena naprava | Odklenite z drugim ključem za odklepanje in nato dodajte nadomestnega |
| Izgubljeni ključi za odklepanje | Odklenite s kompletom za obnovitev in nato registrirajte nov ključ za odklepanje |
| Izgubljen komplet | Ustvarite ga znova z delujočim ključem za odklepanje; stari izpis neha delovati |
| Izgubljeno vse | Lastnik ali skrbnik znova doda člana |
| Zadnji imetnik ključa izgubi vse | Ni mogoče obnoviti, zato se zahtevata drugi ključ za odklepanje in drugi imetnik ključa |
| Član odstranjen | Njegovi ključi in žetoni takoj prenehajo veljati |

Strežnik zavrne brisanje ključa za odklepanje, odstranitev člana ali izstop člana, po katerem bi ostala manj kot dva imetnika ključa in nobene obnovitvene kode.

## Povezane strani

- [Varnostni model](/sl/docs/security-model)
- [Varnostna obvestila](/sl/docs/security-advisories#approvals)
- [Varnost agentov UI](/sl/docs/ai-agents-safety)
