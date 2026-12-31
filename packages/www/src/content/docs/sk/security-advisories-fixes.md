---
title: "Bezpečnostné upozornenia: kontroly a opravy"
description: "Kontrola ohrozenia a stratégie opravy, ktoré agent ponúka pre zasiahnutý repozitár, čo každá robí s údajmi a aké otázky padnú pred skúšobným forkom."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: sk
sourceHash: "3d13867263b71051"
---

# Bezpečnostné upozornenia: kontroly a opravy

Kontrola ohrozenia povie, či sa upozornenie repozitára týka. Nižšie uvedené stratégie sú opravy určené pre zasiahnutý repozitár a pri každej je uvedená strata údajov. Karta s otázkou, ktorá ich ponúka v agentovi, a schválenie opravy správcom tímu ([Bezpečnostné upozornenia](/sk/docs/security-advisories#approvals)) sú plánované a zatiaľ nezapojené: dnes sa stratégia vykonáva príkazmi `rdc`, ktoré uvádza.

## Kontrola ohrozenia

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Kontrola spustí sondu upozornenia proti kontajnerom, bez volania modelu. Najprv sa overí podpis sondy. Sonda číta verziu, hodnotu z prostredia, zhodu v konfigurácii alebo vystavenie kontajnera a používa pritom iba povolené binárne súbory. Každý kontajner dostane jeden verdikt.

| Verdikt | Význam |
|---|---|
| Ohrozený (exposed) | Zasiahnutý a dostupný |
| Zraniteľný, nedostupný (vulnerable, unreachable) | Zasiahnutý, ale nedostupný |
| Nezasiahnutý (unaffected) | Nezasiahnutý |
| Neznámy (unknown) | Nedal sa prečítať; nikdy sa nepovažuje za bezpečný |

Ak sa niektorý repozitár nedal prečítať, príkaz skončí s kódom `1`.

## Stratégie

| Stratégia | Čo sa stane | Strata údajov |
|---|---|---|
| Nácvik na forku, potom oprava na mieste | Oprava sa najprv spustí na forku, potom po snímke na repozitári. Odporúčané | Pri úspechu žiadna. Pri návrate sa stratia neskoršie zápisy |
| Na mieste so snímkou | Snímka, oprava, overenie. Na aktualizácie v rámci patch verzie | Pri návrate sa stratia neskoršie zápisy |
| Oprava na forku, potom promote | Fork sa povýši a staré údaje zostanú ako záložný fork | Zápisy medzi vytvorením forku a promote |
| Promote so zmrazením zápisov | Zápisy sa zmrazia, posledný fork sa opraví a povýši, potom sa zápisy obnovia | Žiadna. Výpadok trvá ako zmrazenie |
| Promote s dorovnaním zmien | Zmeny od vytvorenia forku sa pred promote zlúčia | Možná, pretože zlúčenie pracuje so súbormi. Nie je pre repozitáre s databázovými zväzkami; zatiaľ to nič nevynucuje |
| Blue-green prepnutím trasy | Prevádzka sa prepne na opravený fork a dá sa hneď prepnúť späť | Zápisy, ktoré fork nevidel |
| Canary | Na opravený obraz ide najprv vážený podiel prevádzky. Iba pre repozitáre v klastri | Žiadna |
| Najprv záloha | Zálohovať, opraviť na mieste, pri zlyhaní obnoviť | Pri obnovení sa stratia neskoršie zápisy |
| Zmiernenie bez aktualizácie | Zmena konfigurácie odstráni spúšťač | Dostupnosť, nie údaje |
| Preskočiť, odložiť alebo prijať riziko | Stav prípadu sa zmení s uvedením dôvodu | Žiadna |

## Pred skúšobným forkom

Plánované: agent sa pred skúšobným forkom opýta dve otázky, pričom odporučí najužšiu možnosť, a v chate zobrazí svoj prompt na opravu iba na čítanie ako „Prompt od Rediacc, revízia N“. Dovtedy sa obe nastavenia robia ručne:

1. **Odchádzajúca sieťová prevádzka** forku: nový fork dostane `registry`, takže samotný fork sa nedostane k ničomu vonku a iba jeho démon Docker sťahuje obrazy. Samotný fork aj tak môže prekladať mená cez menné servery svojho stroja; `none` ukončí aj to. Príkaz `rdc repo policy set <fork> --egress` nastaví `none`, `registry`, `open` alebo zoznam hostiteľov (fork sa dostane k uvedeným hostiteľom), pozrite si [Odchádzajúca prevádzka forku](/sk/docs/repositories-limits#fork-egress).
2. **Pripojenie údajov**: `rdc repo fork --read-only` spustí kontajnery forku nad pohľadom na jeho údaje, ktorý je iba na čítanie.

## Výber stratégie

- Ak repozitár obsahuje údaje, ktoré sa nedajú znova vytvoriť, uprednostnite nácvik.
- Ak sa nesmie stratiť žiadny zápis a krátky výpadok je prijateľný, použite zmrazenie zápisov.
- Ak opravená verzia ešte neexistuje, použite zmiernenie.

## Súvisiace

- [Bezpečnostné upozornenia](/sk/docs/security-advisories)
- [Forky](/sk/docs/repositories)
- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
