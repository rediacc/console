---
title: "Zákazníci, obchodné prípady a ponuky partnera"
description: "Ako partneri spravujú zákazníkov a skúšobné licencie, registrujú obchodné prípady a zostavujú ponuky pre zákazníkov."
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: sk
sourceHash: "8923f161751aa8d1"
---

# Zákazníci, obchodné prípady a ponuky partnera

Tieto stránky pod **/account/partner** pokrývajú obchodnú prácu partnera: zákazníkov, skúšobné licencie, registrované obchodné prípady a ponuky.

## Zákazníci

Stránka **/account/partner/customers** uvádza organizácie, ktoré partner spravuje, a dá sa v nej hľadať podľa spoločnosti alebo kontaktu. Zadaná adresa nevytvorí žiadny účet a neodošle žiadny e-mail. Zákazník sa pripojí prijatím odkazu:

1. Vyberte **Pridať zákazníka** a zadajte spoločnosť, meno kontaktnej osoby a voliteľne kontaktný e-mail. E-mail je iba poznámka.
2. Skopírujte odkaz, ktorý portál zobrazí, a pošlite ho zákazníkovi. Funguje raz, do uvedeného dátumu.
3. Zákazník otvorí odkaz, prihlási sa do vlastného účtu a prijme ho. Prijať ho môže iba vlastník jeho organizácie.

Zákazník má potom stav „Prijaté“ namiesto „Čaká sa“. Kým zákazník čaká, **Vytvoriť nový odkaz** zruší platnosť starších odkazov a kontaktný e-mail sa dá zaznamenať alebo opraviť. Zákazník patrí iba jednému partnerovi.

### Vrátenie chybného prijatia

Ak odkaz prijal nesprávny účet, správca partnera otvorí stránku zákazníka a vyberie **Nesprávny účet?**. Zákazník znova čaká, staré odkazy prestanú fungovať a dá sa poslať nový. Portál to odmietne, kým má zákazník aktívnu skúšobnú licenciu (najprv ju zrušte), vystavenú ponuku (najprv ju archivujte) alebo bežiacu platenú licenciu (kontaktujte podporu). Podpora rieši aj zákazníka, ktorý bol pripojený skôr, než existovali zákaznícke odkazy.

## Skúšobné licencie

Stránka zákazníka **/account/partner/customers/:id** ukazuje kontaktné údaje a skúšobné licencie. Nasledujúce akcie vyžadujú prijatého zákazníka.

- **Poslať prihlasovací odkaz** pošle zákazníkovi e-mailom odkaz na prihlásenie.
- **Vystaviť skúšobnú licenciu** je pre zákazníka, ktorý vážne uvažuje o balíku Enterprise. Platí zvolený počet dní, najviac po stanovené maximum. Na zákazníka je jedna skúšobná licencia; licenciu vystavenú omylom možno do 24 hodín zrušiť a vystaviť znova. Partner má limit na to, koľko ich môže bežať súčasne.
- Každú licenciu možno stiahnuť, znova poslať e-mailom alebo zrušiť. Zrušením sa zákazníkovi skončí prístup.

Zákazníci vidia svoju skúšobnú licenciu na karte Skúšobné licencie, ktorú opisuje [Predplatné a licencovanie](/sk/docs/subscription-licensing).

## Obchodné prípady

Registrácia obchodného prípadu chráni po jeho schválení maržu partnera na príležitosti počas 90 dní. V tomto čase môže zákazníka držať iba jedna schválená registrácia a zákazník sa určuje podľa domény spoločnosti. Druhú registráciu možno aj tak podať. Portál potom oznámi, že už existuje schválená, a druhú nemožno schváliť, kým prvá platí.

1. Otvorte **/account/partner/deals/new**.
2. Vyberte existujúceho zákazníka alebo zadajte nového (spoločnosť a doména).
3. Zadajte hodnotu a menu, dostatočne vzdialený očakávaný dátum uzavretia a opis. Predĺženia predplatného nemožno registrovať ako nové obchodné prípady.
4. Odošlite na schválenie.

Zoznam na **/account/partner/deals** ukazuje číslo, zákazníka, hodnotu, stav a ochrannú lehotu a dá sa filtrovať podľa stavu. Stránka prípadu **/account/partner/deals/:id** ukazuje opis, časovú os stavov, ochrannú lehotu a prepojené ponuky. Kým je prípad schválený a v lehote, na prepojené ponuky sa uplatňuje zľava za registrovaný prípad. **Označiť ako získaný** a **Označiť ako stratený** fungujú iba počas otvorenej lehoty.

## Ponuky

Stránka **/account/partner/offers** uvádza návrhy pre zákazníkov s číslom cenovej ponuky, stavom a poslednou aktualizáciou. **Nová ponuka** vyžaduje názov a zákazníka. Riadok možno otvoriť, duplikovať, po vystavení archivovať alebo ako koncept odstrániť.

Nástroj na zostavenie ponuky na **/account/partner/offers/:id** má sekcie **Nastavenie**, **Kapacita** a **Ústupky vo funkciách**, jednu sekciu pre každú službu (školenie, podpora, migrácia, obnova a zabezpečenie), **Služby v cene** a **Zľava** a `/account/partner/offers/:id/:section` otvorí jednu z nich. Úpravy sa ukladajú automaticky a registrovaný obchodný prípad sa prepája v sekcii **Zľava**. **Vystaviť ponuku** zmrazí aktuálny stav, pridelí číslo cenovej ponuky a urobí ponuku iba na čítanie.

Návrh na **/account/partner/offers/:id/proposal** je zobrazenie pre zákazníka. **Stiahnuť PDF** vytvorí dokument na odoslanie.

## Služby v cene

Veľký obchodný prípad prináša ďalšie služby bez poplatku: bezpečnostný balík, ďalšie miesta na verejnom skupinovom školení a pri najväčších prípadoch podporu 24/7. Sekcia **Služby v cene** v nástroji na zostavenie ponuky ukazuje, ktoré z nich prípad má a čo chýba do ďalšej. Služby tímu Rediacc sa začínajú v deň, ktorý je uvedený v podpísanej zmluve.

- Pribúdajú samy. Návrh každú vymenuje s jej cenníkovou hodnotou a uvedie, kto ju poskytuje.
- Do prahu sa počíta cenníková hodnota prípadu za celé obdobie. Vlastná zľava partnera ju nemení.
- Rediacc ich platí a poskytuje. Partner za ne neplatí nič a nič na nich nezarába.
- Za väčší balík, ktorý obsahuje balík v cene, sa platí iba rozdiel. Partner kupuje tento rozdiel za svoju obvyklú nákupnú cenu.

Partner s platným certifikátom môže za Rediacc poskytnúť bezpečnostný balík alebo miesta na školení za pevnú odmenu:

1. Vystavte cenovú ponuku, otvorte sekciu **Služby v cene** a vyberte **Požiadať o poskytnutie**. Obe strany sa dohodnú na každej objednávke. O to môže partnera požiadať aj Rediacc. Takáto žiadosť sa zobrazí na stránke **Ponuky**.
2. Keď sa obe strany dohodnú, návrh uvedie, že službu v mene Rediacc poskytne partner. Partner službu poskytne do 90 dní od objednávky.
3. Keď zákazník potvrdí poskytnutie, partner pošle faktúru a jej číslo zadá na stránke **Ponuky**. Rediacc ju uhradí do 30 dní.

## Súvisiace

- [Partnerský portál](/sk/docs/partner-portal)
- [Správa partnerov](/sk/docs/admin-portal-partners)
