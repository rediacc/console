---
title: "Hladni posnetki stanja"
description: "Ob zamrznitvi ustavite repozitorij, da je shranjena slika skladna z vidika aplikacije, in kaj hladno kopiranje zavrne."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: sl
sourceHash: "2836918c2216fdac"
---

# Hladni posnetki stanja

Vroči posnetek stanja je skladen kot po nenadnem izpadu: to je stanje po prekinitvi napajanja, brez nedelovanja. Večina podatkovnih zbirk in čakalnih vrst se iz njega opomore. Hladni posnetek stanja pred zamrznitvijo ustavi vsebnike repozitorija, zato aplikacija sliko odpre brez predhodnega popravljanja. Cena tega zagotovila je kratek izpad.

```bash
rdc backup snapshot my-app --cold
```

## Kaj naredi hladno kopiranje

Za vsak izbrani repozitorij:

1. Ustavi njegove vsebnike prek kljuke `down()` v datoteki Rediaccfile.
2. Zapiše vse podatke repozitorija na disk.
3. Potrdi, da so se vsebniki ustavili.
4. V hipu naredi kopijo repozitorija, kakršen je v tistem trenutku.
5. Znova zažene vsebnike.

Nalaganje se začne šele, ko znova tečejo vsi repozitoriji. Izpad obsega ustavitev in zagon in ne raste z velikostjo repozitorija, ker kopija ne glede na velikost traja enako kratko. Posnetek stanja repozitorija brez tekočih vsebnikov nastane brez izpada.

Značilni čas ustavitve in zagona na repozitorij: 5-15 s za majhnega, 20-45 s za spletno aplikacijo s predpomnilnikom, 60-120 s za podatkovno zbirko s čakalnimi vrstami in pošto. Repozitoriji se znova zaganjajo hkrati, zato je skupno trajanje kopiranja odvisno od gostitelja.

## Kaj hladno kopiranje zavrne

Hladno kopiranje se nikoli tiho ne spremeni v vroče.

- **Vsebniki, ki se niso ustavili.** Repozitorij je zavrnjen. Če ustavitve ni mogoče potrditi, šteje, da se niso ustavili.
- **Neberljiva licenca.** Tak repozitorij se preskoči, ne da bi se ustavil. Če ni berljiva nobena, je kopiranje zavrnjeno, preden se kar koli ustavi.
- **Drugo hladno kopiranje na isti shrambi podatkov.** Zaklep je zaseden, zato je takoj zavrnjeno.

Če se kopiranje prekine, ko so vsebniki ustavljeni, se ti pred izhodom znova zaženejo. Če procesa kopiranja ni več, jih znova zažene obnovitev stroja.

## Preverite rezultat

Če `up()` po posnetku stanja ne uspe, se vsebniki zaženejo neposredno, nadzorni proces pa poskuša znova, dokler ne tečejo, ne glede na njihovo pravilo ponovnega zagona.

1. Zaženite `rdc machine status <machine> --containers` in primerjajte s pričakovanim naborom.
2. Preberite zadnjo vrstico v dnevniku kopiranja, `Cold backup: post-snapshot restart summary`. Neprazen `failed_repos` navaja repozitorije, ki jih morate pregledati.

## Prekrivajoči se urniki

Kopiranje, ki traja dlje od intervala urnika, naslednjega ne postavi v čakalno vrsto. Sprožitve časovnika med kopiranjem se zavržejo, brez opozorila in brez nadomeščanja, `Persistent=true` pa jih ne ponovi. Z `systemctl show <unit> -p ActiveEnterTimestamp` preverite, ali se storitev aktivira dlje od pričakovanega. Če želite izvesti vsak cikel, namesto `OnCalendar` uporabite `OnUnitInactiveSec`, ki vsako kopiranje začne po koncu prejšnjega, zato se ura začetka postopoma premika.

## Izbira med vročim in hladnim

| | Vroči | Hladni |
|---|-----|------|
| Skladnost | Kot po nenadnem izpadu | Z vidika aplikacije |
| Nedelovanje | Brez | Ustavitev in zagon vsakega repozitorija |
| Pogostost | Vsako uro ali pogosteje | Dnevno ali tedensko |

Oba pišeta v isto shrambo kosov, podatki, ki jih vsebujeta oba, pa se shranijo enkrat. Repozitorij ima lahko urno vročo in tedensko hladno strategijo. Strategije so opisane na strani [Načrtovane varnostne kopije](/sl/docs/backup-restore-schedules).

## Povezane strani

- [Posnetki stanja za varnostne kopije](/sl/docs/backup-restore-snapshots)
- [Samodejni zagon in obnovitev](/sl/docs/autostart-recovery)
