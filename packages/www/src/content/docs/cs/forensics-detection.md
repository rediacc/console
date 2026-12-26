---
title: "Forenzní analýza: detekce"
description: "Jak forenzní analýza označuje neobvyklý provoz, přepíná repozitář na úplný záznam a upozorňuje vlastníky a správce."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: cs
sourceHash: "1863590d94209bbb"
---

# Forenzní analýza: detekce

Samotný záznam ukáže, co se stalo, teprve když se do něj někdo podívá. Detekce zkoumá záznamy hned po jejich příchodu, takže repozitář, který začne odesílat data ven, je označen už během toho. Každý repozitář se porovnává s vlastní historií, nikdy s pevnou hranicí společnou pro všechny. Na účtech, které hostuje Rediacc, je detekce plánovaná a zatím není dostupná.

## Spouštěč při špičce

Na každé úrovni záznamu sleduje spouštěč odchozí bajty za minutu. Když některá minuta překročí desetinásobek vlastního klouzavého průměru repozitáře a zároveň 50 MiB, přepne se repozitář na 24 hodin na záznam `full`. Spouštěč nejprve potřebuje 24 hodin pozorování. Minuta, ve které se spouštěč aktivuje, se do průměru nezapočítá, takže jeden únik dat nemůže zvýšit základnu, podle které se má zachytit další.

Spouštěč běží na stroji, takže reaguje okamžitě, i bez připojení.

## Detektory na serveru

Server účtů provozuje nad příchozími záznamy vlastní detektory, takže detekce přežije i kompromitovaný stroj. Žádný jazykový model jednotlivé záznamy nečte.

| Detektor | Co hledá |
|---|---|
| Základny podle hodiny v týdnu | Bajty, spojení, cíle, názvy DNS a procesy mimo obvyklý rytmus repozitáře pro danou hodinu |
| Neobvyklé toky | Tok, který se nepodobá tokům viděným dříve |
| Odlehlé dávky | Dávka toků vyhodnocená jako odlehlá, s vlastnostmi, které k hodnocení vedly |
| Poprvé viděné | Proces otevírající citlivý soubor, který dříve neotevřel |

Každé zjištění uvádí důvody, které k němu vedly, a jeho vysvětlení je sestaveno z těchto důvodů.

## Upozornění

Ze zjištění vznikne upozornění v portálu a e-mail vlastníkům, správcům a bezpečnostnímu kontaktu. Zjištění na stroji bez připojení přepne repozitář tohoto stroje na `full` a doručí se po obnovení spojení s původním časem detekce.

## Aktualizace detektorů

Parametry detektorů se dodávají jako podepsané balíčky a nepodepsaný nebo starší balíček je odmítnut. Instalace v izolovaném prostředí dostanou stejný podepsaný balíček pomocí `rdc server bundle`, pokud není zadáno `--no-models`.

## Další kroky

1. Otevřete u repozitáře vyšetřování a prohlédněte si označené toky na časové ose.
2. Vyhlaste incident, a tím zmrazte důkazy ([Reakce na incident](/cs/docs/incident-response)).

## Související

- [Forenzní analýza](/cs/docs/forensics)
- [Reakce na incident](/cs/docs/incident-response)
