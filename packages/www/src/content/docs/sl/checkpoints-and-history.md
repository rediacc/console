---
title: "Kontrolne točke in zgodovina"
description: "Kaj shrani kontrolna točka, kako brati zgodovino in spremembe, kako se vrniti na novi kopiji in koliko stane posamezna kontrolna točka v vašem paketu."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: sl
sourceHash: "895d77c23b59d58b"
---

# Kontrolne točke in zgodovina

**Kontrolna točka** je shranjeno stanje celotnega repozitorija: aplikacije, njene podatkovne zbirke in njenih datotek skupaj. `rdc repo commit` jo naredi v trenutku pri katerikoli velikosti repozitorija, ker si kontrolna točka z delovno kopijo deli vse nespremenjene podatke. Kontrolne točke dajo operaterju ali agentu UI, ki dela zanj, zgodovino za branje, vpogled v spremembe in varno pot nazaj.

## Kaj je kontrolna točka

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Delovna kopija mora biti priklopljena in lahko teče. Kontrolna točka zabeleži sporočilo, avtorja, čas in svojo nadrejeno kontrolno točko, tako da kontrolne točke tvorijo zgodovino. Delovna kopija deluje naprej nespremenjena. Ukaz izpiše GUID kontrolne točke in v lokalno konfiguracijo zapiše, kje je shranjena.

Kontrolna točka je samo za branje. Ni je mogoče priklopiti ali zagnati in pozneje je nič ne more spremeniti, zato je zanesljiva točka za vrnitev. Če jo želite zagnati ali urejati, jo prevzemite v novo kopijo (glejte [Vrnitev nazaj](#go-back)).

## Skladna kot po izpadu

Kontrolna točka delujoče aplikacije je skladna kot po izpadu: vsebuje to, kar bi nenaden izpad električnega napajanja pustil na disku. Podatkovne zbirke z dnevnikom transakcij ali dnevnikom s predhodnim zapisom (PostgreSQL, MySQL, SQLite in večina drugih) se iz takega stanja ob naslednjem zagonu obnovijo, tako kot po izpadu napajanja. Zapisov, ki so še v pomnilniku aplikacije, v kontrolni točki ni. Če želite popolnoma mirno stanje, aplikacijo ustavite z `rdc repo down`, preden naredite kontrolno točko.

## Branje zgodovine

```bash
rdc repo log my-app:work
```

`log` našteje kontrolne točke za delovno kopijo, najnovejše najprej, s sporočilom, avtorjem in časom. Bere samo zapise zgodovine, zato ničesar ne odklene in ostane hiter ne glede na število kontrolnih točk.

## Kaj se je spremenilo

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` našteje datoteke, ki so bile med dvema povezanima stanjema dodane, spremenjene, izbrisane ali preimenovane, na primer med kontrolno točko in delovno kopijo ali med dvema kontrolnima točkama. Deluje, ne da bi bral podatke repozitorija, zato je njegova zahtevnost odvisna od obsega spremembe in ne od velikosti repozitorija. `--content <path>` prikaže razlike po vrsticah za eno besedilno datoteko. Vse možnosti opisuje stran [rdc repo diff](/sl/docs/repo-diff).

## Vrnitev nazaj

Vrnitev nazaj nikoli ničesar ne prepiše. `checkout` kopira kontrolno točko v **novo** kopijo, v katero je mogoče pisati, delovna kopija in vse kontrolne točke pa ostanejo, kakršne so bile:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Prvi argument je ime veje na delovni kopiji (glejte [Imena vej](#branch-names)) ali, brez `--from`, celoten GUID kontrolne točke, kot ga izpišeta `rdc repo commit` in `rdc repo log`. V obliki `<guid>@<machine>` navede tudi stroj, na katerem je kontrolna točka. Zaženite novo kopijo, jo preverite in jo obdržite ali izbrišite. Ko naj nadomesti produkcijo, jo `rdc repo promote my-app:rollback-test` spremeni v produkcijski repozitorij. Promote je uničujoč, ker nadomesti vsebino produkcije, zato spremeni glavni repozitorij in vedno zahteva odobritev, to je dotik ključa za dostop, kadar je konfiguracija v [shrambi konfiguracij](/sl/docs/config-storage).

## Združevanje

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Združevanje je namenoma grobo. Brez `--resolve` cilj prevzame celotno izvorno stanje. Z `--resolve ours` ali `--resolve theirs` datoteke, spremenjene na eni strani, pridejo s te strani, datoteke, spremenjene na obeh straneh, pa se v celoti vzamejo s strani, ki jo navaja zastavica. Združevanja po vrsticah in oznak sporov ni. Glejte [Združevanje in čiščenje](/sl/docs/repo-branching-merge).

## Čiščenje

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nič se ne odstrani samodejno: politike hrambe ni. Kontrolna točka zasede disk samo za podatke, ki so se spremenili po njej, vendar se to sešteva, zato poraba shrambe raste z vsako kontrolno točko, dokler ne zaženete `gc`. `gc` izbriše kontrolne točke, ki jih ne doseže nobeno ime veje in noben `HEAD`, in to samo z `--apply`. Tega, kar je nadomestil promote, to je vnosov z oznako `pre-promote-`, se ne dotakne.

## Imena vej

```bash
rdc repo branch my-app:work --branch before-migration
```

Ime veje kaže na zadnjo kontrolno točko delovne kopije, zato ga lahko `checkout` uporabi namesto GUID. Imena vej, `HEAD` in zapis preteklih položajev so v lokalni konfiguraciji CLI in ne na stroju, enako kot git ločuje objekte in reference. Pošiljanje kontrolne točke na drug stroj prenese kontrolno točko, ne pa imen njenih vej.

## Za agente UI

[Strežnik MCP](/sl/docs/ai-agents-mcp) ponuja iste operacije kot orodja: `repo_commit`, `repo_log`, `repo_diff` in `repo_checkout`. Agent lahko pred tveganim korakom naredi kontrolno točko, prebere, kaj je njegovo delo spremenilo, in začne znova s kontrolne točke na novi kopiji, ne da bi se dotaknil produkcije. Spreminjanje produkcijskega repozitorija ostane zavrnjeno, razen če ga izrecno omogoči človek; glejte [Varnost agentov UI](/sl/docs/ai-agents-safety).

## Koliko stane kontrolna točka

Vsaka kontrolna točka je nov repozitorij z lastno licenco, enako velja za vsak prevzem (checkout).

- **Z uporabniškim računom** (brezplačni račun ali plačljivi paket) vsaka kontrolna točka in vsak prevzem porabita eno postavitev na strežniku iz mesečne kvote paketa. Število postavitev na mesec navajajo [omejitve paketov](/sl/docs/subscription-licensing). Ena kontrolna točka porabi natanko eno postavitev, poznejše podaljšanje njene licence pa nobene.
- **Kontrolne točke se ne štejejo v omejitev repozitorijev.** Omejitev šteje samo izvirne repozitorije, zato zaradi dolge zgodovine paket te omejitve nikoli ne preseže.
- **Brez uporabniškega računa** (brezplačna licenca) vsaka kontrolna točka in vsak prevzem porabita eno od 3 brezplačnih licenc, ki jih ima lahko stroj hkrati; vsaka velja 48 ur.

Več kontrolnih točk je eden od razlogov za prehod na plačljivi paket: večja kvota postavitev pokrije pogoste kontrolne točke, na primer eno pred vsakim zagonom agenta.

**Povezane strani:** [Vejanje kot v Git](/sl/docs/repo-branching), [rdc repo diff](/sl/docs/repo-diff), [Vadnica o vejanju](/sl/docs/tutorial-branching), [Varnost agentov UI](/sl/docs/ai-agents-safety).
