---
title: "Vaata, mida AI agent või kolleeg töötavas rakenduses muutis, enne kui selle vastu võtad"
description: "rdc repo diff loetleb git statuse vormingus iga faili, mida fork muutis, nii et töötava rakenduse muudatus saab ülevaatuse enne, kui see tootmisse jõuab."
author: Rediacc
publishedDate: 2026-05-28T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: et
audience: "Meeskonnad, kes lasevad AI agentidel või kolleegidel tootmise koopiaid muuta ja peavad tulemuse üle vaatama, enne kui see käiku läheb"
readerProblem: "Kui agent või kolleeg on töötava rakenduse koopiaga tegelenud, ei oska keegi täpselt öelda, millised failid, seaded või andmed muutusid."
benefit: "Git-stiilis nimekiri kõigest, mida fork muutis, ja kulu sõltub muudatuse suurusest, mitte rakenduse suurusest."
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
sourceHash: "fc0fb91df64386a7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Lühidalt.** Meeskonnad, kes lasevad AI agendil või kolleegil tootmise koopiaga töötada, seisavad lõpuks sama küsimuse ees: mis täpselt muutus? `rdc repo diff` vastab sellele failinimekirjaga, mida git-i kasutajad juba oskavad lugeda (A, M, D, R), ja selle kulu järgib muudatust, nii et 1 GB ja 100 GB rakendus samade muudatustega võtavad sama palju aega.

## Probleem

Töötava rakenduse fork on turvaline koht riskantseks muudatuseks: AI agent proovib parandust, kolleeg testib uuendust, taastatud varukoopia jõuab kontrolli. Raske osa tuleb hiljem. Enne kui midagi tootmisse tagasi läheb, peab keegi teadma, mida töö puudutas.

Ilma diffita on valikud kehvad. Ühendada mõlemad koopiad ja võrrelda iga faili käsitsi, mis võtab rakenduse kasvades aina kauem. Usaldada agendi enda kokkuvõtet, mis on väide, mitte tõend. Või jätta ülevaatus vahele ja edutada, ja just nii jõuab „väikese parandusega" tootmisse muudetud seadistus, mida keegi ei näinud.

## Mis muutub

- **Ülevaatuse samm töötavale infrastruktuurile.** Fork on haru; diff on ülevaatus. Muudatuste komplekt on nähtav enne, kui see vastu võetakse.
- **Tuttav väljund.** Lisatud, muudetud, kustutatud ja ümbernimetatud failid `git status --short` vormingus, soovi korral ka failipõhised suurused ja tekstidiffid.
- **Kulu järgib muudatust.** Käsk võrdleb seda, mida kaks koopiat ei jaga, nii et väike muudatus suures rakenduses jääb kiireks.
- **Ohutu käivitada kõikjal.** Diff on ainult lugemiseks ja töötab masinas, kus mõlemad koopiad asuvad.

Kõik valikud leiad [repo diff viitest](/et/docs/repo-diff).

## Kuidas see välja näeb

Agent forkis rakenduse `orders`, rakendas forgis paranduse ja peatus. Ülevaatus algab ühe käsuga:

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

Agendi enda jaoks sama tulemus JSON-ina, et ta saaks oma muudatused enne heakskiidu küsimist ise ära raporteerida:

```bash
rdc repo diff orders:fix-checkout -o json
```

Teised vaated teenivad sama ülevaatust:

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### Agendi ülevaatus

Agent, kes näitab enne edutamist oma diffi, on selline, keda meeskond võib tootmise lähedale lasta. Mõjuala on kontrollitav, mitte lihtsalt väidetud. Ülevaataja loeb nimekirja, avab olulised tekstidiffid ning kiidab forgi heaks või kustutab selle.

### Taaste proovijooks

Sama käsk kontrollib taastet tootmist puudutamata. Taasta varukoopia eraldi koopiasse ja võrdle seda diffiga töötava rakendusega. Nimekiri näitab, kas taaste tõi tagasi oodatud failid ja mis on pärast varundamist muutunud. Ajastatud kontrolliks, kas varukoopia üldse taastub, teeb `rdc backup verify orders --restore-test` kogu ringi läbi ja kustutab koopia ([varukoopiate kontrollimine](/et/docs/backup-restore-verify)).

## Tõendid

- **Suurus ei määra aega.** Kulu järgib muutunud plokkide arvu, nii et 1 GB ja 100 GB hoidla samade muudatustega võtavad sama palju aega ([repo diff viide](/et/docs/repo-diff)).
- **Üks fail 1 GB hoidlas.** Ülaltoodud väljund pärineb päris käivitusest 1 GB testhoidlal (siin nimetatud `orders`), kus muudeti üht faili. Diff raporteeris täpselt selle faili.
- **Vaikimisi täpne.** Iga muutunuks märgitud fail kinnitatakse, võrreldes selle sisu mõlemal poolel. `--fast` jätab kinnituse vahele, kui kiirus on olulisem kui harv valepositiivne tulemus.

## Piirid

- **Ainult seotud koopiad.** Mõlemal poolel peab olema ühine eellane, näiteks fork ja selle vanem. Kahte omavahel seoseta hoidlat võrrelda ei saa, samamoodi nagu `git diff` seoseta ajalugude vahel ei ütle suurt midagi.
- **Ainult tekstidiffid.** `--content` näitab tekstifailide jaoks ühtset diffi. Binaarfailide puhul raporteeritakse `Binary files differ`.
- **Ümbernimetamine järgib faili identiteeti.** Fail, mis kustutatakse ja luuakse uue nimega uuesti, ilmub ühe kustutuse ja ühe lisamisena, mitte ümbernimetamisena.
- **Tihe muutmine aeglustab.** Failisüsteem, mis on näinud palju juhuslikke kirjutusi, skaneerib kauem, millisekundite asemel sekundeid, isegi kui muutus vähe baite. See ei sõltu ikkagi rakenduse suurusest.

## Järgmine samm

Forgi rakendus, muuda üht faili ja käivita diff, järgides [repo diff viidet](/et/docs/repo-diff).
