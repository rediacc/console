---
title: "Delegační certifikáty"
description: "Pravidla platnosti, limit jednoho aktivního certifikátu a postup v portálu pro delegační certifikáty u instalací on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: cs
sourceHash: "a3d1a527c6db0f6e"
---

# Delegační certifikáty

Delegační certifikát opravňuje instalaci on-premise podepisovat licence vlastním klíčem v mezích předplatného. Organizace, jejichž stroje se připojí k serveru účtů Rediacc, ho nepotřebují. Stránku portálu **/account/delegation-certs** vidí každý zákazník a mezi tarify se liší jen limity platnosti.

## Co certifikát obsahuje

Certifikát uvádí předplatné a má v sobě pevně zapsané limity jeho tarifu: stroje, velikost repozitáře a počet vydání za měsíc. Stanovuje také strop celkového počtu vydání, veřejný klíč serveru on-premise, počáteční bod řetězce a dobu platnosti. Podepisuje ho Rediacc, takže ho nelze upravit.

## Platnost

| Tarif | Výchozí platnost | Maximum |
|---|---|---|
| Free | 15 dní | 30 dní |
| Professional | 60 dní | 120 dní |
| Business | 90 dní | 180 dní |
| Enterprise | 120 dní | 365 dní |

Výchozí platnost se použije, když žádnou délku nepožadujete, a maximum je nejdelší doba, o kterou lze požádat. Podpora může u předplatného nastavit vlastní hodnotu v rozmezí 1 až 365 dní, která nahradí výchozí platnost i maximum. Každý certifikát je navíc omezen datem konce předplatného plus 3denní ochrannou lhůtou, takže u měsíčních předplatných certifikáty odpovídají fakturačnímu cyklu.

Dialog pro vytvoření ukáže skutečnou délku platnosti a uvede, proč byla zkrácena: maximum tarifu, vlastní hodnota předplatného nebo konec předplatného.

Instalace s automatickým prodlužováním certifikát prodlouží, když zbývá přibližně třetina platnosti, nikdy však dřív než nastavený počet dní před jejím koncem (ve výchozím stavu 14).

## Jeden aktivní certifikát

Předplatné má nejvýše jeden aktivní certifikát. Každá instalace vynucuje své kvóty podle vlastní místní evidence, takže více certifikátů by kvótu znásobilo a nešlo by ji sladit. Prostředí jako produkce, staging a obnova po havárii potřebují každé vlastní předplatné.

Při vytváření druhého certifikátu se zobrazí dialog se dvěma možnostmi:

- **Prodloužit (doporučeno).** Prodlouží stávající řetězec. Už vydané licence dál fungují.
- **Odvolat a vytvořit nový.** Zahájí nový řetězec. Licence vydané pod starým certifikátem přestanou procházet ověřením, jakmile skončí jeho platnost. Použijte jen po přechodu na novou instalaci s jiným klíčem nebo po kompromitaci klíče.

Vytváření je omezeno na 10 pokusů za klouzavých 24 hodin na jedno předplatné, včetně neúspěšných. Portál ukáže, kdy to můžete zkusit znovu.

## Kdo co může dělat

| Akce | Vlastník | Správce | Člen |
|---|---|---|---|
| Vypsat, zobrazit, stáhnout | Ano | Ano | Ano |
| Vytvořit, odvolat, vydat token pro automatické prodloužení, zpracovat prodloužení v izolovaném prostředí | Ano | Ano | Ne |

## Zapnutí automatického prodlužování

Zapne ho `rdc server install`, když certifikát vydává přihlášený účet. Příkaz vytvoří token a zapíše hodnoty `UPSTREAM_URL` a `UPSTREAM_API_KEY` do nastavení serveru. Portál pro tento token žádné tlačítko nemá.

Token nikdy nevyprší a nedává žádný přístup k účtu: může prodloužit certifikát a, pokud je zapnuté předávání push zpráv, tyto zprávy odesílat. Nastavení prostředí popisuje [Instalace on-premise](/cs/docs/on-premise).

## Související

- [Řetězec licencí a delegace](/cs/docs/license-chain)
- [Prodlužování a audit v izolovaném prostředí](/cs/docs/license-chain-air-gapped)
- [Instalace on-premise](/cs/docs/on-premise)
