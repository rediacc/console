---
title: Zákazníci, obchody a nabídky partnera
description: Jak partneři spravují zákazníky a testovací licence, registrují obchody a sestavují nabídky pro zákazníky.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: cs
sourceHash: "8923f161751aa8d1"
---

# Zákazníci, obchody a nabídky partnera

Tyto stránky pod **/account/partner** pokrývají obchodní práci partnera: zákazníky, testovací licence, registrované obchody a nabídky.

## Zákazníci

Stránka **/account/partner/customers** vypisuje organizace, které partner spravuje, a lze v ní hledat podle firmy nebo kontaktu. Zadáním adresy nevznikne žádný účet a neodešle se žádný e-mail. Zákazník se připojí tím, že přijme odkaz:

1. Vyberte **Přidat zákazníka** a zadejte firmu, jméno kontaktní osoby a volitelně kontaktní e-mail. E-mail je jen poznámka.
2. Zkopírujte odkaz, který portál ukáže, a pošlete ho zákazníkovi. Funguje jednou, do uvedeného data.
3. Zákazník odkaz otevře, přihlásí se vlastním účtem a přijme ho. Přijmout může jen vlastník jeho organizace.

Zákazník se pak zobrazuje jako přijatý, ne jako čekající. Dokud zákazník čeká, **Vytvořit nový odkaz** zneplatní starší odkazy a kontaktní e-mail lze doplnit nebo opravit. Zákazník patří jen jednomu partnerovi.

### Vrácení chybného přijetí

Pokud odkaz přijal nesprávný účet, správce partnera otevře stránku zákazníka a vybere **Nesprávný účet?**. Zákazník znovu čeká, staré odkazy přestanou fungovat a lze poslat nový. Portál to odmítne, dokud má zákazník aktivní testovací licenci (nejdřív ji odvolejte), vystavenou nabídku (nejdřív ji archivujte) nebo běžící placenou licenci (kontaktujte podporu). Podpora řeší i zákazníka, který byl připojen ještě před zavedením odkazů pro zákazníky.

## Testovací licence

Stránka zákazníka na **/account/partner/customers/:id** ukazuje kontaktní údaje a testovací licence. Následující akce jsou možné jen u zákazníka, který odkaz přijal.

- **Poslat přihlašovací odkaz** pošle zákazníkovi e-mailem odkaz pro přihlášení.
- **Vydat testovací licenci** je pro zákazníka, který vážně uvažuje o tarifu Enterprise. Platí po zvolený počet dnů, nejvýše do stanoveného maxima. Na zákazníka připadá jedna testovací licence; licenci vydanou omylem lze do 24 hodin odvolat a vydat znovu. Partner má limit, kolik jich může běžet současně.
- Každou licenci lze stáhnout, znovu poslat e-mailem nebo odvolat. Odvoláním skončí přístup zákazníka.

Zákazníci vidí svou testovací licenci na kartě Testovací licence popsané na stránce [Předplatné a licencování](/cs/docs/subscription-licensing).

## Obchody

Registrace obchodu chrání marži partnera u příležitosti po dobu 90 dnů od schválení obchodu. Během této doby může zákazníka držet jen jedna schválená registrace a zákazník se určuje podle firemní domény. Druhou registraci lze přesto odeslat. Portál pak uvede, že schválená už existuje, a druhou nelze schválit, dokud platí první.

1. Otevřete **/account/partner/deals/new**.
2. Vyberte existujícího zákazníka nebo zadejte nového (firma a doména).
3. Zadejte hodnotu a měnu, očekávané datum uzavření dostatečně daleko v budoucnu a popis. Prodloužení předplatného nelze registrovat jako nové obchody.
4. Odešlete ke schválení.

Seznam na **/account/partner/deals** ukazuje číslo, zákazníka, hodnotu, stav a ochrannou dobu a lze ho filtrovat podle stavu. Stránka obchodu na **/account/partner/deals/:id** ukazuje popis, časovou osu stavů, ochrannou dobu a propojené nabídky. Dokud je obchod schválený a v ochranné době, platí na propojené nabídky sleva za registrovaný obchod. **Jako získaný** a **Jako ztracený** fungují jen během ochranné doby.

## Nabídky

Stránka **/account/partner/offers** vypisuje návrhy pro zákazníky s číslem cenové nabídky, stavem a poslední úpravou. **Nová nabídka** vyžaduje název a zákazníka. Řádek lze otevřít, duplikovat, po vystavení archivovat, nebo odstranit, dokud je konceptem.

Editor nabídek na **/account/partner/offers/:id** má oddíly **Nastavení**, **Kapacita** a **Omezení funkcí**, po jednom oddílu pro každou službu (školení, podpora, migrace, obnova a zabezpečení) a dále **Zahrnuté služby** a **Sleva**; `/account/partner/offers/:id/:section` otevře jeden z nich. Úpravy se ukládají automaticky a registrovaný obchod se připojuje v oddílu **Sleva**. **Vystavit nabídku** uloží neměnný snímek, přidělí číslo cenové nabídky a nabídku uzamkne pro úpravy.

Návrh na **/account/partner/offers/:id/proposal** je pohled pro zákazníka. **Stáhnout PDF** vytvoří dokument k odeslání.

## Zahrnuté služby

Velký obchod přináší další služby bez příplatku: bezpečnostní balíček, více míst na veřejných skupinových školeních a u největších obchodů podporu 24/7. Oddíl **Zahrnuté služby** v editoru ukazuje, které z nich obchod má a co chybí k další. Služby poskytované týmem Rediacc začínají v den, který je uveden v podepsané smlouvě.

- Přidají se samy. Návrh každou uvádí s její ceníkovou hodnotou a uvádí, kdo ji poskytuje.
- Do hranice se počítá ceníková hodnota obchodu za celé období. Vlastní sleva partnera ji nemění.
- Platí a dodává je Rediacc. Partner za ně nic neplatí a nic na nich nevydělává.
- U většího balíčku, který už zahrnutý balíček obsahuje, se platí jen rozdíl. Tento rozdíl kupuje partner za svou obvyklou nákupní cenu.

Partner s platným certifikátem může za Rediacc dodat bezpečnostní balíček nebo místa na školení za pevnou odměnu:

1. Vystavte cenovou nabídku, otevřete oddíl **Zahrnuté služby** a vyberte **Požádat o dodání**. Obě strany se dohodnou u každé objednávky. Partnera může požádat i Rediacc. Tato žádost se zobrazí na stránce **Nabídky**.
2. Jakmile se obě strany dohodnou, návrh uvede partnera, který dodává jménem Rediacc. Partner službu dodá do 90 dnů od objednávky.
3. Poté, co zákazník dodání potvrdí, partner pošle svou fakturu a zadá její číslo na stránce **Nabídky**. Rediacc zaplatí do 30 dnů.

## Související

- [Partnerský portál](/cs/docs/partner-portal)
- [Správa partnerů](/cs/docs/admin-portal-partners)
