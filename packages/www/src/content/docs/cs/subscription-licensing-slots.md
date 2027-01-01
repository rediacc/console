---
title: "Stroje a clustery"
description: "Kolik strojů licence pokrývá, proč je nový stroj prvních 7 dnů zdarma, co se stane při překročení limitu a jak se počítají clustery."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: cs
sourceHash: "fe45ab4fe73577b3"
---

# Stroje a clustery

Licence pokrývá až 5 strojů, na kterých běží aplikace zákazníka, všechny současně. Nový stroj je prvních 7 dnů zdarma, takže krátký test, přesun nebo náhrada na jiném stroji nevyžaduje žádnou další licenci. Počet licencí v jednotlivých tarifech uvádí stránka [Ceník](/cs/pricing).

## Jak se stroj počítá

<!-- proof: machine-limits, machine-judgement -->

- Stroj se počítá od osmého dne po své první licenci aplikace, a to tak dlouho, dokud má některá aplikace na něm licenci, jejíž datum prodloužení ještě neuplynulo.
- Současně může být tolik nových strojů, kolik pokrývá tarif, a nikdy víc než 100, pokud objednávka neuvádí jinak. Nová práce na dalším stroji je odmítnuta a nic se nevytvoří. Obnovení vlastních dat zákazníka tam přesto funguje. Máte-li starší `rdc`, nejprve ho aktualizujte.
- Stroj se počítá podle identity hardwaru a systému. Stroj přesunutý na nový hardware zůstává týmž strojem, pokud se jeho licence obnoví do 40 dnů od jejího vydání, nebo do 72 hodin u bezplatného tarifu, ke kterému nikdy nepřišla platba. Přeinstalovaný systém je nový stroj.
- Stroj, na kterém jen leží odeslaná kopie, která nikdy nebyla spuštěna, se nepočítá.

| Tarif | Pokryté stroje | Nové stroje současně |
|---|---|---|
| Bezplatný účet | 2 | 2 |
| Professional zdarma při splnění podmínek | 3 (1, dokud není schválení dokončeno) | 3 (1) |
| Professional | 5 na licenci | stejný počet |
| Business | 5 na licenci | stejný počet, nejvýše 100 |
| Enterprise | 5 na licenci, nebo počet z objednávky | 100, nebo počet z objednávky |

## Odebrání stroje

<!-- proof: new-work-judgement -->

Odeberte stroj, který se už nepoužívá, a jeho místo se ihned uvolní. Všechno na něm běží dál: aplikace, prodlužování licencí, zálohy i obnovení vlastních dat zákazníka. Jen nová práce na něm 7 dnů čeká. Pokud se stroj po 7 dnech stále používá, vrátí se sám a znovu se počítá. Vypnutý stroj zůstává odebraný. Vlastník nebo správce může odebrat kterýkoli stroj a do 24 hodin to vrátit zpět. Kdo stroj přidal, může ho během prvních 7 dnů také odebrat a stejným způsobem to vrátit zpět.

## Překročení limitu

<!-- proof: machine-judgement, new-work-judgement -->

Když je strojů víc, než tarif pokrývá, nic běžícího se nezastaví a nic se neúčtuje navíc.

| Kdy | Co čeká | Co pokračuje |
|---|---|---|
| Ode dne, kdy se stroj počítá a tarif je zaplněný | Nová práce na strojích navíc: vytváření, kopírování, přesun na ně, zkušební obnovení | Běžící aplikace, restarty, prodlužování, zálohy |
| Po 30 dnech | Stejná práce na všech strojích | Totéž a přesun aplikace na pokrytý stroj |
| Obnovení vlastních dat zákazníka | Nečeká nikdy. Máte-li starší `rdc`, nejprve ho aktualizujte | Funguje na každém stroji, i na odebraném |
| Zpět v mezích tarifu po odebrání stroje nebo přidání licence | Nic | Všechno, ihned |

Stroje navíc jsou ty, které byly přidány jako poslední, pokud vlastník nebo správce nezvolí jiné. Vlastník dostane e-mail 5. den nového stroje, který bude navíc, v den překročení tarifu a potom o 7 a 23 dnů později. Poslední tři uvádějí stroje navíc a den, od kterého nová práce čeká na všech strojích. Tato lhůta začíná e-mailem o překročení tarifu. Pokud vám počet nesedí, odpovězte na e-mail nebo napište na [podporu](/cs/contact): prověří ho člověk. Dokud nepřijde odpověď, kvůli počtu žádná práce nečeká a běh 30denní lhůty se pozastaví.

## Měsíční vydání licencí repozitářů

Stránka využití v portálu a `rdc plan status -m <machine>` ukazují počet za aktuální kalendářní měsíc (UTC). Aplikace se počítá jednou na stroj a měsíc. Další licence pro ni na tomto stroji, například z `rdc plan refresh`, se nepočítá. Nepočítají se ani prodloužení, která provede sám stroj, ani neúspěšné pokusy.

## Clustery

Clustering je součástí smlouvy Enterprise, uzavřené přes certifikovaného místního partnera nebo přímo se společností Rediacc. Samoobslužně ho pořídit nelze.

1. **Uzel je stroj.** Samotný cluster se nepočítá, ale každý uzel, na kterém běží aplikace, ano.
2. **Sestavení je zdarma.** Vytvoření clusteru, připojování uzlů a zprovoznění řídicí roviny nevyžadují žádnou licenci. Uzel se počítá, jakmile je na něj umístěna aplikace, a jeho prvních 7 dnů je zdarma jako u každého stroje.
3. **Fork clusteru na existujících uzlech** nepřidává žádný stroj. Každý repozitář ve forkovaném clusteru dostane při prvním použití vlastní licenci.
4. **Zmenšení clusteru** nebo jeho zrušení uvolní místa jeho uzlů.
5. **Růst nic nezastaví.** Cluster s více uzly, než tarif pokrývá, běží dál. Nová práce čeká, jak popisuje část [Překročení limitu](#over-the-limit).

Počet strojů pro clustery se sjednává v objednávce. Chcete-li o tom začít jednat, použijte [kontakt](/cs/contact).

## Související

- [Předplatné a licencování](/cs/docs/subscription-licensing)
- [Prodlužování licencí na strojích](/cs/docs/subscription-licensing-renewal)
