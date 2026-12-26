---
title: AI ve webovém portálu
description: Chat s asistentem v konzoli, seznam poskytovatelů AI a stránka o využití AI a kreditech ve webovém portálu Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: cs
sourceHash: "68b625fcf225de60"
---

Webový portál má tři stránky věnované AI: chat s asistentem, seznam poskytovatelů, ze kterého chat čerpá, a stránku s přehledem využití modelů a zůstatkem kreditů Rediacc AI. Chat načítá svůj profil AI ze šifrované konfigurace, takže dokud je konfigurace zamčená, nelze nic odeslat ([Úložiště konfigurací](/cs/docs/config-storage)).

## Chat s asistentem

Chat na adrese **/account/console/ai** je konverzace s modelem, který umí číst a ovládat infrastrukturu organizace pomocí stejných příkazů jako [webová konzole](/cs/docs/web-console). Odpovídá například na to, které repozitáře běží, kdy naposledy proběhla záloha každého z nich nebo zda něco není v pořádku, a podle odpovědi i jedná.

1. Otevřete chat a napište otázku nebo pokyn. Tlačítko Zastavit ukončí odpověď, která se ještě vypisuje.
2. Nechcete-li zdroj jmenovat, otevřete chat ze stránky stroje nebo repozitáře. Ten se pak připojí jako kontext.
3. Volitelně vyberte model a úsilí. Obojí se ve výchozím stavu řídí profilem poskytovatele a platí od další zprávy.
4. Zkontrolujte každý příkaz, který chat pozdrží ke schválení. Chat ukáže celý příkaz a schválení ho spustí jednou. Některá schválení vyžadují potvrzení přístupovým klíčem. Režim Nebezpečně povolit se nevztahuje na příkazy, které navrhne AI ([Schvalování](/cs/docs/config-storage#approvals)).

AI se může mýlit. Před některými kroky se ptá a jiné kroky mohou proběhnout bez dotazu: čte protokoly a soubory, pořizuje snímky záloh, vytváří forky a ve forku provádí změny, které lze vrátit zpět. Příkaz shellu, který je ve forku povolen, v něm může odstranit soubory. Než začnete, mějte otestovanou zálohu.

Upravená zpráva zachovává dřívější verzi a šipky verzí přepínají mezi větvemi. Konverzace jsou seřazené podle posledního použití a lze je připnout, znovu otevřít a odstranit. K otevření uložené konverzace musí být konfigurace odemčená. Počítadla tokenů vedle odpovědi ukazují vstupní a výstupní tokeny, a pokud je poskytovatelem Rediacc AI, štítek s kredity ukazuje zůstatek.

## Poskytovatelé AI

Seznam na adrese **/account/console/ai-providers** určuje, které modely může asistent používat. Poskytovatel je profil: přednastavení (například Anthropic nebo vlastní koncový bod), základní URL, model, maximální velikost výstupu a volitelná výchozí úroveň úsilí. Klíče se zapisují do šifrované konfigurace a server účtů je ukládá jen v zašifrované podobě. Pro chat otevírá hostovaná příkazová služba ve své operační paměti jen klíč právě používaného poskytovatele ([co otevírá a na jak dlouho](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Pokud používáte vlastní (self-hosted) příkazovou službu, Rediacc je otevřít nemůže.

1. Vyberte **Přidat poskytovatele**, vyplňte profil a uložte ho. Tlačítko Upravit mění existující profil a prázdný klíč zachová ten uložený.
2. Vyberte **Otestovat**. Skutečné volání musí použít testovací nástroj a odpovědět. Výsledek ukáže úspěch, nebo neúspěch s důvodem, stavový kód HTTP, dobu odezvy a zjištěné schopnosti (streamování, nástroje).
3. Vyberte **Nastavit jako výchozí**, aby asistent začínal s tímto profilem. **Odebrat** ho z konfigurace odstraní.

Poskytovatelé patří ke konkrétní konfiguraci. Poskytovatelé organizace platí pro každý tým, který nemá vlastní, a poskytovatelé týmu mají pro daný tým přednost. Poskytovatele organizace spravují vlastníci a správci, poskytovatele týmu jeho správci. Blok Pravidla modelů na téže stránce omezuje, které modely smějí členové používat.

S každou zprávou posílá asistent modelu jazyk portálu a roli osoby, která píše. Vlastník nebo správce může zapnout, že se posílá také jméno této osoby, názvy jejích týmů a název organizace. Ve výchozím stavu je to vypnuté. E-mailové adresy se nepřidávají. Model může tyto údaje zopakovat v odpovědi a odpovědi se ukládají spolu s chatem.

## Rediacc AI

Rediacc AI je plánované pro tarif Enterprise a zatím není dostupné. S ním organizace nepotřebuje vlastní klíč poskytovatele. Model vybírá Rediacc a požadavky se platí kredity. Bude se nabízet s tarifem Enterprise v zemích, které poskytovatel modelu povoluje.

1. Až bude dostupné, vlastník nebo správce otevře **/account/ai-credits** a přijme za organizaci text o Rediacc AI. Členové si text mohou přečíst.
2. Souhlas lze odvolat na téže stránce nebo e-mailem na [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI pak pro organizaci přestane fungovat.

Na chat odpovídá Anthropic Ireland, Limited a Cloudflare, Inc. ho předává dál. Jsou dalšími zpracovateli společnosti Rediacc a jmenuje je [Smlouva o zpracování osobních údajů](/cs/data-processing-agreement). Známé tajné údaje se nejprve maskují; neznámé tajné údaje a osobní údaje se nemaskují. Tajné údaje s méně než šesti znaky se ne vždy maskují. Nepoužívejte Rediacc AI se zvláštními kategoriemi osobních údajů (například se zdravotními údaji) ani s informacemi podléhajícími profesnímu tajemství. Jak dlouho se text a záznamy uchovávají, uvádějí [Zásady ochrany osobních údajů](/cs/privacy-policy).

## Využití AI a kredity

Stránka na adrese **/account/ai-credits**, v nastavení účtu zobrazená jako karta AI, uvádí využití modelů a zůstatek kreditů Rediacc AI.

1. Vyberte období. Určuje časový rozsah všech tabulek.
2. Projděte si využití podle dne, modelu a člena: volání, neúspěšná volání a vstupní, výstupní a uložené (cached) tokeny. Vlastníci a správci vidí všechny členy, členové jen sami sebe.
3. Vyberte **Exportovat CSV** a stáhněte údaje za dané období.

U tarifů, jejichž součástí je Rediacc AI, ukazují balíky kreditů, kolik bylo přiděleno, kdy který balík vyprší a v jakém je stavu (aktivní, vypršelý nebo vrácený). Nízký zůstatek je zvýrazněn a kredity přidává podpora. Stránka také uvádí, když je Rediacc AI pro organizaci vypnutá nebo pozastavená pro všechny. Zobrazuje se tu i využití přes vlastní klíče poskytovatelů organizace.

## Související

- [Agentní provoz](/cs/docs/agentic-operations)
- [Webová konzole](/cs/docs/web-console)
- [Úložiště konfigurací](/cs/docs/config-storage)
