---
title: "Varnostno kopiranje in obnovitev"
description: "Šifrirane repozitorije shranite kot posnetke stanja v shrambo kosov, kjer se naložijo samo spremenjene celice in se vsak posnetek stanja obnovi neposredno, ali pa kopijo hranite na drugem stroju."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: sl
sourceHash: "0d2da61a5cca09fd"
---

# Varnostno kopiranje in obnovitev

Rediacc varnostno kopira šifrirane repozitorije in jih obnovi na istem ali drugem stroju. Stroj zapusti le šifrirana vsebina, za obnovitev pa je potreben ključ diska repozitorija iz konfiguracije.

Na voljo sta dve neodvisni poti. Repozitorij, varnostno kopiran po eni poti, ni varnostno kopiran po drugi.

| Pot | Ukaz | Uporaba |
|------|---------|-----|
| Posnetki stanja v shrambi kosov | `rdc backup snapshot` | Zgodovina, po kateri se lahko vračate. Glavna pot |
| Kopija na drugem stroju | `rdc repo push`, `rdc repo pull` | Trenutno stanje na strojni opremi pod neposrednim nadzorom. Brez uporabniškega računa v oblaku |

## Naredite posnetek stanja

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Prvi zagon naloži vse zapisane celice. Poznejši zagoni naložijo samo celice, ki jih shramba še nima, vsak posnetek stanja pa se obnovi neposredno, brez verige prirastkov. Posnetki stanja potrebujejo strežnik uporabniških računov, ki ga stroj lahko doseže, in licenciran repozitorij; brez tega je ukaz zavrnjen, tudi z `--dry-run`. Glejte [Posnetki stanja](/sl/docs/backup-restore-snapshots).

## Obnovitev

`rdc backup restore` varnostno kopijo spremeni v delujoč repozitorij. Ukaz je isti za shrambo kosov in za kopijo, ki jo je na stroju pustil push.

**Prvo pravilo obnovitve:** nikoli ne delajte na edini kopiji, ki jo ima stranka. Najprej naredite kopijo in obnovite na novo mesto.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Popolne ID-je posnetkov stanja izpišite z `rdc backup manifests my-app -o json`; tabela prikaže kratko obliko. Seznam vsebuje tudi posnetke stanja forkov tega repozitorija in strojev, na katerih je bil prej, vsakega z njegovim repozitorijem in strojem.
2. Trenutek izberite z `--at`, ki sprejme ID posnetka stanja ali čas v obliki RFC 3339. Pri času se izbere najnovejši posnetek stanja tega repozitorija s tega stroja ob tem času ali pred njim. Če pred tem časom ni nobenega posnetka stanja, je zahteva zavrnjena. Preden obnovitev kar koli prebere, pove, iz katerega repozitorija, stroja in časa je posnetek. Če je posnetek iz drugega repozitorija, na primer forka, najprej vpraša, brez terminala pa se ustavi.
3. Obnovljeni repozitorij poimenujte z `--as`. Obnovitev pod novim imenom ne prepiše ničesar, ime, ki že obstaja, pa je zavrnjeno.
4. Dodajte `--up`, da se repozitorij po prenosu uvede.

Preden obnovitev kar koli postavi na mesto, sestavljeno sliko preizkusno odpre s ključem diska iz konfiguracije. Če to ne uspe, se ne postavi nič, preneseni podatki pa ostanejo pripravljeni za ponovni poskus. `--allow-unopenable` postavi sliko iz časa pred spremembo ključa diska.

Skrivnosti, shranjene v Rediacc, se z obnovitvijo ne vrnejo: izpustite `--up`, jih znova nastavite z `rdc repo secret set <repo> --key <KEY> --value - --current ""`, nato zaženite repozitorij z `rdc repo up <repo>`. Glejte [Skrivnosti repozitorija](/sl/docs/repositories-secrets).

| Zastavica | Učinek |
|------|--------|
| `--from <storeId>` | Bere eno poimenovano shrambo, brez nadomestne. Glejte [Cilji varnostnih kopij](/sl/docs/backup-destinations) |
| `--any-stream` | Z `--at` našteje tudi varnostne kopije forkov in drugih strojev ter vpraša, katero uporabiti. Brez terminala se ukaz ustavi in izpiše seznam, z ID-jem posnetka stanja pa zastavica potrdi, da je mišljen drug repozitorij |
| `--path <file-or-dir>` | Obnovi samo to pot, z `--at` |
| `--to <dir>` | Z `--path` določi, kam jo postaviti |
| `--no-seed` | Vsak kos prenese iz shrambe, kar dokazuje, da je shramba berljiva |
| `--salvage` | Nadaljuje mimo izgubljenih kosov, z `--as`. Glejte [Preverjanje in popravilo](/sl/docs/backup-restore-verify) |

[Shramba konfiguracij](/sl/docs/config-storage) vrne ključ diska na novo nameščenem stroju.

Varnostna kopija se odpre samo s ključem diska svojega repozitorija, uporabniški račun pa ga nikoli nima v berljivi obliki. Ključ diska je v konfiguraciji delovne postaje, s katere je bil repozitorij ustvarjen.

- **S shrambo konfiguracij.** Zaženite `rdc auth login`, nato `rdc vault enable`, dodajte nov stroj in obnovite. Shrambo odprete s ključem za odklepanje ali z obnovitveno kodo.
- **Brez nje.** Konfiguracijsko datoteko stare delovne postaje ali varnostno kopijo te datoteke kopirajte v mapo s konfiguracijami in to datoteko navedite z `--config <name>`. Ko ni več nobenega izvoda te datoteke, varnostnih kopij repozitorijev ne more odpreti nihče. `rdc vault enable` to prepreči, če je bil zagnan pred izgubo.

## Hramba

Strežnik čisti posnetke stanja po pravilih hrambe za vsako linijo repozitorija. Določite jih z `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Pravila, predogledi in zakasnjeno brisanje so opisani na strani [Hramba varnostnih kopij in prostor](/sl/docs/backup-restore-retention).

## Gostovana shramba varnostnih kopij

Stran Shramba v portalu na `/account/backup-storage` prikazuje porabo gostovane shrambe varnostnih kopij v primerjavi s kvoto paketa in repozitorije, ki jo uporabljajo. Stroj z brezplačno licenco nima gostovane varnostne kopije. Ko je kvota presežena, se obstoječe varnostne kopije ohranijo, nova nalaganja pa so blokirana, dokler se poraba ne zmanjša ali paketa ne nadgradite.

## V tem razdelku

- [Posnetki stanja](/sl/docs/backup-restore-snapshots): kako delujejo, stroški in omejitve.
- [Hladni posnetki stanja](/sl/docs/backup-restore-cold): zagoni, skladni z vidika aplikacije.
- [Kopije med stroji](/sl/docs/backup-restore-machine-copy): push, pull in selitev.
- [Hramba varnostnih kopij in prostor](/sl/docs/backup-restore-retention): pravila, zakasnjeno brisanje, poraba.
- [Preverjanje in popravilo](/sl/docs/backup-restore-verify): stopnje, preverjanje ključa diska, reševanje.
- [Varnostne kopije kritične ravni](/sl/docs/backup-restore-critical): cilji, kljuke, velikost celice.
- [Načrtovane varnostne kopije](/sl/docs/backup-restore-schedules): strategije in časovniki.

## Povezane strani

- [Cilji varnostnih kopij](/sl/docs/backup-destinations)
- [Prenos varnostnih kopij](/sl/docs/backup-download)
- [Čiščenje](/sl/docs/pruning)
