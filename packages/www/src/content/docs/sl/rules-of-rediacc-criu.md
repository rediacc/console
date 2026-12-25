---
title: "Pravila za selitev v živo"
description: "Označite vsebnike za kontrolne točke in obnovitev ter napišite aplikacije, ki obnovitev preživijo."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: sl
sourceHash: "2ad4f41271fe5115"
---

# Pravila za selitev v živo

Kontrolne točke in obnovitev (CRIU) shranijo stanje pomnilnika delujočih vsebnikov, da nadaljujejo tam, kjer so se ustavili, na istem ali na drugem stroju. Funkcijo vklopite za vsak vsebnik posebej, aplikacije pa morajo prenesti ponastavitve povezav, ki jih povzroči obnovitev.

## Vklop z oznako

Vsakemu vsebniku, katerega stanje procesov želite ohraniti, dodajte `rediacc.checkpoint=true`. Vsebniki brez oznake, na primer podatkovne zbirke in predpomnilniki, se zaženejo na novo in se obnovijo z lastnimi mehanizmi (dnevnik vnaprejšnjega zapisovanja ali datoteka, v katero se samo dodaja). CRIU namesti `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Zmožnosti za CRIU ne nastavljajte ročno. `renet compose` doda najmanj, kar označeni vsebnik potrebuje: majhen nabor dodatnih zmožnosti, brez omejitev AppArmor in uporabniški imenski prostor gostitelja. Vsebniki brez oznake ohranijo strožjo privzeto zaščito. Privzeti profil seccomp orodja Docker ostane v veljavi.

## Postopki s kontrolnimi točkami

| Ukaz | Učinek |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Pred ustavitvijo shrani stanje procesov. Naslednji `repo up` ga obnovi. To je glavni postopek na istem stroju. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Zajame pomnilnik in stanje diska označenih vsebnikov ter prenese nosilec. Obnovite na cilju. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Klonira stanje delujočega izvirnika v fork. `repo up` forka ga obnovi, medtem ko izvirnik teče naprej. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Preseli repozitorij s stanjem procesov. |
| `rdc repo up <repo> --skip-checkpoint` | Prezre shranjeno stanje in zažene na novo. |

`repo up` podatke kontrolne točke samodejno obnovi, kadar obstajajo. Obnovitev upošteva `depends_on` iz compose: najprej se zaženejo podatkovne zbirke in počaka, da prestanejo preverjanje stanja, nato se obnovijo označeni vsebniki aplikacij.

Obnovljeni procesi, ki imajo naslove izvirnika, namesto tega dosežejo storitve samega forka, zato uporabljajo podatke forka in nikoli podatkov izvirnika.

## Pišite aplikacije, ki preživijo obnovitev

- **Povezave TCP so po obnovitvi zastarele.** Noben podprt postopek ne ohrani vzpostavljenih povezav, zato mora vsaka trajna povezava (bazeni povezav s podatkovno zbirko, websocketi, čakalne vrste) obravnavati `ECONNRESET` in se znova povezati.
- Uporabljajte knjižnice za bazene povezav, ki se samodejno znova povežejo.
- Dodajte varnostno mrežo za napake zastarelih vtičnic, ki jih sprožijo notranji deli knjižnic, na primer obravnavo `uncaughtException` v Node.js.
- Pravil ponovnega zagona ne spreminjajte. Upravljajo se samodejno.
- Z drugimi storitvami se povezujte po imenu storitve, ne po imenih DNS, ki jih določi Docker.

[Predloga heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) je referenčna izvedba.

## Povezane strani

- [Pravila Rediacc](/sl/docs/rules-of-rediacc)
- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Repozitoriji](/sl/docs/repositories)
- [Vadnica o selitvi v živo](/sl/docs/tutorial-live-migration)
