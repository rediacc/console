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
sourceHash: "0d7c86a79b40bf93"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Varukoopia hetktõmmised

Hetktõmmis on hoidla täielik krüpteeritud ajahetke koopia. Andmeid, mis varukoopiahoidlas juba on, ei laadita kunagi teist korda üles. Allolevad omadused tulenevad sellest.

## Omadused

- **Maksma läheb ainult muudatus.** Esimene käivitus laeb üles kõik kirjutatud andmed. Hilisemad käivitused laadivad üles ainult andmed, mis on muutunud ja mida hoidla veel ei sisalda.
- **Identsed andmed salvestatakse ühe korra.** Hetktõmmised jagavad oma muutmata andmeid, nagu ka hoidla ja selle [hargnemised](/et/docs/tutorial-forking).
- **Taastamine ei aeglustu vanusega.** Iga hetktõmmis taastub otse, ilma juurdekasvude ahelat läbi mängimata. Ruum, kuhu pole kunagi kirjutatud, jääb tühjaks, seega võtab taastamine ainult nii palju ketast, kui andmed vajavad.
- **Iga hetktõmmis on iseseisev.** Täielikku varukoopiat ei pea hoidma ja katkine juurdekasv ei muuda hilisemaid kehtetuks.
- **Kontroll võrdleb iga salvestatud osa selle kontrollsummaga.** Vaata [Kontrollimine ja parandamine](/et/docs/backup-restore-verify).
- **Katkenud käivitus jätkub.** Juba kohale jõudnud andmeid ei saadeta uuesti.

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
| `--accept-identity-change` | Võta tõmmis uueks alusjooneks pärast seda, kui hoidla krüpteerimisidentiteet muutub või hoidla kahaneb. Ajastatud käivitus ei kanna seda kunagi |
| `--bwlimit <rate>` | Üleslaadimise ülempiir, vaikimisi piiramatu |
| `--read-bwlimit <rate>` | Tõmmise kettalt lugemise ülempiir (vaikimisi `50M`, `0` = piiramatu) |
| `--parallelism <n>` | Korraga üleslaaditavad tükid (vaikimisi 4) |
| `--hash-parallelism <n>` | Räsimise töölised (vaikimisi 1, `0` = üks protsessori kohta, kuni 16) |
| `--cpu-limit <percent>` | Protsessori lagi, 1-100 (vaikimisi 50) |

## Maksumus

Kvoot loeb füüsilisi unikaalseid salvestatud baite pärast dedubleerimist, seega maksab kolmkümmend aeglaselt muutuva hoidla hetktõmmist peaaegu ühe. `rdc backup usage` näitab salvestatud baite kvoodi vastu. Pakettide mahud on [hinnalehel](/et/pricing). Masinal, millel on tasuta litsents, hostitud varukoopiat pole ja varukoopia käsud lükkavad selle tagasi uuendamisteatega.

## Mida hetktõmmis ei luba

- **Üks hoidla korraga.** Kahte sõltuvat hoidlat ei jäädvustata koordineeritud paarina.
- **Mitte pidev replikatsioon.** Kirjutused pärast viimast hetktõmmist võivad kaduda.
- **Mitte sertifitseeritud WORM.** Lahtrid kirjutatakse ainult loomisega, masina luba ei saa kustutada ja kustutamine toimub serveripoolselt säilituse all. See takistab kompromiteeritud masinal oma varukoopiaid hävitamast, kuid see pole vastavussertifikaat.

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Varunduse sihtkohad](/et/docs/backup-destinations)
- [Säilitus ja salvestus](/et/docs/backup-restore-retention)
