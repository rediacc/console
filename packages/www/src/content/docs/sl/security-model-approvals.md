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
sourceHash: "96b3df9a9269fc57"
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
