---
title: "Hoidla migreerimine"
description: "Tõsta hoidla lühikese seisakuga teise masinasse ja puhasta ebaõnnestunud toimingute jäägid."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: et
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Hoidla migreerimine

`rdc repo migrate` liigutab hoidla ühest masinast teise. Esimene koopia tehakse siis, kui rakendus töötab. Seejärel rakendus peatub, järgnevad vahepealsed muudatused ja rakendus käivitub uues masinas. Seisak on rakenduse sulgemine, see viimane koopia ja käivitumine uues masinas, tavaliselt mõnest sekundist mõne minutini.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Kuidas migratsioon kulgeb

1. **Eelkopeerimine.** Andmeid kantakse üle, kuni hoidla töötab allikas edasi.
2. **Ümberlülitus.** Hoidla peatub allikas, viimane läbimine sünkroonib ülejäänud muudatused ja hoidla käivitub sihtmärgis.
3. **Vahetus.** Marsruutimine osutab uuele masinale ja DNS uuendatakse, kui pole antud lippu `--skip-dns`.

Rakendus liigub koos oma hargnemistega. Kõigepealt kopeeritakse need kõik, samal ajal kui need töötavad. Seejärel igaüks peatub, liigub ja käivitub eraldi, rakendus esimesena. Kui ketas on krüpteeritud ja konfiguratsioonis pole selle parooli, küsitakse parooli enne, kui midagi kopeeritakse.

Mõlemal masinal peab olema Rediacci versioon, mis seda liigutamist tunneb. Kui ühel on vanem versioon, ei kopeerita midagi ja käsk nimetab masina, mida tuleb uuendada: `rdc machine setup <machine>`.

## Vana ketas

Vana masin hoiab iga rakenduse ketast alles vähemalt 7 päeva alates rakenduse käivitumisest uues masinas. Ketas jääb alles kauemaks, kui vana masin on vahepeal välja lülitatud, sest arvesse lähevad ainult need tunnid, mil see töötab. Sellelt ei käivitu midagi. `rdc repo deleted list` näitab seda koos ajaga, millal see kõige varem eemaldatakse. Lipuga `--keep-source` jääb see alles, kuni inimene selle terminalis kustutab: `rdc repo delete my-app@server-1 --now`.

Et liigutada rakendus tagasi koos kõigega, mis on vahepeal kirjutatud, kasuta sama käsku vastupidises suunas. See on võimalik kohe. Kuni vana ketas on alles, kantakse üle ainult erinevused:

```bash
rdc repo migrate my-app --to server-1
```

Vana ketast selleks ainult loetakse. See säilitab oma eemaldamise aja, nii et vanas masinas on siis rakendusest kaks ketast: kasutuses olev ja vanem. `rdc repo deleted list` nimetab mõlemad. Inimene kustutab vanema terminalis käsuga `rdc repo delete my-app@server-1 --old-disk`. Seni ei saa rakendust kustutada ega uuesti ära liigutada.

Et võtta vana ketas kasutusele sellisena, nagu see on, ilma vahepeal kirjutatuta, kustuta esmalt rakendus uues masinas, et selle kahte eksemplari ei kirjutataks kunagi uusi andmeid, ja too seejärel vana ketas tagasi:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Rakendust, millel on hargnemisi, nimetatakse kustutamiskäsus koos sildiga (tag), siin `my-app:latest@server-2`.

## Kui liigutamine katkeb

Käsk ütleb, kus rakendus ja iga hargnemine on: vanas masinas, uues või vahepeal peatatuna, andmed täielikud. Igaühe kõrval on käsk, millega edasi minna. Enamasti on see sama `rdc repo migrate` uuesti: see küsib mõlemalt masinalt ja jätkab sealt, kus liigutamine peatus. `rdc repo status my-app` nimetab ka veel lõpetamata liigutamise koos mõlema edasiminekuga: käsk, mis viib selle lõpule, ja käsk, mis sellest loobub.

Et loobuda liigutamisest, kuni rakendus on veel vanas masinas, nimeta sama sihtmärk koos lipuga `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Rakendus jääb sinna, kus see on, ja sihtmärgis ootav koopia kustutatakse. Käsk ütleb ka, millised rakendusest ja selle hargnemistest töötavad. Katkev liigutamine jätab peatatuks selle, mis oli enne seda peatatud. Kohe pärast katkemist võib masin rakendust alles uuesti käivitada: siis palub käsk seda mõne minuti pärast korrata. Kui liigutamine on jõudnud kaugemale, keeldutakse loobumisest ja teade nimetab käsu, mis viib liigutamise lõpule. `--abandon` töötab ka rakenduse puhul, mis on vahepeal vanas masinas kustutatud. Sellisest liigutamisest saab loobuda ainult inimene ja ainult seni, kuni vana masin tõendab, et sellel on endiselt terve ketas.

![Hoidla reaalajas migratsioon](/img/repo-migrate-flow.svg)

## Valikud

| Valik | Kirjeldus |
|---|---|
| `--to <place>` | Sihtmasin või klaster |
| `--provision <provider>` | Loo sihtmärk esmalt pilveteenuse pakkuja kaudu, näiteks `hetzner` või `linode` |
| `--checkpoint` | Selles versioonis seda vastu ei võeta. Rakendus käivitub oma kettalt |
| `--bwlimit <limit>` | Ülekande ülempiir, näiteks `12.5M`, `12Mi` või `100Mbps` |
| `--skip-dns` | Jäta DNS-kirjed muutmata |
| `--keep-source` | Säilita vana ketas, kuni inimene selle kustutab. Ilma selle valikuta eemaldatakse see kõige varem 7 päeva pärast |
| `--abandon` | Loobu katkenud liigutamisest, kuni rakendus on veel vanas masinas |
| `--delta-base <guid>`, `--strategy <strategy>` | Ümberlülituse deltaülekande täpsem juhtimine. Vaata [deltaülekannet](/et/docs/repo-branching-delta) |

## Push või migreerimine

| | `repo push` | `repo migrate` |
|---|---|---|
| Toiming | Kopeerimine | Liigutamine |
| Allikas pärast | Muutumatu | Peatatud, selle ketas säilitatakse vähemalt 7 päeva või lipuga `--keep-source` seni, kuni inimene selle kustutab |
| Seisak | Puudub | Lühike ümberlülitus |
| DNS-i uuendus | Ei | Jah, kui pole `--skip-dns` |
| Tüüpiline kasutus | Varukoopia, vahekeskkonna koopia | Masina asendamine |

## Jääkide puhastamine

Hoidlate kustutamise või ebaõnnestunud toimingutest taastumise järel võivad alles jääda orvuks jäänud haakekataloogid ja lukufailid. Vaata eelvaates ja seejärel eemalda need:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Eemaldatakse ainult ressursid, millel pole vastavat hoidla tõmmist, ja mittetühje haakekatalooge ei eemaldata kunagi. Kõik valikud vaata [Puhastamine](/et/docs/pruning).

## Seotud

- [Repositooriumid](/et/docs/repositories)
- [Reaalajas migratsiooni õpetus](/et/docs/tutorial-live-migration)
- [Migratsioonijuhend](/et/docs/migration)
