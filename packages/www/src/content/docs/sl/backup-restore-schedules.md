---
title: "Načrtovane varnostne kopije"
description: "Določite poimenovane strategije varnostnega kopiranja, jih povežite s stroji, jih na stroju uvedite kot urnike ter varnostne kopije zaženite, preglejte ali prekličite."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: sl
sourceHash: "936f111711ac67ed"
---

# Načrtovane varnostne kopije

Strategija je poimenovan urnik z načinom varnostnega kopiranja, neobvezno omejitvijo pasovne širine, filtri repozitorijev in pravilom hrambe. Strategije povežete s stroji, uvedba pa povezane strategije na stroju spremeni v načrtovane časovnike.

Običajna postavitev je urna vroča strategija za vsak izvirni repozitorij in tedenska hladna za repozitorije, ki potrebujejo [posnetke stanja, skladne z vidika aplikacije](/sl/docs/backup-restore-cold). Skupne celice se shranijo enkrat.

## Določite strategijo

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Možnost | Učinek |
|--------|--------|
| `--destination <name>` | Oznaka cilja. Za izbiro shrambe dodajte `--target <storeId>`, glejte [Cilji varnostnih kopij](/sl/docs/backup-destinations) |
| `--cron <expression>` | Urnik, na primer `"0 2 * * *"` |
| `--mode <hot\|cold>` | Način varnostnega kopiranja |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Omejitve za nalaganje, branje z diska in CPU. `none` počisti zadnji dve |
| `--include <repos>`, `--exclude <repos>` | Filtri, ločeni z vejico. Nastavitev enega počisti drugega, `none` pa počisti filter |
| `--include-forks`, `--no-include-forks` | Varnostno kopira tudi forke vsakega repozitorija, ki ga strategija zajame. Privzeto izklopljeno |
| `--retention <spec>` | Na primer `last=7,daily=7,weekly=4,monthly=6`. `none` ga odstrani. Za katere aplikacije pravila veljajo, glejte [Določanje pravil](/sl/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Glejte [Varnostne kopije kritične ravni](/sl/docs/backup-restore-critical) |
| `--enable`, `--disable` | Vklopi ali izklopi strategijo |

Neznana imena so ob shranjevanju strategije zavrnjena.

Strategije izpišete z `rdc backup strategy list`, posamezno pregledate z `rdc backup strategy show <name>`. Strategijo odstranite z `rdc backup strategy remove <name>`. Dodajte `--unbind`, da jo odstranite z vseh strojev, ali `--destination <name>`, da odstranite samo en cilj.

## Izvirniki in forki

Strategija varnostno kopira izvirnike. Fork je kopija za delo, zato je njegova varnostna kopija neobvezna. Brez `--include` strategija zajame vse v shrambi podatkov razen forkov, zabeleženih v konfiguraciji. Repozitorij, ki ga konfiguracija ne pozna, ostane zajet.

| Kaj varnostno kopirati | Uporabite |
|------------|-----|
| En izvirnik | `--include orders` |
| En fork | `--include orders:test` |
| Izvirnik in njegove forke | `--include 'orders:*'` |
| Vse forke | `--include-forks` |

`--include` omeji strategijo na imena, ki jih navaja. Če želite strategiji, ki zajame vse, dodati en fork, mu določite cilj z `--repo-rpo orders:test=24h` ali pa uporabite drugo strategijo. `--exclude orders` izpusti izvirnik, `--exclude 'orders:*'` pa tudi njegove forke.

Ustvarjanje, brisanje ali povišanje forka z rdc na računalniku posodobi uvedeni urnik. Urnik ostane, kakršen je, po ukazu, ki je tekel prek gostovane storitve, med tekočim varnostnim kopiranjem in kadar časovniki ne navajajo nobenega strežnika uporabniških računov. rdc to takrat pove, `rdc backup schedule -m server-1` pa urnik posodobi. Po povišanju izvirnik obdrži svoje varnostne kopije, zdaj s podatki povišanega forka.

Ko se v konfiguraciji izvirnik izbriše ali fork preimenuje, lahko fork postane izvirnik, ki ga časovniki še vedno izpuščajo. `rdc backup status` tako aplikacijo navede in se konča z izhodno kodo 1.

Urnik, uveden z rdc 4.0.1, varnostno kopira tudi forke. Po posodobitvi enkrat zaženite `rdc backup schedule -m server-1` iz konfiguracije, ki ga je uvedla. Zagon najprej izpiše izvirnike, ki ostanejo, in forke, ki se izpustijo, `--dry-run` pa izpiše isto brez sprememb. Forki, ki so se do takrat varnostno kopirali, so navedeni v opozorilu z njihovimi ID-ji, ker ima lahko druga konfiguracija katerega od njih za izvirnik. Že shranjeni posnetki stanja se ne izbrišejo.

Pred uporabo `--include-forks` posodobite rdc na vsakem računalniku, ki si deli konfiguracijo: rdc 4.0.1 to nastavitev ob shranjevanju konfiguracije zavrže.

## Povežite in uvedite

Strategija, ki ni povezana z nobenim strojem, se nikoli ne uvede. Povezovanje spremeni samo lokalno konfiguracijo, zato se na stroju do uvedbe nič ne spremeni.

1. Povežite: `rdc backup strategy bind hourly-hot --machine server-1`. Razveljavite z `unbind`.
2. Predogled: `rdc backup schedule -m server-1 --dry-run`. Vsako strategijo navede kot `created`, `updated`, `unchanged` ali `removed`.
3. Uvedite: `rdc backup schedule -m server-1`. Ukaz znova zaženite po vsaki spremembi strategije ali povezave. Ko je zadnja strategija onemogočena ali njena povezava odstranjena, uvedba odstrani časovnike s stroja. Do takrat tečejo naprej. Pred tem vpraša, ker se s tem ustavijo vse načrtovane varnostne kopije na tem stroju, časovniki druge konfiguracije pa so lahko videti enaki. Skript to potrdi z `--adopt-origin`.

Uvedba se dotakne samo urnikov s spremenjeno vsebino, zato ponovitev ne naredi nič. Če za strategijo, ki naj bi se spremenila, teče varnostno kopiranje, se uvedba ustavi z namigom, da ga prekličete ali podate `--force`, ki spremembo uveljavi ob naslednjem proženju, ne da bi prekinil tekoče kopiranje. `--reset-failed` po uspešni uvedbi počisti zapis stroja o prejšnjih neuspelih zagonih in je privzeto izklopljen, da opozarjanje še vidi prejšnje napake.

Uvedba primerja nove časovnike s tistimi na stroju. Navede vsak izvirnik, ki bi se varnostno kopiral redkeje, z najdaljšim presledkom ali številom varnostnih kopij na teden, prej in potem. Več varnostnih kopij v eni uri šteje kot ena. Človek je o tem obveščen in uvedba se nadaljuje, agent UI pa je zavrnjen. Čas, ki je bil nastavljen na samem stroju s `systemctl edit`, ostane v veljavi in se ne primerja.


## Zaženite, preglejte in prekličite

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` začne varnostno kopiranje takoj, tudi če časovniki niso uvedeni. `status` pokaže časovnike, zadnje rezultate in po eno vrstico za vsak cilj ter navede vsak repozitorij, katerega lastno varnostno kopiranje se je ustavilo. Fork, ki ga ne zajame noben urnik, je naveden kot neobvezen in ne šteje kot ugotovitev. Če izpustite ime strategije, ukaz velja za vse.

## Velikih repozitorijev ne vključujte v pogoste strategije

Velik repozitorij, ki ga je mogoče v celoti znova ustvariti, ali repozitorij, katerega varnostno kopiranje bi trajalo dlje od intervala, spada v tedensko strategijo prek `--include`, saj prekoračitev med trajanjem izpusti vsa proženja časovnika ([Hladni posnetki stanja](/sl/docs/backup-restore-cold)). Pogosto zadošča varnostna kopija samo izvornih podatkov.

## Prostor v bazenu in prekinitve

Vsak zagon dela iz trenutnega posnetka stanja shrambe podatkov, zato so podatki skladni, medtem ko repozitoriji pišejo naprej. Dokler se zagon ne konča, ta posnetek zadržuje skupne bloke, zato brisanje in [trim](/sl/docs/repositories-storage#reclaim-space-with-trim) sprostita manj prostora. [Poročilo o stanju shrambe](/sl/docs/monitoring#storage-health) pokaže, koliko je zadržanega. Ustavitev ali ponovni zagon prekine prenos, naslednji zagon pa nadaljuje pri že shranjenih celicah.

## Povezane strani

- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Cilji varnostnih kopij](/sl/docs/backup-destinations)
- [Hramba varnostnih kopij in prostor](/sl/docs/backup-restore-retention)
