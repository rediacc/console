---
title: "Čiščenje"
description: "Odstranite osirotele ostanke v shrambi podatkov, neznane slike repozitorijev in ostanke v lokalni konfiguraciji, da sprostite prostor in ohranite skladno stanje."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: sl
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Čiščenje

Čiščenje odstrani stanje, ki ne ustreza več nobenemu obstoječemu viru. Dva ukaza pokrivata dve področji in vsakega lahko zaženete brez drugega. Oba privzeto uveljavita spremembe, zato najprej zaženite `--dry-run`. Preizkusni zagon ne zapiše ničesar, ne na stroju ne v konfiguraciji.

| Ukaz | Kaj počisti |
|---|---|
| `rdc machine prune <machine>` | Ostanke v shrambi podatkov na stroju in po želji osirotele ali neznane slike repozitorijev |
| `rdc config prune` | Ostanke v lokalni konfiguraciji: predpomnilnik potrdil, potekle arhive, viseče sklice |

Posnetki stanja v shrambi kosov se tu ne čistijo. Strežnik jih čisti po [pravilih hrambe](/sl/docs/backup-restore-retention). Če želite sprostiti prostor v delujočih repozitorijih, uporabite [`rdc repo trim`](/sl/docs/repositories-storage#reclaim-space-with-trim).

## Čiščenje stroja

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Osnovni zagon počisti, kar pustijo izbrisani repozitoriji: prazne mape za priklop, zastarele datoteke zaklepov, posnetke stanja prekinjenih zagonov varnostnih kopij, osirotele peskovnike VS Code, osirotele verige požarnega zidu in osirotele vnose SSH `authorized_keys` repozitorijev, ki niso več aktivni. Nekatere kategorije razkrijejo druge, zato drugi zagon zajame preostanek. Pri čisti shrambi podatkov se preizkusni zagon konča z `No orphaned resources found. Datastore is clean.`

### Brisanje slik repozitorijev

Dve izbirni zastavici izbrišeta tudi slike repozitorijev. Obe najprej preverita: repozitorij, ki je na stroju priklopljen ali teče, je naveden v izpisu in preskočen, razen če dodate `--force-delete-mounted`.

- `--orphaned-repos` je grob. Izbriše vsako sliko, ki je ne navaja nobena konfiguracijska datoteka v `~/.config/rediacc/`, vključno s forki, ki so jih naredila druga orodja.
- `--prune-unknown` je natančen in prava izbira za redno čiščenje. Izbriše samo slike, ki niso v nobeni od teh konfiguracijskih datotek in nimajo oznake forka v zrcalu stanja na stroju.

Slika, ki jo navaja katera od konfiguracij, se nikoli ne izbriše, prav tako ne slika, iz katere izhaja fork, zabeležen v konfiguraciji. Če želite odstraniti sliko, iz katere izhaja fork, najprej izbrišite njene forke: zagon jih navede. Slika izbrisanega repozitorija se odstrani samo na stroju, na katerem je bil izbrisan. Na drugem stroju ostane, ne glede na to, kaj pravita `--force` ali `--grace-days`, zagon pa navede ukaz, ki jo tam izbriše: `rdc repo admin orphan delete <guid>@<machine>`. Enako velja, kadar arhivirani vnos ne pove, kje je bil repozitorij izbrisan. `--force` samo konča odlog za arhivirane slike. Nobenega vprašanja ne preskoči. Pri konfiguraciji, shranjeni na strežniku uporabniških računov, se prebereta strežniška kopija in lokalna datoteka, zato šteje tudi lokalna sprememba, ki še ni naložena. Konfiguracija, ki je ni mogoče prebrati, povzroči zavrnitev zagona, tudi z `--force`, ukaz pa se konča z neničelno izhodno kodo.

Tik pred vsakim brisanjem se stroj in vse konfiguracije znova preberejo. Slika, ki je bila medtem priklopljena, obnovljena ali registrirana, se preskoči, zagon pa pove, zakaj. Če katere od konfiguracij med zagonom ni več mogoče prebrati, se zagon ustavi, poroča, kaj je izbrisal in kaj je pustil, tudi v obliki JSON, in se konča z izhodno kodo 1.

V spletni konzoli in prek `rdc serve` zagon prebere samo eno konfiguracijo. Navede slike, ki jih je arhivirala ta konfiguracija sama, in ne izbriše nobene. Če jih želite izbrisati, ukaz zaženite z `rdc` na računalniku.

### Brisanje neznanih slik z `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repozitoriji, ustvarjeni pred obstojem zrcala stanja in od takrat ne znova priklopljeni, so v `rdc repo list -m` prikazani kot `unknown`, ne glede na to, kaj so. Pred brisanjem preglejte preizkusni zagon.

Če fork zaženete z `rdc repo up`, se zabeleži, da je fork, `--prune-unknown` pa zabeleženega forka nikoli ne izbriše. Na ta način je mogoče zagnati samo repozitorij, ki ga navaja katera od konfiguracij. Izvirni repozitorij ščiti samo konfiguracija, ki jo ta računalnik lahko prebere. Kadar slika na seznamu pripada konfiguraciji na drugem računalniku, ukaza tukaj ne zaženite brez `--dry-run`: tak zagon lahko to sliko izbriše.

Zagon izpiše GUID, velikost in starost vsake slike ter konfiguracije, ki jih je prebral. Konfiguracij na drugih računalnikih ni med njimi, zato je na seznamu lahko slika, ki jo uporablja katera od njih.

### Odstranite, kar so obdržale operacije push

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Push na drug stroj obdrži kopijo slike na obeh strojih, zato naslednji push pošlje samo razliko. `--push-bases` izpiše te kopije in ne odstrani ničesar drugega. Odstrani se samo kopija, ki to zagotovo je: stroj ali katera od konfiguracij ima zapis o tem pushu. Kopija, ki jo je nekdo odprl kot aplikacijo, ostane, prav tako vse, o čemer zagon ni prepričan. Najprej izpiše, koliko prostora se sprosti, in vpraša. Naslednji push teh aplikacij enkrat pošlje celotno sliko. Umetna inteligenca in zagon v spletni konzoli dobita samo seznam. Izbrisan repozitorij vzame s seboj svoje kopije na obeh strojih in pove, katere je kateri od strojev obdržal. Te pozneje odstrani `--push-bases`.

## Čiščenje konfiguracije

`rdc config prune` deluje samo na lokalni konfiguracijski datoteki, brez SSH. Počisti tri skupine:

1. **Vnose v predpomnilniku potrdil**, katerih repozitorija, stroja ali GUID ni več v konfiguraciji.
2. **Potekle arhivirane repozitorije**, izbrisane pred več kot 90 dnevi, kadar ima drug vnos v konfiguraciji isti ključ diska. Vnos, ki hrani edino kopijo ključa diska, ostane, ne glede na to, kako star je, ukaz pa ga poimenuje. Mlajši vnosi so navedeni s preostalimi dnevi.
3. **Viseče sklice**: stroj, vezan na strategijo, ki ne obstaja več, in filtre strategij, ki navajajo repozitorij, ki ne obstaja več. Repozitorij na seznamu `--include` strategije varnostnega kopiranja se z njega odstrani samo, če je bil izbrisan, ali po vprašanju, ker bi preimenovana aplikacija ostala brez varnostnega kopiranja. Ko je njeno novo ime zanesljivo znano, ga seznam prevzame. Zadnje ime na seznamu vedno ostane, saj prazen seznam pomeni vse izvirnike.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Zastavica | Učinek |
|------|--------|
| `--purge-archived` | Izbriše vsak arhiviran repozitorij z njegovim ključem diska, ne glede na starost. Varnostnih kopij teh repozitorijev nato ni več mogoče odpreti. Ukaz navede vsakega posebej, označi edine kopije ključa in od človeka zahteva, da vtipka število zapisov. Agente zavrne |
| `--orphan-repos` | Premakne v arhiv vnose repozitorijev, ki niso na nobenem stroju. Vsak obdrži svoj ključ diska in skrivnosti repozitorija. UI to stori samo z odobritvijo človeka. Najprej zaženite `rdc config reconcile` |
| `--gone-machine-repos` | Arhivira vnose na stroju, ki ga ni več v konfiguraciji. Izbere samo to skupino |

Aktivni viri, poverilnice, blok uporabniškega računa in znani gostitelji vedno ostanejo nedotaknjeni.

## Varnost

- **Več konfiguracij.** Obe zastavici prebereta vsako konfiguracijsko datoteko v računalniku, zato repozitorij v `production.json` preživi čiščenje s konfiguracijo `staging.json`. Zastarela konfiguracija to zaščito izgubi.
- **Arhivirani vnosi.** Repozitorij, odstranjen z `--archive-config`, lahko obnovite z `rdc repo admin archive restore <guid>`. Po 90 dneh oba ukaza za čiščenje vnos izbrišeta, razen če hrani edino kopijo svojega ključa diska. Tak vnos izgine šele, ko ga človek trajno izbriše z `rdc repo admin archive purge <guid>`.
- **Odlog za slike.** Obe zastavici pustita sliko arhiviranega repozitorija na stroju, na katerem je bil izbrisan, 7 dni, razen če je podana `--force`. `--grace-days` prevlada nad `defaults.pruneGraceDays`, ta pa nad 7. Privzeto vrednost nastavite z `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. To ne skrajša 90 dni. Če se uri računalnika in stroja razlikujeta, šteje zgodnejša.
- **Celi stroji in shrambe podatkov.** `rdc machine deprovision` in `rdc datastore delete` sta zavrnjena, dokler je v njih slika, ki je trenutna konfiguracija ne navaja, dokler je tam še shranjena izbrisana aplikacija ali kadar slik ni mogoče izpisati. `--force` tega ne spremeni. Stroj, ki ga ni več ali se ne odziva več, odstranite iz konfiguracije z `rdc machine remove`, ki ničesar ne uniči.

## Povezane strani

- [Hramba varnostnih kopij in prostor](/sl/docs/backup-restore-retention)
- [Repozitoriji](/sl/docs/repositories)
- [Prenos varnostnih kopij](/sl/docs/backup-download)
