---
title: "Čišćenje"
description: "Uklonite napuštene artefakte spremišta podataka, nepoznate slike repozitorija i ostatke lokalne konfiguracije kako biste oslobodili prostor na disku i održali stanje dosljednim."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: hr
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Čišćenje

Čišćenje uklanja stanje koje više ne odgovara nijednom postojećem resursu. Dvije naredbe pokrivaju dva područja i svaka radi neovisno o drugoj. Obje prema zadanim postavkama primjenjuju izmjene, zato ih najprije pokrenite s `--dry-run`. Probno pokretanje ne zapisuje ništa, ni na stroju ni u konfiguraciji.

| Naredba | Čisti |
|---|---|
| `rdc machine prune <machine>` | Artefakte spremišta podataka na stroju i, po želji, napuštene ili nepoznate slike repozitorija |
| `rdc config prune` | Ostatke u lokalnoj konfiguraciji: predmemoriju certifikata, istekle arhive, viseće reference |

Snimke stanja u pohrani blokova ovdje se ne čiste. Poslužitelj ih čisti prema [pravilima čuvanja](/hr/docs/backup-restore-retention). Za oslobađanje prostora unutar aktivnih repozitorija upotrijebite [`rdc repo trim`](/hr/docs/repositories-storage#reclaim-space-with-trim).

## Čišćenje stroja

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Osnovno pokretanje čisti ono što ostane iza izbrisanih repozitorija: prazne direktorije za montiranje, zastarjele datoteke zaključavanja, snimke stanja iz prekinutih sigurnosnih kopiranja, napuštena VS Code izolirana okruženja, napuštene lance vatrozida i napuštene SSH unose `authorized_keys` repozitorija koji više nisu aktivni. Neke kategorije otkrivaju druge, pa drugo pokretanje obuhvaća i posljedične ostatke. Kod čistog spremišta podataka probno pokretanje završava porukom `No orphaned resources found. Datastore is clean.`

### Brisanje slika repozitorija

Dvije neobavezne zastavice brišu i slike repozitorija. Obje najprije provjeravaju: repozitorij koji je montiran ili pokrenut na stroju prijavljuje se i preskače, a `--force-delete-mounted` ukida tu zaštitu.

- `--orphaned-repos` je grub način. Briše svaku sliku koju ne imenuje nijedna konfiguracijska datoteka u `~/.config/rediacc/`, uključujući forkove koje su napravili drugi alati.
- `--prune-unknown` je precizan način i pravi izbor za redovito čišćenje. Briše samo slike kojih nema ni u jednoj od tih konfiguracijskih datoteka i koje u zrcalu stanja na stroju nemaju oznaku forka.

Slika koju navodi neka konfiguracija nikad se ne briše, kao ni slika od koje potječe fork upisan u konfiguraciji. Da biste uklonili sliku od koje potječe fork, najprije izbrišite njezine forkove: pokretanje ih navodi. Slika izbrisanog repozitorija uklanja se samo na stroju na kojem je izbrisan. Na drugom stroju ostaje, što god govorili `--force` ili `--grace-days`, a pokretanje navodi naredbu koja je ondje briše: `rdc repo admin orphan delete <guid>@<machine>`. Isto vrijedi kad arhivirani unos ne navodi gdje je repozitorij izbrisan. `--force` samo prekida razdoblje odgode arhiviranih slika. Ne preskače nijedno pitanje. Kod konfiguracije pohranjene na poslužitelju korisničkih računa čitaju se i kopija na poslužitelju i lokalna datoteka, pa se računa i lokalna izmjena koja još nije prenesena. Ako se neka konfiguracija ne može pročitati, pokretanje se odbija, i uz `--force`, a naredba završava s kodom različitim od nule.

Neposredno prije svakog brisanja ponovno se čitaju stroj i sve konfiguracije. Slika koja je u međuvremenu montirana, obnovljena ili registrirana preskače se, a pokretanje navodi zašto. Kad se neka konfiguracija usred rada više ne može pročitati, pokretanje staje, javlja što je izbrisalo, a što ostavilo, također u JSON-u, i završava s kodom 1.

U web-konzoli i putem `rdc serve` pokretanje čita samo jednu konfiguraciju. Ispisuje slike koje je ta konfiguracija sama arhivirala i ne briše nijednu. Da biste ih izbrisali, pokrenite naredbu pomoću `rdc` na računalu.

### Brisanje nepoznatih slika uz `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repozitoriji koji su stvoreni prije nego što je postojalo zrcalo stanja i otad nisu ponovno montirani prikazuju se u `rdc repo list -m` kao `unknown`, što god bili. Prije brisanja pregledajte probno pokretanje.

Pokretanjem forka naredbom `rdc repo up` bilježi se da je riječ o forku, a `--prune-unknown` nikad ne briše zabilježeni fork. Na taj se način može pokrenuti samo repozitorij koji navodi neka konfiguracija. Izvorni repozitorij štiti samo konfiguracija koju ovo računalo može pročitati. Ako neka slika na popisu pripada konfiguraciji na drugom računalu, ne pokrećite ovdje naredbu bez `--dry-run`: pokretanje može izbrisati tu sliku.

Pokretanje ispisuje GUID, veličinu i starost svake slike te konfiguracije koje je pročitalo. Konfiguracije na drugim računalima nisu među njima, pa na popisu može biti i slika koju koristi neka od njih.

### Uklanjanje onoga što su zadržali pushevi

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Push na drugi stroj zadržava kopiju slike na oba stroja, pa sljedeći push šalje samo razliku. `--push-bases` ispisuje te kopije i ne uklanja ništa drugo. Uklanja se samo kopija koja to sigurno jest: stroj ili neka konfiguracija ima zapis o tom pushu. Kopija koju je netko otvorio kao aplikaciju ostaje, kao i sve u što pokretanje nije sigurno. Najprije ispisuje koliko se prostora oslobađa i pita. Sljedeći push tih aplikacija jednom šalje cijelu sliku. AI i pokretanje u web-konzoli dobivaju samo popis. Izbrisani repozitorij odnosi svoje kopije s oba stroja i kaže koje je neki stroj zadržao. Njih kasnije uklanja `--push-bases`.

## Čišćenje konfiguracije

`rdc config prune` radi samo s lokalnom konfiguracijskom datotekom, bez SSH-a. Čisti tri skupine:

1. **Unose predmemorije certifikata** čiji repozitorij, stroj ili GUID više nisu u konfiguraciji.
2. **Istekle arhivirane repozitorije**, izbrisane prije više od 90 dana, kada drugi unos u konfiguraciji ima isti ključ diska. Unos koji sadrži jedinu kopiju ključa diska ostaje, koliko god bio star, a naredba ga imenuje. Mlađi unosi prikazuju se s brojem preostalih dana.
3. **Viseće reference**: stroj vezan uz strategiju koja više ne postoji i filtre strategija koji navode repozitorij koji više ne postoji. Repozitorij na popisu `--include` strategije sigurnosnog kopiranja uklanja se s popisa samo ako je izbrisan ili nakon pitanja, jer bi preimenovana aplikacija ostala bez sigurnosne kopije. Kad je njezin novi naziv siguran, popis ga preuzima. Posljednji naziv na popisu uvijek ostaje jer prazan popis znači sve izvornike.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Zastavica | Učinak |
|------|--------|
| `--purge-archived` | Briše sve arhivirane repozitorije s ključem diska, bez obzira na starost. Sigurnosne kopije tih repozitorija tada se više ne mogu otvoriti. Naredba ispisuje svaki od njih, označava jedine kopije ključa i traži od osobe da upiše broj unosa. Agenti se odbijaju |
| `--orphan-repos` | Premješta u arhivu unose repozitorija koji nisu ni na jednom stroju. Svaki zadržava svoj ključ diska i tajne repozitorija. AI agent to radi samo uz odobrenje osobe. Najprije pokrenite `rdc config reconcile` |
| `--gone-machine-repos` | Arhivira unose smještene na stroj koji više nije u konfiguraciji. Odabire samo ovu skupinu |

Aktivni resursi, vjerodajnice, blok korisničkog računa i poznati poslužitelji (known hosts) nikad se ne diraju.

## Sigurnost

- **Više konfiguracija.** Obje zastavice čitaju svaku konfiguracijsku datoteku na računalu, pa repozitorij iz `production.json` preživi čišćenje prema `staging.json`. Uz zastarjelu konfiguraciju ta zaštita ne vrijedi.
- **Arhivirani unosi.** Repozitorij uklonjen s `--archive-config` može se obnoviti naredbom `rdc repo admin archive restore <guid>`. Nakon 90 dana obje naredbe za čišćenje brišu unos, osim ako sadrži jedinu kopiju svojeg ključa diska. Takav unos nestaje samo kada ga osoba trajno izbriše naredbom `rdc repo admin archive purge <guid>`.
- **Razdoblje odgode za slike.** Obje zastavice ostavljaju sliku arhiviranog repozitorija na stroju na kojem je izbrisan 7 dana, osim ako se zada `--force`. `--grace-days` ima prednost pred `defaults.pruneGraceDays`, a ta postavka pred vrijednošću 7. Zadanu vrijednost postavite naredbom `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Time se ne skraćuje razdoblje od 90 dana. Kad se satovi računala i stroja razlikuju, vrijedi ranije vrijeme.
- **Cijeli strojevi i spremišta podataka.** `rdc machine deprovision` i `rdc datastore delete` odbijaju se dok se unutra nalazi slika koju trenutačna konfiguracija ne navodi, dok se ondje još čuva izbrisana aplikacija ili kad se slike ne mogu ispisati. `--force` to ne mijenja. Stroj koji više ne postoji ili više ne odgovara uklanja se iz konfiguracije naredbom `rdc machine remove`, koja ništa ne uništava.

## Povezano

- [Čuvanje i pohrana](/hr/docs/backup-restore-retention)
- [Repozitoriji](/hr/docs/repositories)
- [Preuzimanje sigurnosne kopije](/hr/docs/backup-download)
