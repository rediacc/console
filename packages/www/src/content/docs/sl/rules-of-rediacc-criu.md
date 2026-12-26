---
title: "Pravila za selitev v živo"
description: "Kaj rdc v tej različici naredi z možnostma --checkpoint in --skip-checkpoint ter kaj je možnost --checkpoint doslej potrebovala."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: sl
sourceHash: "9bf150bef905c00f"
---

# Pravila za selitev v živo

> Možnost `--checkpoint` v tej različici ni sprejeta. Aplikacija se zažene s svojega diska. Ta stran opisuje, kaj se morda vrne v kateri od poznejših različic.

| Ukaz | Učinek |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | V tej različici zavrnjeno. Aplikacija se zažene s svojega diska. |
| `rdc repo push <repo> --to <machine> --checkpoint` | V tej različici zavrnjeno. Aplikacija se zažene s svojega diska. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | V tej različici zavrnjeno. Aplikacija se zažene s svojega diska. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | V tej različici zavrnjeno. Aplikacija se zažene s svojega diska. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | V tej različici zavrnjeno. Aplikacija se zažene s svojega diska. |
| `rdc repo up <repo> --skip-checkpoint` | V tej različici nima učinka: aplikacija se vedno zažene s svojega diska. |

## V poznejši različici

Možnost se morda vrne v kateri od poznejših različic. To je doslej potrebovala.

Kontrolne točke in obnovitev (CRIU) shranijo stanje pomnilnika delujočih vsebnikov, da nadaljujejo tam, kjer so se ustavili, na istem ali na drugem stroju. Funkcijo vklopite za vsak vsebnik posebej, aplikacije pa morajo prenesti ponastavitve povezav, ki jih povzroči obnovitev.

### Vklop z oznako

Vsakemu vsebniku, katerega stanje procesov želite ohraniti, dodajte `rediacc.checkpoint=true`. Vsebniki brez oznake, na primer podatkovne zbirke in predpomnilniki, se zaženejo na novo in se obnovijo z lastnimi mehanizmi (dnevnik vnaprejšnjega zapisovanja ali datoteka, v katero se samo dodaja). CRIU namesti `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Zmožnosti za CRIU ne nastavljajte ročno. `renet compose` doda najmanj, kar označeni vsebnik potrebuje: majhen nabor dodatnih zmožnosti, brez omejitev AppArmor in uporabniški imenski prostor gostitelja. Vsebniki brez oznake ohranijo strožjo privzeto zaščito. Privzeti profil seccomp orodja Docker ostane v veljavi.

### Postopki s kontrolnimi točkami

`repo up` podatke kontrolne točke samodejno obnovi, kadar obstajajo. Slika pomnilnika se obnovi samo, če se od njenega zajema na disku ni nič izvajalo. Sicer se aplikacija zažene s svojega diska in rdc to sporoči. Obnovitev upošteva `depends_on` iz compose: najprej se zaženejo podatkovne zbirke in počaka, da prestanejo preverjanje stanja, nato se obnovijo označeni vsebniki aplikacij.

Obnovljeni procesi, ki imajo naslove izvirnika, namesto tega dosežejo storitve samega forka, zato uporabljajo podatke forka in nikoli podatkov izvirnika.

### Pišite aplikacije, ki preživijo obnovitev

- **Povezave TCP so po obnovitvi zastarele.** Noben podprt postopek ne ohrani vzpostavljenih povezav, zato mora vsaka trajna povezava (bazeni povezav s podatkovno zbirko, websocketi, čakalne vrste) obravnavati `ECONNRESET` in se znova povezati.
- Uporabljajte knjižnice za bazene povezav, ki se samodejno znova povežejo.
- Dodajte varnostno mrežo za napake zastarelih vtičnic, ki jih sprožijo notranji deli knjižnic, na primer obravnavo `uncaughtException` v Node.js.
- Pravil ponovnega zagona ne spreminjajte. Upravljajo se samodejno.
- Z drugimi storitvami se povezujte po imenu storitve, ne po imenih DNS, ki jih določi Docker.

[Predloga heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) je referenčna izvedba.

### Omejitve kontrolnih točk in obnovitve

Kontrolne točke imajo te omejitve:

- **Jedro.** Linux 6.1 ali novejši na obeh strojih.
- **Gostiteljsko omrežje.** Za vsebnike s prilagojenimi omrežnimi nastavitvami kontrolne točke ni mogoče narediti.
- **Pomnilnik.** Kontrolna točka je velika toliko kot rezidenčni pomnilnik procesa. Proces, ki predpomni 4 GB, ustvari kontrolno točko s 4 GB.
- **Fork v živo na istem stroju.** `rdc repo fork <name> --tag <tag> --checkpoint`, ki mu sledi `rdc repo up`, deluje, medtem ko izvirnik teče. Obnovljeni procesi so preusmerjeni z naslovov izvirnika na lastne naslove forka, prva ponovna uporaba obnovljene povezave TCP pa še vedno ne uspe.

## Povezane strani

- [Pravila Rediacc](/sl/docs/rules-of-rediacc)
- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Repozitoriji](/sl/docs/repositories)
- [Vadnica o selitvi v živo](/sl/docs/tutorial-live-migration)
