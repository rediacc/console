---
title: "Maskiner og klynger"
description: "Hvor mange maskiner en licens dækker, hvorfor en ny maskine er gratis de første 7 dage, hvad der sker over grænsen, og hvordan klynger tælles."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: da
sourceHash: "fe45ab4fe73577b3"
---

# Maskiner og klynger

En licens dækker op til 5 maskiner, der kører kundens apps på samme tid. En ny maskine er gratis de første 7 dage, så en kort test, en flytning eller en erstatning på en anden maskine kræver ingen ekstra licens. Antallet af licenser pr. plan står på [prissiden](/da/pricing).

## Sådan tælles en maskine

<!-- proof: machine-limits, machine-judgement -->

- En maskine tæller fra den ottende dag efter dens første app-licens, så længe en app på den har en licens, hvis fornyelsesdato ikke er passeret.
- Du kan have lige så mange nye maskiner på én gang, som planen dækker, og aldrig flere end 100, medmindre bestillingen siger noget andet. Nyt arbejde på endnu en maskine afvises, og intet oprettes. Gendannelse af kundens egne data virker alligevel dér. Har du en ældre `rdc`, skal du først opdatere den.
- En maskine kendes på sin hardware- og systemidentitet. En maskine, der flyttes til ny hardware, forbliver den samme maskine, hvis dens licens opdateres senest 40 dage efter, at den blev udstedt, eller inden for 72 timer på en gratis plan, der aldrig har betalt. Et geninstalleret system er en ny maskine.
- En maskine, der kun opbevarer en pushet kopi, som aldrig er startet, tæller ikke.

| Plan | Dækkede maskiner | Nye maskiner på én gang |
|---|---|---|
| Gratis konto | 2 | 2 |
| Professional, gratis for dem, der opfylder betingelserne | 3 (1, indtil godkendelsen er gennemført) | 3 (1) |
| Professional | 5 pr. licens | det samme antal |
| Business | 5 pr. licens | det samme antal, højst 100 |
| Enterprise | 5 pr. licens, eller bestillingens antal | 100, eller bestillingens antal |

## Fjern en maskine

<!-- proof: new-work-judgement -->

Fjern en maskine, der ikke længere bruges, så er dens plads ledig med det samme. Alt på den kører videre: apps, fornyelser af licenser, sikkerhedskopieringer og gendannelse af kundens egne data. Kun nyt arbejde venter dér i 7 dage. Er maskinen stadig i brug efter 7 dage, kommer den tilbage af sig selv og tæller igen. En maskine, der er slukket, forbliver fjernet. En ejer eller administrator kan fjerne enhver maskine og fortryde det inden for 24 timer. I de første 7 dage kan den, der tilføjede maskinen, også fjerne den og fortryde det på samme måde.

## Over grænsen

<!-- proof: machine-judgement, new-work-judgement -->

Med flere maskiner, end planen dækker, stopper intet, der kører, og der opkræves ikke noget ekstra.

| Hvornår | Hvad venter | Hvad fortsætter |
|---|---|---|
| Fra den dag, en maskine tæller, og planen er fuld | Nyt arbejde på de overskydende maskiner: oprette, kopiere, flytte ind, testgendannelse | Kørende apps, genstarter, fornyelser, sikkerhedskopieringer |
| Efter 30 dage | Det samme arbejde på alle maskiner | Det samme, samt flytning af en app til en dækket maskine |
| Gendannelse af kundens egne data | Venter aldrig. Har du en ældre `rdc`, skal du først opdatere den | Virker på alle maskiner, også på en, der er fjernet |
| Inden for planen igen, efter at en maskine er fjernet eller en licens tilføjet | Intet | Alt, med det samme |

De overskydende maskiner er dem, der er tilføjet sidst, medmindre en ejer eller administrator vælger andre. Ejeren får en e-mail på dag 5 for en ny maskine, der vil blive overskydende, på den dag, planen overskrides, og 7 og 23 dage senere. De sidste tre nævner de overskydende maskiner og den dag, fra hvilken nyt arbejde venter på alle maskiner. Den periode starter med e-mailen om, at planen er overskredet. Ser optællingen forkert ud, så svar på e-mailen, eller skriv til [support](/da/contact): en medarbejder kontrollerer den. Indtil du får svar, venter intet arbejde på grund af optællingen, og de 30 dage står på pause.

## Månedlige udstedelser af repository-licenser

Portalens forbrugsside og `rdc plan status -m <machine>` viser antallet for den aktuelle kalendermåned (UTC). En app tæller én gang pr. maskine og måned. En yderligere licens til den dér, for eksempel fra `rdc plan refresh`, tæller ikke. Maskinens egne fornyelser og mislykkede forsøg tæller heller ikke.

## Klynger

Klynger er en del af en Enterprise-aftale, fra en certificeret lokal partner eller direkte fra Rediacc. De kan ikke købes ved selvbetjening.

1. **En node er en maskine.** Selve klyngen tælles ikke, men hver node, der kører apps, tælles.
2. **Opbygningen er gratis.** At oprette klyngen, tilslutte noder og sætte control plane op kræver ingen licens. En node tæller, når der placeres en app på den, og dens første 7 dage er gratis som for enhver maskine.
3. **En klyngefork på eksisterende noder** tilføjer ingen maskine. Hvert repository i den forkede klynge får sin egen licens ved første brug.
4. **Når en klynge nedskaleres** eller nedlægges, frigøres dens noders pladser.
5. **Vækst stopper intet.** En klynge med flere noder, end planen dækker, kører videre. Nyt arbejde venter som beskrevet under [Over grænsen](#over-the-limit).

Antallet af maskiner til klynger aftales i bestillingen. Se [Kontakt](/da/contact) for at starte den samtale.

## Relateret

- [Abonnement og licenser](/da/docs/subscription-licensing)
- [Fornyelse af licenser på maskiner](/da/docs/subscription-licensing-renewal)
