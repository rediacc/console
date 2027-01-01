---
title: "Zabezpečenie úložiska konfigurácií"
description: "Môže Rediacc čítať uložené heslá a kľúče? Čo úložisko konfigurácií chráni, čo chrániť nemôže a ako opraviť časté chyby."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: sk
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Zabezpečenie úložiska konfigurácií

Rediacc nedokáže z uloženej konfigurácie prečítať heslá, kľúče ani iné hodnoty, pretože jeho server nemá žiadny kľúč, ktorý by ju otvoril. Pri príkaze alebo chate, ktorý beží v hosťovanej službe príkazov, je to inak: táto služba si potrebné časti otvorí vo svojej operačnej pamäti na obmedzený čas ([čo otvára a na ako dlho](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Úložisko konfigurácií je postavené tak, aby narušenie údajov uložených na serveri neodhalilo konfiguráciu. Server, ktorý podáva zmenenú webovú aplikáciu, je iný prípad. Táto stránka uvádza, čo je chránené, čomu nezabráni žiadny návrh a ako vyriešiť časté chyby.

## Čo je chránené

Uložené konfigurácie zostávajú dôverné aj pri narušení servera: server nemá žiadny kľúč organizácie, žiadne odomykacie tajomstvo ani súkromný kľúč. Každá konfigurácia je viazaná na svoje úložisko, tím a verziu, takže server ju nemôže nepozorovane vymeniť ani zmeniť.

Tímy predvolene oddeľuje **riadenie prístupu na strane servera, nie kryptografická izolácia**: jeden kľúč organizácie šifruje konfigurácie všetkých tímov a server presadzuje, ktoré tímy môže člen čítať. Pri [izolácii tímov](/sk/docs/config-storage#team-isolation) má každý tím vlastný kľúč; prechod organizácie na ňu nie je v tejto verzii dostupný.

## Čomu nezabráni žiadny návrh

Vývojárske nástroje vo vlastnom odomknutom prehliadači používateľa, skript bežiaci v stránke počas odomknutia, škodlivá webová aplikácia z nedôveryhodného servera a rozšírenia prehliadača s prístupom k stránke.

## Čo server môže a nemôže

| Server môže | Server nemôže |
|---|---|
| Vidieť ID konfigurácií, tímy, čísla verzií, časové pečiatky, veľkosti blobov, počty a typy polí a IP adresy klientov | Vidieť názvy strojov, repozitárov ani úložísk (sú zaslepené) ani žiadnu hodnotu konfigurácie |
| Vidieť počet zašifrovaných častí konfigurácie (každý stroj, repozitár a poskytovateľ AI je samostatná časť, rovnako aj nastavenia a kľúče), a teda vidieť, že časť pribudla alebo bola odstránená | Vidieť názov časti |
| Odmietnuť, zdržať alebo odstrániť konfigurácie a ich históriu | Podsunúť obsah jednej konfigurácie ako obsah inej alebo ho upraviť bez toho, aby to zariadenie zistilo |
| Poslať staršiu verziu zariadeniu, ktoré novšiu nikdy nevidelo | Poslať CLI verziu staršiu, než akú už videlo |
| Skryť pred vami verziu alebo si nechať kópiu vami vymazanej verzie | Vydávať jednu verziu za inú |

## V prehliadači

- Kľúč organizácie zostáva v jednom pracovníkovi na pozadí prehliadača a nedá sa exportovať. Jedno odomknutie slúži všetkým otvoreným kartám.
- Tajomstvá sa zobrazujú maskované a odhaľuje sa vždy jedna hodnota na 2 minúty.
- Konfigurácia sa zamkne na požiadanie, pri odhlásení alebo po čase nečinnosti, ktorý si zvolí člen (5 minút až 4 hodiny, predvolene 30 minút), s hornou hranicou od organizácie. Zamknutie ukončí aj relácie príkazov a Rizikové povolenie.

## Ďalšie poistky

- **Odstránenie vyžaduje znalosť.** Na odstránenie uloženej hodnoty treba preukázať, že ju poznáte, takže agent s čiastočným prístupom nemôže potichu zahodiť polia.
- **Rotujúce tokeny.** Tokeny konfigurácie sa menia pri každej požiadavke, sú viazané na IP adresu prvého použitia a ich platnosť sa končí po 7 dňoch bez použitia.
- **Zapečatené pri uložení.** Lokálna cache a súbory tokenov obsahujú tajomstvá iba ako šifrovaný text pod kľúčom v kľúčenke operačného systému, takže skopírovaný konfiguračný súbor alebo záloha ich neodhalí, kým je pečatenie zapnuté (`rdc config seal off` a `REDIACC_SECRET_STORE=file` ho vypnú, pozrite si [Synchronizáciu úložiska konfigurácií](/sk/docs/config-storage-sync)).
- **Odvolanie prístupu.** Odobratie člena okamžite odstráni jeho kľúče a tokeny. To, čo si už stiahol, zostáva na jeho zariadení a ďalšia zmena kľúča zabráni, aby jeho starý kľúč otvoril neskoršie verzie.

## Riešenie problémov

| Chyba | Príčina | Náprava |
|---|---|---|
| PRF not supported | Prístupový kľúč nedokáže vytvoriť tajomstvo PRF | Používajte ho ako schvaľovací kľúč a odomykajte poskytovateľom PRF alebo telefónom cez QR kód |
| X25519 not supported | Prehliadač je príliš starý | Aktualizujte na Chrome 133+, Edge 133+, Firefox 130+ alebo Safari 17+ |
| Already configured | Pre organizáciu už úložisko existuje | Spravujte ho na `/account/config-storage` |
| Token expired | 7 dní bez aktivity alebo zmena siete | Spustite `rdc auth login` alebo `rdc vault enable` |
| Config came back at an older version | Server vrátil staršiu kópiu, než zariadenie už videlo | Skúste to znova a ak to pretrváva, nahláste to |
| Cannot remove last member | Úložisko by sa navždy zamklo | Najprv pridajte ďalšieho člena |
| Approval refused | Príkaz sa po schválení zmenil alebo sa schválenie už použilo | Spustite príkaz znova a schváľte ho |

## Súvisiace

- [Úložisko konfigurácií](/sk/docs/config-storage)
- [Bezpečnostný model](/sk/docs/security-model)
- [Proxy a vykonávač](/sk/docs/proxy-and-executor)
