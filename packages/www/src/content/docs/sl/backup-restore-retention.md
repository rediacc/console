---
title: "Hramba varnostnih kopij in prostor"
description: "Določite, koliko zgodovine posnetkov stanja se hrani, zakasnite uničujoče zahteve ter preverite uporabljeni in čakajoči prostor."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: sl
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Hramba varnostnih kopij in prostor

Strežnik uveljavlja pravila hrambe nad shrambo kosov, zato čiščenje na strani odjemalca ni potrebno. Pravila hrambe pripadajo liniji repozitorija: repozitorij in njegovi forki si delijo eno zgodovino, pravila, nastavljena na imenu, pa veljajo za celotno družino. Vsak tok varnostnih kopij (en repozitorij na enem stroju) je zaščiten tudi posebej, zato pravila hrambe nikoli ne odstranijo najnovejših posnetkov stanja toka ali njegovega trenutnega sidra, fork, ki čisti svojo zgodovino, pa ne more poseči v zajamčeni minimum drugega toka.

Če pravila niso določena, veljajo privzeta pravila strežnika ali paketa.

## Določanje pravil

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Z `rdc backup retention my-app` preberite veljavna pravila in od kod izvirajo. Brez imena ukaz našteje samo pravila, ki so bila nastavljena, pri čemer so aplikacija in njeni forki v eni vrstici.
2. Zaženite `preview`, da vidite, kaj bi naslednje čiščenje izbrisalo in koliko prostora bi sprostilo. Nič se ne izbriše.
3. Zaženite `set` z vsaj enim pravilom. `set` zamenja vsa pravila, zato vsakič navedite vsa, `set` brez pravil pa je zavrnjen.
4. Zaženite `clear` za vrnitev na privzeto. Potem veljajo privzeta pravila, ki izbrišejo tudi starejše varnostne kopije. Pri oknu za zakasnjeno brisanje lahko sprememba začne veljati pozneje.

| Pravilo | Ohrani |
|------|-------|
| `--keep-last <n>` | Najnovejše posnetke stanja |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Najnovejši posnetek stanja za vsako od toliko obdobij |
| `--keep-within <duration>` | Vse posnetke stanja v tem razponu od najnovejšega v toku, na primer `24h` |
| `--stream <id>` | Uporabi pravila za en tok |

Pravila za svoje repozitorije lahko vsebuje tudi strategija: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, z `--retention none` pa jih odstranite. Veljajo za aplikacije, ki jih zajema strategija sama. Strategija, ki zajema samo fork, ne nastavi nobenih pravil, ker si fork deli zgodovino s svojo aplikacijo. Iz istega razloga pravila, nastavljena na aplikaciji, odstranijo tudi stare varnostne kopije njenih forkov.

Kadar isto aplikacijo zajemata dve strategiji z različnimi pravili, se ne pošljejo ne ena ne druga, `rdc backup schedule` pa navede obe. Dajte jima enak `--retention`, aplikacijo izpustite iz ene ali pa z `retention set` nastavite pravila za aplikacijo samo. Pravila, ki so že v veljavi, ostanejo do takrat, `rdc backup retention clear my-app` pa vrne privzeto.

Zaščiteni so tudi najnovejši posnetki stanja, ki so uspešno prestali preverjanje, glejte [Preverjanje in popravilo](/sl/docs/backup-restore-verify).

Posamezen posnetek stanja izbrišete z `rdc backup snapshots delete my-app <snapshot-id>`. Podatki, ki jih je uporabljal samo on, se odstranijo 7 dni po [zakasnitvi brisanja](#delayed-destruction). Brisanje posnetka stanja forka pod imenom njegove aplikacije je zavrnjeno, zato navedite fork, na primer `my-app:test`. Kadar repozitorija posnetka ni več v konfiguraciji, mora posnetek izbrisati človek v terminalu in vpisati ID posnetka.

## Po izbrisu repozitorija

| Izbrisano | Njegove varnostne kopije v oblaku |
|---------|-------------------|
| Aplikacija, ki jo izbriše človek in to odobri s ključem za dostop | Ostanejo, kakršne so, še 7 dni po tem, ko stroj sprosti disk, ali do izteka [zakasnitve brisanja](#delayed-destruction), če je to pozneje. Nato se najnovejši 3 posnetki stanja vsakega toka hranijo 90 dni, potem potečejo |
| Aplikacija, ki jo izbriše skript ali UI, ali brez te odobritve | Ostanejo in se štejejo v kvoto paketa, dokler jih ne izbriše človek |
| Aplikacija, z `rdc repo delete my-app --now --purge-backups` | Vse se izbrišejo, ko se zakasnitev izteče, tudi varnostne kopije njenih forkov. To lahko stori samo človek. V skriptu se aplikacija izbriše, njene varnostne kopije ostanejo, ukaz pa se konča z napako, ki navede ukaz za njihov izbris |
| Fork | Ostanejo in se štejejo v kvoto paketa, dokler jih ne izbriše človek ali jih ne odstranijo pravila hrambe aplikacije |

Stroj hrani disk aplikacije vsaj 7 dni, z `--now` pa ga sploh ne hrani.

Posnetki stanja izbrisanega forka so shranjeni skupaj s posnetki njegove aplikacije. Človek jih izbriše enega za drugim, kot je opisano zgoraj. `rdc backup purge my-app` izbriše vse skupaj, z vsemi varnostnimi kopijami aplikacije, ko se izteče zakasnitev brisanja.

### Aplikacija je že izbrisana

Po izbrisu z `--now` ukaz `rdc backup purge my-app` še vedno deluje. Po vsakem drugem izbrisu imena aplikacije ni več v konfiguraciji, zato njene varnostne kopije izbrišete z njenim ID-jem:

```bash
rdc backup purge --lineage <id>
```

1. Ukaz z ID-jem vzemite iz izpisa ob izbrisu ali zaženite `rdc backup purge my-app`, ki ga navede. ID-je našteje tudi `rdc backup usage`.
2. Ko ukaz to zahteva, še enkrat vpišite ID.
3. Če želite to preklicati, preden se zakasnitev izteče, zaženite isti ukaz z `--cancel`.

Kadar so forki aplikacije še v konfiguraciji, se izbrišejo tudi njihove varnostne kopije, in to lahko stori samo človek v terminalu. Brez varnostnih kopij lahko aplikacijo še vedno vrnete z `rdc repo undelete`, dokler njen stroj hrani disk.

## Zakasnjeno uničenje

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Z oknom `D` dni (od 0 do 30, privzeto 7) brisanje posnetka stanja, dokončno brisanje repozitorija (`rdc backup purge`) in sprememba pravil hrambe, ki ohrani manj, počakajo `D` dni in jih lahko do takrat razveljavite z `undelete` ali `purge --cancel`. Iz izbrisanega posnetka stanja lahko med čakanjem še vedno obnavljate, lastnik in skrbniki pa so takoj obveščeni. Sprememba, ki ohrani več, velja takoj. Dokončno brisanje izbriše podatke, ko se okno izteče. Po brisanju posnetka stanja ali spremembi, ki ohrani manj, se podatki odstranijo `D + 7` dni po zahtevi.

Omejitve: okno uveljavlja strežnik uporabniških računov in ne objektna shramba, zato to ni shramba WORM. Ne ščiti pred lastnikom ali skrbnikom, ki počaka do izteka, niti pred izgubo same shrambe, če je cilj en sam.

## Uporabljeni in čakajoči prostor

`rdc backup usage` sporoči dve vrednosti. Uporabljeni prostor je to, kar lahko obnovijo ohranjeni posnetki stanja, in samo ta se šteje v kvoto paketa. Čakajoči prostor je shramba, na katero ne kaže več noben ohranjen posnetek stanja, ki se pred brisanjem hrani še 7 dni in se ne zaračuna.

Čakajoči prostor je omejen na dvakratnik kvote paketa. Nad to mejo se toku, ki je zapisal varnostno kopijo pred manj kot 60 minutami, novo nalaganje zavrne, dokler se čakajoči prostor ne izprazni, zagon pa zgreši svoj [cilj zaščite](/sl/docs/backup-restore-critical). Tok, ki teče vsako uro ali redkeje, ni nikoli zavrnjen. `rdc backup reconcile --check` primerja evidenco shranjenih bajtov s shrambo in ob razliki vrne izhodno kodo 1.

## Povezane strani

- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Čiščenje](/sl/docs/pruning)
- [Cilji varnostnih kopij](/sl/docs/backup-destinations)
