---
title: "Varnostni model: odobritve, menjava ključa in obnovitev"
description: "Zakaj nekateri ukazi zahtevajo dotik ključa za dostop, kako jih dovoliti do 8 ur, kaj naredi menjava ključa in kaj je mogoče obnoviti."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: sl
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Varnostni model: odobritve, menjava ključa in obnovitev

Ta stran pokriva ključe za dostop, ki odklepajo in odobravajo, načine odobritve nevarnih ukazov, menjavo ključa in obnovitev. Širši model je na strani [Varnostni model](/sl/docs/security-model).

## Vloge ključev za dostop

| Vloga | Ključ za dostop | Namen |
|---|---|---|
| Ključ za odklepanje | Ključ za dostop s PRF: varnostni ključ, telefon, iCloud Keychain, Google Password Manager, 1Password | Odpre konfiguracijo |
| Ključ za odobritve | Kateri koli ključ za dostop, tudi Bitwarden | Podpisuje odobritve; konfiguracije nikoli ne odpre |

Privzeto en ključ za dostop opravlja obe vlogi, kadar zna odklepati. Član ali organizacija lahko zahteva ločen ključ za odobritve. Vsak član hrani obnovitveno kodo. Priporočljiv je ločen ključ za odobritve na drugi napravi.

## Odobritve

- **Varni način (privzeto).** En dotik za vsak nevaren ukaz. Vsaka odobritev podpiše natanko ta ukaz in velja enkrat.
- **Nevarno dovoli.** Omogoči ga organizacija (privzeto izklopljeno). Član ga vklopi za čas od 15 minut do 8 ur. V tem času se nevarni ukazi izvajajo brez dotika, razen pri spodnjih izjemah. Dokler je vklopljen, je prikazana pasica, konča pa se, ko se konfiguracija zaklene.
- **Ni zajeto.** Glavni repozitoriji in brisanja celotnih repozitorijev zahtevajo odobritev tudi takrat, ko je vklopljen način Nevarno dovoli, ta način pa ne zajema ukazov, ki jih predlaga UI. UI pred nekaterimi koraki vpraša člana, drugi koraki pa se lahko izvedejo brez vprašanja.
- **Načrtovane rutine.** Varnostni pregledi, varnostne kopije in preverjanja stanja izvedejo samo vrste popravkov, ki jih je skrbnik vnaprej odobril, na odobrenih strojih in repozitorijih. Vse drugo počaka na človeka.

## Kateri ukazi zahtevajo ključ za dostop

V spletni konzoli ti ukazi zahtevajo ključ za dostop. Vsak drug ukaz se izvede brez njega. Predogled (`--dry-run` ali ukaz, ki samo prikazuje predogled, dokler ni podan `--apply`) ničesar ne spremeni in ne potrebuje ključa za dostop.

| Področje | Ukazi |
|---|---|
| Repozitoriji | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Varnostne kopije | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Stroji | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Gruče in shrambe podatkov | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfiguracija in trezor | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Drugo | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Nekateri ukazi ga zahtevajo samo v določenih primerih:

- **Na izvirnem repozitoriju, ne na kopiji:** `repo merge` in `repo pull`.
- **Z možnostjo, ki kupi stroj:** `repo push --provision` in `repo migrate --provision`.
- **Z možnostjo, ki zavrže podatke:** `ops up --discard-snapshots` in `ops up --discard-disks`.
- **Z možnostjo, ki ukazu za stroj dovoli narediti več:** `machine repair --with-backup`, `machine repair --window-override` in `machine restart-services --include-docker`.
- **Z geslom za prvo prijavo v stroj:** `machine add --password`.

Seznam pove, kako se ukaz potrdi, in ne, da je mogoče vsak ukaz izvesti v spletni konzoli.

### rdc v terminalu

Organizacija lahko določi, da `rdc` tudi v terminalu zahteva ključ za dostop. Stikalo je **Zahtevaj ključ za dostop v terminalu** na strani Varnost organizacije. Pri organizacijah, ustvarjenih od različice 5.0.0 naprej, je na začetku vklopljeno, pri starejših pa izklopljeno. Lastnik ali skrbnik ga vklopi, potem ko potrdi svojo identiteto, izklopi pa ga s ključem za dostop.

Dokler je stikalo vklopljeno:

- `rdc` zahteva ključ za dostop pri istih ukazih kot spletna konzola in tudi takrat, ko ukaz prikaže skrivnost (`--reveal`) ali poveže konfiguracijo s skrivnostjo stroja (`vault enable --machine-secret`).
- `rdc` izpiše povezavo in kodo za ujemanje. Povezavo odprite v brskalniku ali na telefonu, primerjajte kodo in potrdite s ključem za dostop. Nato se ukaz nadaljuje.
- Ključ za dostop zahteva samo konfiguracija iz trezorja. Konfiguracija, ki je le datoteka v računalniku, ga nikoli ne zahteva.
- Skript, načrtovano opravilo in računalnik, povezan s skrivnostjo stroja, teh ukazov ne morejo zagnati, ker ni nikogar, ki bi odgovoril. `rdc` se takoj ustavi z napako. Edina pot zanje je, da se stikalo izklopi za celotno organizacijo.
- Oseba brez ključa za dostop takoj dobi napako. Ključ za dostop doda na strani Trezor in znova zažene ukaz. Kdor je edini lastnik organizacije in nima ključa za dostop, najprej stori enako, tudi za izklop stikala.

Stikalo varuje pred napakami. Ne ustavi nekoga, ki ima ukradeno napravo: `rdc` pred različico 5.0.0 ne vpraša, predelana različica pa lahko vprašanje izpusti. Naprave zaščitite s šifriranjem diska in zaklepanjem zaslona, izgubljeno napravo pa takoj odstranite.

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
| Izgubljen ključ za odklepanje, ločen ključ za odobritve pri roki | Odklenite s kompletom za obnovitev, izgubljeni ključ odstranite s ključem za odobritve in nato dodajte nov ključ za odklepanje |
| Izgubljen ključ za odklepanje, brez ključa za odobritve | Odklenite s kompletom za obnovitev in na strani **Reže za ključe** prijavite, da je ključ izgubljen. Odstraniti ga je mogoče po 3 do 7 dneh, nato dodajte nov ključ za odklepanje |
| Izgubljen komplet | Ustvarite ga znova z delujočim ključem za odklepanje; stari izpis neha delovati |
| Izgubljeno vse | Lastnik ali skrbnik znova doda člana |
| Zadnji imetnik ključa izgubi vse | Ni mogoče obnoviti, zato se zahtevata komplet za obnovitev in drugi imetnik ključa |
| Član odstranjen | Njegovi ključi in žetoni takoj prenehajo veljati |

Strežnik zavrne brisanje ključa za odklepanje, odstranitev člana ali izstop člana, po katerem bi ostala manj kot dva imetnika ključa in nobene obnovitvene kode.

## Povezane strani

- [Varnostni model](/sl/docs/security-model)
- [Varnostna obvestila](/sl/docs/security-advisories#approvals)
- [Varnost agentov UI](/sl/docs/ai-agents-safety)
