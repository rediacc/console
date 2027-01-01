---
title: "Selitev repozitorija"
description: "Preselite repozitorij na drug stroj s kratkim nedelovanjem in počistite ostanke po neuspelih operacijah."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: sl
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Selitev repozitorija

`rdc repo migrate` preseli repozitorij z enega stroja na drugega. Prva kopija nastane, medtem ko aplikacija teče. Nato se aplikacija ustavi, sledijo vmesne spremembe in aplikacija se zažene na novem stroju. Nedelovanje zajema ustavitev aplikacije, to zadnje kopiranje in zagon na novem stroju ter običajno traja od nekaj sekund do nekaj minut.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Kako poteka selitev

1. **Predhodno kopiranje.** Podatki se prenašajo, medtem ko repozitorij še teče na izvoru.
2. **Preklop.** Repozitorij se na izvoru ustavi, zadnji prehod sinhronizira preostale spremembe in repozitorij se zažene na cilju.
3. **Preusmeritev.** Usmerjanje se preklopi na novi stroj in DNS se posodobi, razen če podate `--skip-dns`.

Aplikacija se preseli skupaj s svojimi forki. Najprej se kopirajo vsi, medtem ko tečejo. Nato se vsak posebej ustavi, preseli in zažene, najprej aplikacija. Če je disk šifriran in konfiguracija zanj nima gesla, se geslo zahteva, preden se karkoli kopira.

Oba stroja potrebujeta različico Rediacc, ki pozna to selitev. Če ima eden od njiju starejšo različico, se nič ne kopira in ukaz navede stroj, ki ga je treba posodobiti: `rdc machine setup <machine>`.

## Stari disk

Stari stroj hrani disk vsake aplikacije še najmanj 7 dni po njenem zagonu na novem stroju. Disk ostane dlje, kadar je stari stroj vmes izklopljen, ker štejejo samo ure, ko deluje. Z njega se nič ne zažene. `rdc repo deleted list` ga prikaže skupaj z iztekom njegove hrambe. Z `--keep-source` ostane, dokler ga oseba ne izbriše pri terminalu: `rdc repo delete my-app@server-1 --now`.

Če želite aplikacijo preseliti nazaj z vsem, kar je bilo zapisano od takrat, uporabite isti ukaz v obratni smeri. To je mogoče takoj. Dokler stari disk obstaja, se prenesejo samo razlike:

```bash
rdc repo migrate my-app --to server-1
```

Stari disk se pri tem samo bere. Iztek njegove hrambe se ne spremeni, zato ima stari stroj nato dva diska aplikacije: tistega, ki je v uporabi, in starejšega. `rdc repo deleted list` navede oba. Starejšega izbriše oseba pri terminalu z `rdc repo delete my-app@server-1 --old-disk`. Do takrat aplikacije ni mogoče izbrisati ali znova preseliti drugam.

Če želite vzeti stari disk takšen, kot je, brez tistega, kar je bilo zapisano od takrat, najprej izbrišite aplikacijo na novem stroju, da dva njena izvoda nikoli hkrati ne sprejemata novih podatkov, nato pa vrnite stari disk:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Aplikacija, ki ima forke, se pri brisanju navede s svojo oznako, tukaj `my-app:latest@server-2`.

## Ko se selitev prekine

Ukaz pove, kje so aplikacija in vsak fork: na starem stroju, na novem ali ustavljeni vmes s celotnimi podatki. Ob vsakem je ukaz, s katerim nadaljujete. Večinoma je to znova isti `rdc repo migrate`, ki vpraša oba stroja in nadaljuje tam, kjer se je selitev ustavila. `rdc repo status my-app` navede tudi selitev, ki je še odprta, z obema potema naprej: ukazom, ki jo dokonča, in ukazom, ki jo opusti.

Če želite selitev opustiti, dokler je aplikacija še na starem stroju, navedite isti cilj z `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Aplikacija ostane, kjer je, kopija, ki čaka na cilju, pa se izbriše. Ukaz tudi pove, ali aplikacija teče in kateri od njenih forkov tečejo. Prekinjena selitev pusti ustavljeno tisto, kar je bilo ustavljeno že pred njo. Takoj po prekinitvi stroj aplikacijo morda še znova zaganja: ukaz takrat prosi, da ga ponovite čez nekaj minut. Opustitev selitve, ki je že dlje, se zavrne, in navede se ukaz, ki jo dokonča. `--abandon` deluje tudi za aplikacijo, ki je bila medtem izbrisana na starem stroju. Tako selitev lahko opusti samo človek, in to le, dokler stari stroj dokazuje, da ima še vedno celoten disk.

![Selitev repozitorija v živo](/img/repo-migrate-flow.svg)

## Možnosti

| Možnost | Opis |
|---|---|
| `--to <place>` | Ciljni stroj ali gruča |
| `--provision <provider>` | Cilj najprej vzpostavi prek ponudnika v oblaku, na primer `hetzner` ali `linode` |
| `--checkpoint` | V tej različici ni sprejeta. Aplikacija se zažene s svojega diska |
| `--bwlimit <limit>` | Omejitev hitrosti prenosa, na primer `12.5M`, `12Mi` ali `100Mbps` |
| `--skip-dns` | Zapisi DNS ostanejo nespremenjeni |
| `--keep-source` | Ohrani stari disk, dokler ga oseba ne izbriše. Brez te možnosti se odstrani po najmanj 7 dneh |
| `--abandon` | Opusti prekinjeno selitev, dokler je aplikacija še na starem stroju |
| `--delta-base <guid>`, `--strategy <strategy>` | Napreden nadzor razlike ob preklopu. Glejte [prenos razlik](/sl/docs/repo-branching-delta) |

## Push ali migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operacija | Kopiranje | Selitev |
| Izvor po tem | Nespremenjen | Ustavljen, njegov disk se hrani najmanj 7 dni ali z `--keep-source`, dokler ga oseba ne izbriše |
| Nedelovanje | Brez | Kratek preklop |
| Posodobitev DNS | Ne | Da, razen z `--skip-dns` |
| Običajna raba | Varnostna kopija, klon za testno okolje | Zamenjava stroja |

## Čiščenje ostankov

Po brisanju repozitorijev ali obnovitvi po neuspelih operacijah lahko ostanejo osirotele priklopne mape in datoteke zaklepov. Najprej si jih oglejte, nato jih odstranite:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Odstranijo se samo viri brez ustrezne slike repozitorija, nepraznih priklopnih map pa se nikoli ne odstrani. Vse možnosti so na strani [Čiščenje](/sl/docs/pruning).

## Povezane strani

- [Repozitoriji](/sl/docs/repositories)
- [Vadnica o selitvi v živo](/sl/docs/tutorial-live-migration)
- [Vodnik za selitev](/sl/docs/migration)
