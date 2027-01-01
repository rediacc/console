---
title: "Oznámenia v portáli a e-mailové upozornenia"
description: "Stránka Oznámenia s upozorneniami na licencie, zálohy a účet a stránka Upozornenia, ktorá určuje, aké e-maily portál posiela."
category: Guides
tags:
  - account
subcategory: account
order: 14
language: sk
sourceHash: "bb35d442e0f794b3"
---

# Oznámenia v portáli a e-mailové upozornenia

Portál hlási udalosti na dvoch miestach. Stránka Oznámenia je zoznam správ o licenciách, zálohách a účte priamo v portáli. Stránka Upozornenia určuje, ktoré z týchto udalostí prídu aj e-mailom.

## Oznámenia

Stránka Oznámenia na **/account/notices** slúži na to, aby ste zistili, čo si vyžaduje pozornosť, bez čakania na e-mail: licencia blízko termínu aktualizácie, zlyhaná záloha, certifikát pred koncom platnosti. Oznámenia sa uchovávajú 180 dní. Zvonček v hlavičke portálu ukazuje počet neprečítaných a otvorí niekoľko najnovších a Zobraziť všetko vedie na celú stránku.

Hlavné akcie:

- **Prečítané** zruší stav neprečítané pri jednom oznámení. **Označiť všetko ako prečítané** pri zvončeku ho zruší pri všetkých.
- **Zavrieť** odstráni oznámenie zo zoznamu.
- **Zobraziť podrobnosti** rozbalí oznámenie, ktoré zoskupuje viaceré repozitáre alebo licencie. Názvy repozitárov sa zobrazia po odomknutí úložiska konfigurácií a dovtedy každá položka ukazuje prvých 8 znakov svojho GUID.
- **Otvoriť časovú os** sa zobrazuje pri oznámení o forenznej anomálii a prejde na časovú os dotknutého repozitára.
- **Ďalej** listuje ďalej do histórie.

Oznámenie o licenciách uvádza každú licenciu s termínom aktualizácie a konečnou platnosťou. `rdc plan status` ukáže presný príkaz, ktorým každú z nich predĺžite. Licencia, ktorej repozitár už neexistuje, sa odstráni príkazom `rdc plan retire <guid>` alebo tlačidlom Zavrieť na stránke Balík.

### Vyskakovacie okná

Nové oznámenie sa zobrazí aj ako vyskakovacie okno vpravo dole v portáli, vždy iba na jednej karte prehliadača. Oznámenia, ktoré existovali pred prvou návštevou v prehliadači, nevyskakujú.

- **Označiť ako prečítané** vybaví oznámenie aj počet na zvončeku.
- **Zavrieť** skryje okno a oznámenie ponechá neprečítané.
- Informačné a varovné okná sa skryjú po 10 sekundách a pri ukázaní myšou alebo zameraní sa odpočet pozastaví. Kritické okná zostávajú, kým na ne nezareagujete.
- Naraz sa zobrazia najviac tri okná a odkaz `ďalšie: +N` otvorí zvonček.

Prepínač **Zobrazovať nové oznámenia vo vyskakovacích oknách** v časti **V portáli** na stránke Upozornenia vypne vyskakovacie okná. Zvonček sa nemení.

## Upozornenia

Stránka Upozornenia na **/account/notifications** slúži na výber e-mailov, ktoré portál posiela. Predvoľby má každý člen vlastné a každý prepínač platí hneď.

Stránka má tri skupiny:

- **Zabezpečenie.** Zmeny hesla, e-mailu a dvojfaktorového overenia sa posielajú vždy a majú štítok Povinné. Prihlásenia z nových zariadení, schválenia zariadení CLI, vytvorenie tokenu API, zablokovania po neúspešných prihláseniach a zrušené relácie sa dajú vypnúť.
- **Organizácia a produkt.** Prijaté pozvánky, zmeny rolí a tímov, pripomienky aktualizácie a konca platnosti licencií repozitárov, pripomienky predĺženia licencie, stav záloh, koniec platnosti certifikátov, skúšobných licencií a delegačných certifikátov a varovania o forenzných anomáliách. Udalosť sa pošle, iba keď je vzhľadom na rolu člena relevantná.
- **Newsletter.** Voľba Odoberať alebo Zrušiť odber riadi novinky o produkte a newsletter, nezávisle od uvedených e-mailov k účtu.
