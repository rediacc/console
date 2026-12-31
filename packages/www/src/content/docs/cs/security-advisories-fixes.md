---
title: "Bezpečnostní upozornění: kontroly a opravy"
description: "Kontrola ohrožení a strategie oprav, které agent nabízí pro dotčený repozitář, co která dělá s daty a otázky kladené před zkušebním forkem."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: cs
sourceHash: "3d13867263b71051"
---

# Bezpečnostní upozornění: kontroly a opravy

Kontrola ohrožení říká, zda je repozitář dotčený. Níže uvedené strategie jsou opravy definované pro dotčený repozitář a u každé je uvedena ztráta dat. Karta s otázkou, která je nabízí v agentovi, a schválení opravy správcem týmu ([Bezpečnostní upozornění](/cs/docs/security-advisories#approvals)) jsou plánované a zatím nejsou zapojené: dnes se strategie provádí příkazy `rdc`, které jmenuje.

## Kontrola ohrožení

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Kontrola spustí sondu z upozornění proti kontejnerům, bez volání modelu. Sonda čte verzi, hodnotu prostředí, shodu v konfiguraci nebo vystavení kontejneru, používá jen povolené binární soubory a nejprve se ověří její podpis. Každý kontejner dostane jeden verdikt.

| Verdikt | Význam |
|---|---|
| Exposed | Dotčený a dosažitelný |
| Vulnerable, unreachable | Dotčený, ale nedosažitelný |
| Unaffected | Nedotčený |
| Unknown | Nepodařilo se ho přečíst; nikdy se nepovažuje za bezpečný |

Příkaz skončí s kódem `1`, když se některý repozitář nepodařilo přečíst.

## Strategie

| Strategie | Co se stane | Ztráta dat |
|---|---|---|
| Vyzkoušet na forku, pak použít na místě | Oprava se spustí nejprve na forku, potom po snímku na repozitáři. Doporučeno | Při úspěchu žádná. Návrat ke snímku ztratí pozdější zápisy |
| Na místě se snímkem | Snímek, použití opravy, ověření. Pro aktualizace na úrovni záplat | Návrat ke snímku ztratí pozdější zápisy |
| Opravit na forku a povýšit ho | Fork se povýší a stará data zůstanou jako záložní fork | Zápisy mezi vytvořením forku a povýšením |
| Povýšení se zmrazením zápisů | Zápisy se zmrazí, opraví a povýší se poslední fork a zápisy se obnoví | Žádná. Odstávka odpovídá době zmrazení |
| Povýšení s doháněním změn | Změny od vytvoření forku se před povýšením sloučí | Možná, protože slučování pracuje se soubory. Není pro repozitáře se svazky databází; zatím to nic nevynucuje |
| Blue-green přepnutím trasy | Provoz se přepne na opravený fork a lze ho okamžitě přepnout zpět | Zápisy, které fork neviděl |
| Canary | Na opravený obraz jde nejprve váhovaný podíl provozu. Jen pro repozitáře v clusteru | Žádná |
| Nejprve zálohovat | Zálohovat, použít na místě, při selhání obnovit | Obnovení ztratí pozdější zápisy |
| Zmírnit bez aktualizace | Změna konfigurace odstraní spouštěč | Dostupnost, ne data |
| Přeskočit, odložit nebo přijmout riziko | Stav případu se změní s uvedením důvodu | Žádná |

## Před zkušebním forkem

Plánováno: agent před zkušebním forkem položí dvě otázky, doporučí nejužší volbu a v chatu zobrazí svůj prompt k opravě jen pro čtení jako „Prompt from Rediacc, revision N“. Do té doby se obojí nastavuje ručně:

1. **Odchozí síťový provoz** forku: nový fork dostane `registry`, takže sám fork se nedostane nikam ven a jen jeho Docker démon stahuje obrazy. Sám fork i tak může překládat jména přes jmenné servery svého stroje; `none` ukončí i to. `rdc repo policy set <fork> --egress` nastaví `none`, `registry`, `open` nebo seznam hostitelů (fork dosáhne na uvedené hostitele), viz [Odchozí provoz forku](/cs/docs/repositories-limits#fork-egress).
2. **Připojení dat**: `rdc repo fork --read-only` spustí kontejnery forku nad pohledem na jeho data jen pro čtení.

## Jak vybírat

- Pokud repozitář obsahuje data, která nelze znovu vytvořit, dejte přednost vyzkoušení na forku.
- Pokud se nesmí ztratit žádný zápis a krátká odstávka je přijatelná, použijte zmrazení zápisů.
- Zmírnění použijte, když ještě neexistuje opravená verze.

## Související

- [Bezpečnostní upozornění](/cs/docs/security-advisories)
- [Forky](/cs/docs/repositories)
- [Zálohování a obnova](/cs/docs/backup-restore)
