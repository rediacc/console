---
title: "Stroje a klastre"
description: "Koľko strojov pokrýva licencia, prečo je nový stroj prvých 7 dní zadarmo, čo sa stane po prekročení limitu a ako sa počítajú klastre."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: sk
sourceHash: "fe45ab4fe73577b3"
---

# Stroje a klastre

Jedna licencia pokrýva až 5 strojov, na ktorých súčasne bežia aplikácie zákazníka. Nový stroj je prvých 7 dní zadarmo, takže krátky test, presun alebo náhrada na inom stroji nevyžaduje ďalšiu licenciu. Počet licencií v jednotlivých balíkoch nájdete v [cenníku](/sk/pricing).

## Ako sa počíta stroj

- Stroj sa počíta od ôsmeho dňa po prvej licencii aplikácie, a to dovtedy, kým má niektorá aplikácia na ňom licenciu, ktorej termín predĺženia ešte neuplynul.
- Naraz je možných toľko nových strojov, koľko pokrýva balík, a nikdy nie viac ako 100, ak objednávka neurčuje inak. Nová práca na ďalšom sa odmietne a nič sa nevytvorí. Obnovenie vlastných údajov zákazníka tam napriek tomu funguje; staršie `rdc` najprv aktualizujte.
- Stroj sa počíta podľa identity hardvéru a systému. Stroj presunutý na nový hardvér zostáva tým istým strojom, ak sa jeho licencia aktualizuje do 40 dní od jej vydania, v bezplatnom balíku, za ktorý sa nikdy neplatilo, do 72 hodín. Preinštalovaný systém je nový stroj.
- Stroj, na ktorom je len uložená odoslaná kópia a nikdy sa na ňom nespustila, sa nepočíta.

| Balík | Pokryté stroje | Nové stroje naraz |
|---|---|---|
| Bezplatný účet | 2 | 2 |
| Professional, zadarmo pre tých, čo spĺňajú podmienky | 3 (1, kým sa nedokončí schválenie) | 3 (1) |
| Professional | 5 na licenciu | rovnaký počet |
| Business | 5 na licenciu | rovnaký počet, najviac 100 |
| Enterprise | 5 na licenciu alebo počet z objednávky | 100 alebo počet z objednávky |

## Odstránenie stroja

Odstráňte stroj, ktorý sa už nepoužíva, a jeho miesto je hneď voľné. Všetko na ňom beží ďalej: aplikácie, predlžovanie licencií, zálohy aj obnovenie vlastných údajov zákazníka. Len nová práca tam 7 dní čaká. Ak sa stroj po 7 dňoch stále používa, sám sa vráti a znova sa počíta. Vypnutý stroj zostáva odstránený. Vlastník alebo správca môže odstrániť ktorýkoľvek stroj a do 24 hodín to vrátiť späť. Počas prvých 7 dní stroja ho môže odstrániť aj ten, kto ho pridal, a rovnakým spôsobom to vrátiť späť.

## Po prekročení limitu

Pri väčšom počte strojov, než pokrýva balík, sa nič bežiace nezastaví a nevzniká žiadny príplatok.

| Kedy | Čo čaká | Čo pokračuje |
|---|---|---|
| Odo dňa, keď sa stroj počíta a balík je plný | Nová práca na strojoch navyše: vytváranie, kopírovanie, presun na ne, skúšobné obnovenie | Bežiace aplikácie, reštarty, predlžovanie, zálohy |
| Po 30 dňoch | Rovnaká práca na všetkých strojoch | To isté a presun aplikácie na pokrytý stroj |
| Obnovenie vlastných údajov zákazníka | Nikdy nečaká. Staršie `rdc` najprv aktualizujte | Funguje na každom stroji, aj na odstránenom |
| Opäť v rámci balíka po odstránení stroja alebo pridaní licencie | Nič | Všetko, hneď |

Stroje navyše sú tie, ktoré pribudli ako posledné, ak vlastník alebo správca nevyberie iné. Vlastník dostane e-mail na 5. deň nového stroja, ktorý bude navyše, v deň prekročenia balíka a potom 7 a 23 dní po ňom. Posledné tri uvádzajú stroje navyše a deň, od ktorého nová práca čaká na všetkých strojoch. Táto lehota sa začína e-mailom o prekročení balíka. Ak počet vyzerá nesprávne, odpovedzte na e-mail alebo napíšte [podpore](/sk/contact): preverí to človek. Kým nepríde odpoveď, žiadna práca pre tento počet nečaká a lehota 30 dní neplynie.

## Mesačné vydania licencií repozitárov

Stránka využitia v portáli a `rdc plan status -m <machine>` zobrazujú počet za aktuálny kalendárny mesiac (UTC). Aplikácia sa počíta raz za stroj a mesiac. Ďalšia licencia pre ňu na tom istom stroji, napríklad z `rdc plan refresh`, sa nepočíta. Nepočítajú sa ani vlastné predĺženia zo stroja a neúspešné pokusy.

## Klastre

Klastre sú súčasťou zmluvy Enterprise, od certifikovaného miestneho partnera alebo priamo od Rediacc. Nedajú sa zapnúť samoobslužne.

1. **Uzol je stroj.** Samotný klaster sa nepočíta, ale počíta sa každý uzol, na ktorom bežia aplikácie.
2. **Budovanie je zadarmo.** Vytvorenie klastra, pripájanie uzlov a spustenie riadiacej vrstvy nevyžadujú licenciu. Uzol sa počíta, keď sa naň umiestni aplikácia, a prvých 7 dní je zadarmo ako pri každom stroji.
3. **Fork klastra na existujúcich uzloch** nepridáva žiadny stroj. Každý repozitár vo forknutom klastri dostane pri prvom použití vlastnú licenciu.
4. **Zmenšenie klastra** alebo jeho zrušenie uvoľní miesta jeho uzlov.
5. **Rast nič nezastaví.** Klaster s viacerými uzlami, než pokrýva balík, beží ďalej. Nová práca čaká podľa časti [Po prekročení limitu](#over-the-limit).

Počet strojov pre klastre sa dohaduje v objednávke. Rozhovor o tom začnete cez [Kontakt](/sk/contact).

## Súvisiace

- [Predplatné a licencovanie](/sk/docs/subscription-licensing)
- [Predlžovanie licencií na strojoch](/sk/docs/subscription-licensing-renewal)
