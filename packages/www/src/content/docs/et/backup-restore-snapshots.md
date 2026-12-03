---
title: "Varukoopia hetktõmmised"
description: "Kuidas tükksalvestuse hetktõmmised töötavad, mis need kvoodist maksavad ja mida need ei luba."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: et
sourceHash: "e2e803f75db38526"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Varukoopia hetktõmmised

Hetktõmmis lõikab hoidla tõmmise fikseeritud suurusega lahtriteks. Iga lahter on kas auk, mis tähendab, et sinna pole kunagi midagi kirjutatud, või salvestatud võtme all, milleks on selle krüptotekstist SHA-256. Allolevad omadused tulenevad sellest.

## Omadused

- **Maksma läheb ainult muudatus.** Esimene käivitus laeb üles iga kirjutatud lahtri. Hilisemad käivitused loevad ainult muutunud ulatusi ja laadivad üles lahtrid, mida hoidla ei sisalda.
- **Identsed andmed salvestatakse ühe korra.** Hetktõmmised, mis jagavad lahtrit, jagavad objekti, nagu ka hoidla ja selle [hargnemised](/et/docs/tutorial-forking).
- **Taastamine ei aeglustu vanusega.** Hetktõmmis lahendub täielikuks lahtriloendiks, mis tuuakse otse. Augud jäävad aukudeks, seega hõre tõmmis taastub hõredana.
- **Iga hetktõmmis on iseseisev.** Täielikku varukoopiat ei pea hoidma ja katkine juurdekasv ei muuda hilisemaid kehtetuks.
- **Kontroll on uuesti räsimine.** Vaata [Kontrollimine ja parandamine](/et/docs/backup-restore-verify).
- **Katkenud käivitus jätkub.** Juba kohale jõudnud lahtreid ei saadeta uuesti.

## Käsud

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Valik | Mõju |
|--------|--------|
| `--dry-run` | Ainult plaan. Vajab siiski litsentsi ja kontoserverit |
| `--cold` | Peata konteinerid külmutuse ümber. Vaata [Külmad hetktõmmised](/et/docs/backup-restore-cold). Ei kombineeru valikuga `--dry-run` |
| `--reseed` | Ära usalda kohalikku ankrut ja lae üles kogu inventar. Maksustab kvooti uuesti |
| `--accept-identity-change` | Võta tõmmis uueks alusjooneks pärast LUKS-i identiteedi muutust või kahanemist. Ajastatud käivitus ei kanna seda kunagi |
| `--bwlimit <rate>` | Üleslaadimise ülempiir, vaikimisi piiramatu |
| `--read-bwlimit <rate>` | Tõmmise kettalt lugemise ülempiir (vaikimisi `50M`, `0` = piiramatu) |
| `--parallelism <n>` | Korraga üleslaaditavad tükid (vaikimisi 4) |
| `--hash-parallelism <n>` | Räsimise töölised (vaikimisi 1, `0` = üks protsessori kohta, kuni 16) |
| `--cpu-limit <percent>` | Protsessori lagi, 1-100 (vaikimisi 50) |

## Maksumus

Kvoot loeb füüsilisi unikaalseid salvestatud baite pärast dedubleerimist, seega maksab kolmkümmend aeglaselt muutuva hoidla hetktõmmist peaaegu ühe. `rdc backup usage` näitab salvestatud baite kvoodi vastu. Plaanide mahud on [hinnalehel](/et/pricing). Masinal, millel on tasuta litsents, hostitud varukoopiat pole ja varukoopia käsud lükkavad selle tagasi uuendamisteatega.

## Mida hetktõmmis ei luba

- **Üks hoidla korraga.** Kahte sõltuvat hoidlat ei jäädvustata koordineeritud paarina.
- **Mitte pidev replikatsioon.** Kirjutused pärast viimast hetktõmmist võivad kaduda.
- **Mitte sertifitseeritud WORM.** Lahtrid kirjutatakse ainult loomisega, masina luba ei saa kustutada ja kustutamine toimub serveripoolselt säilituse all. See takistab kompromiteeritud masinal oma varukoopiaid hävitamast, kuid see pole vastavussertifikaat.

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Varukoopia sihtkohad](/et/docs/backup-destinations)
- [Säilitus ja salvestus](/et/docs/backup-restore-retention)
