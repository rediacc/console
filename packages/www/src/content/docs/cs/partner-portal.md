---
title: Partnerský portál
description: Stránky pro resellery, doporučovací program, oblast obchodního zástupce, výdělky a žebříček.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: cs
sourceHash: "4b54a5a125460a9c"
---

# Partnerský portál

Partnerský portál je část webového portálu pro členy partnerského programu Rediacc na adrese **/account/partner**. Zahrnuje vstup do programu, získání certifikace, správu zákazníků a testovacích licencí a registraci obchodů a sestavování nabídek. Kdo patří do programu i k běžnému účtu, vybere si jeden z nich při přihlášení a může přepínat z postranního panelu. Účet mimo program uvidí upozornění, že je potřeba partnerský přístup. Zákazníky, obchody a nabídky popisuje stránka [Zákazníci, obchody a nabídky partnera](/cs/docs/partner-portal-customers).

Doporučovací program a role obchodního zástupce mají vlastní stránky pod **/account/partner-program**, popsané v části [Vstup do doporučovacího programu](#join-the-referral-program) a v dalších. Tyto stránky se zobrazují, když je program otevřený.

## Vstup do programu

1. Otevřete odkaz v e-mailu s pozvánkou. Vede na **/account/partner/invite/accept**.
2. Odkaz vás připojí k partnerské organizaci a pokračuje do portálu.

Pokud v odkazu chybí token, odkaz vypršel nebo už byl použit, zobrazí se vysvětlení. Partnerský správce může poslat novou pozvánku. Tato pozvánka patří k programu pro resellery. Do doporučovacího programu se vstupuje přímo v portálu.

## Řídicí panel, tým a profil

| Stránka | Adresa | K čemu slouží |
|---|---|---|
| Řídicí panel | `/account/partner` | Postup k další úrovni a její požadavky, upozornění, když certifikáty vyprší do 30 dnů, nedávné obchody, úspěchy a série procvičování |
| Tým | `/account/partner/team` | Členové a čekající pozvánky. Partnerští správci mohou zvát členy na pracovní e-mail (**Pozvat člena**), odebírat je (**Odebrat**) a rušit pozvánky (**Zrušit**). Ostatní členové vidí jen seznam |
| Veřejný profil | `/account/partner/profile` | Záznam ve veřejném adresáři Najít partnera. Zveřejnění je dobrovolné. Pole jsou zobrazované jméno, popis, URL loga, země, jazyky a služby. Ukládají se tlačítkem **Uložit záznam** |
| Smlouva | `/account/partner/agreement` | Resellerská smlouva v angličtině a němčině k přečtení, podpisu a stažení. Stránka se objeví, jakmile ji Rediacc otevře. Podepsat může jen vlastník nebo správce organizace a bez podpisu se nic nezastaví |

Každý záznam schvaluje správce a při změně kteréhokoli veřejného pole se vrací ke schválení. Upravovat ho může jen partnerský správce.

## Získání certifikace

1. Otevřete **/account/partner/study**. Tři větve (obchodní, technická a clusteringová) tvoří posloupnosti modulů.
2. Otevřete modul. Jeho lekce obsahuje interaktivní aktivity a tlačítko **Označit jako hotové** se odemkne, až vyzkoušíte všechny.
3. Když dokončíte moduly větve, dalším krokem je **Jít na zkoušku**.
4. Otevřete **/account/partner/exam/:track** a vyberte **Začít zkoušku**. Zkouška má 20 otázek na 30 minut. Tlačítkem **Odevzdat zkoušku** se vyhodnotí.
5. S 10 a více body zkoušku složíte a dostanete standardní certifikát. Za 17 a více bodů dostanete certifikát Pro. Po neúspěchu výsledek doporučí moduly k zopakování.

Denní procvičování na **/account/partner/drill** je pět otázek denně bez časovače. Špatná odpověď nic nestojí, u každé odpovědi se zobrazí vysvětlení a souhrn ukazuje aktuální a nejdelší sérii.

## Certifikáty

Stránka **/account/partner/certificates** uvádí certifikáty s číslem, držitelem, větví, daty a stavem. Tlačítko **Stáhnout PDF** certifikát uloží a **Kopírovat ověřovací odkaz** dá odkaz, který může otevřít kdokoli. Podle termínů prodloužení se na řídicím panelu zobrazují upozornění.

Veřejná stránka **/account/verify** kontroluje číslo certifikátu a **/account/verify/:certificateNumber** otevře rovnou výsledek. Přihlášení není potřeba. Zobrazí držitele, větev, program, stav a data, nebo uvede, že číslo nebylo nalezeno.

## Podpora prodeje

Rozcestník **/account/partner/enablement** shromažďuje argumenty a návody: co je Rediacc, krátké představení, klíčové schopnosti, průvodce první schůzkou, řešení námitek, postavení vůči konkurenci, výběr řešení, produkt versus služby a vysvětlení cen. Každé téma se otevírá na **/account/partner/enablement/:slug**.

## Vstup do doporučovacího programu

Když je program otevřený, může se organizace stát doporučujícím partnerem na **/account/partner-program/join**. Žádost může podat jen vlastník nebo správce organizace. Stránka vede pěti kroky:

1. **Země**: kde je firma registrována a ze které země se partnerská práce hlavně vykonává, a forma podnikání, OSVČ nebo firma. Obě země musí být otevřené. Když některá není, stránka to sdělí a nic se neuloží. Některé země vyžadují potvrzení nebo registrační číslo. Stránka ukáže, co v nich platí, a odpovědi se stanou součástí smlouvy.
2. **Firma**: název, web a DIČ nebo registrační číslo.
3. **Kolik vyděláte**: tabulka odměn, bonus, limit a pravidla na jedné stránce s platnými částkami.
4. **Pravidla**: pět krátkých otázek, které můžete zkoušet tolikrát, kolikrát potřebujete.
5. **Smlouva**: jméno, funkce a potvrzení oprávnění podepsat. Portál může nejprve požadovat ověření totožnosti.

Smlouva má anglické a německé znění a přepínač zobrazí jedno nebo druhé. Obě se podepisují společně a jeden soubor PDF obsahuje obě. Platí anglický text. Kde je německý text pro partnera výhodnější, může se na něj spolehnout. Vedle podpisu je jedna otázka, která není součástí smlouvy: zda smí [žebříček](#leaderboard-and-leaving-it) zobrazovat jméno. Nic není předem zvoleno a podpis funguje s odpovědí Ano i Ne.

Žádost může čekat, například na posouzení člověkem, na volné partnerské místo nebo na kontrolu DIČ. Stránka uvede důvod a další krok. Zamítnutá žádost ukáže, co napsal posuzovatel a kdy lze podat novou. Po podpisu uvítací stránka ukáže osobní odkaz a kód a nabídne podepsanou smlouvu. Partner, jehož smlouva skončila, může z domovské stránky vstoupit znovu. Kontroly proběhnou znovu, a pokud dřívější smlouvu ukončil Rediacc nebo je potřeba prověřit její historii, nejprve rozhodne člověk.

## Domovská stránka doporučení a odkaz

Stránka **/account/partner-program** je domovem doporučujícího partnera. Zobrazuje osobní odkaz a kód s tlačítky pro kopírování a připravenou zprávu, která otevřeně říká, že odesílatel dostává odměnu. Partner to uvádí všude, kde odkaz nebo kód sdílí, a neposílá nevyžádané e-maily ani nevolá bez předchozího kontaktu. Tuto stránku vidí jen vlastník nebo správce organizace. Odměny, výpověď a pravidla výplat vycházejí z podepsané verze smlouvy, takže nové částky se k partnerovi dostanou jen novým podpisem. O tento podpis požádá banner a podepsané kopie lze stáhnout tady.

Firma se počítá, když se zaregistruje přes odkaz nebo zadá kód na stránce svého předplatného. Kód se přijímá jen ve lhůtě, kterou tam portál uvádí, počítané od první registrace dané firmy, a jen před její první platbou. Firma se počítá jako jeden zákazník, i když má více účtů, například se stejným vlastníkem, firemní e-mailovou doménou nebo DIČ. Když jednu firmu přivedou dva partneři, počítá se dřívější doporučení. Zákazník uvidí upozornění se jménem partnera. Seznam doporučení ukazuje stav a dosavadní odměnu, bez soukromých údajů zákazníka.

| Stav | Význam |
|---|---|
| Registrace | Zákazník má účet. Zatím bez odměny |
| Nákup | Existuje objednávka. Odměna následuje po platbě |
| Splácí | Zákazník platí po částech a odměna roste s každou platbou |
| Uhrazeno | Zákazník zaplatil |
| Nezapočítáno | Žádná odměna. Řádek uvádí důvod, například že jiný partner byl dřív |

Pozastavený nebo ukončený partnerský účet si svůj seznam ponechá a stránka uvede, co to znamená pro odkaz.

Některá doporučení nemohou přinést odměnu, protože partner má vůči zákazníkovi i povinnost. Před první platbou proto stránka položí několik otázek, například zda partner za zákazníka rozhoduje o nákupu nebo mu za odměnu radí. Odpověď ano není obvinění. Posoudí ji člověk a promluví s partnerem. Když se něco změní, lze odpovědi vyplnit znovu. Jednou ročně se stránka také zeptá, zda většina příjmů firmy pochází od Rediacc. Kvůli této odpovědi se žádná odměna neztratí.

## Výdělky a vyúčtování

Stránka **/account/partner-program/earnings** ukazuje, co je vyděláno, co půjde do dalšího vyúčtování, co se převádí dál a co je vyplaceno, spolu s datem dalšího vyúčtování. Za každý měsíc je jedno vyúčtování a peníze přijdou nejpozději poslední den následujícího měsíce. Každé vyúčtování lze zobrazit nebo stáhnout jako PDF a oprava je uvedena s důvodem.

Odměny se počítají v amerických dolarech a vyplácejí v eurech. Vyúčtování používá poslední kurz Evropské centrální banky před svým dnem. Poté se částka v eurech nemění.

U doporučujícího partnera se částka pod nejnižší výplatou uvedenou na stránce převádí dál a nepropadá. Vyplácí se alespoň jednou ročně, s vyúčtováním za prosinec, nebo s nejbližším vyúčtováním, když o to partner na stránce požádá. U obchodního zástupce žádná nejnižší částka není.

Když zákazník dostane peníze zpět, může být odměna doporučujícího partnera nižší. Za jednoho zákazníka nikdy nepřesáhne pevný podíl z peněz, které si Rediacc ponechá. Tento podíl uvádí smlouva a malé vrácení platby často nic nezmění. Vyúčtování ukazuje, co bylo přijato, vráceno a ponecháno a jaká pak může být nejvyšší odměna. Provize obchodního zástupce je nižší jen tehdy, když důvod vrácení neležel na straně Rediacc.

Každé vyúčtování je zároveň fakturou, pokud se partner na stránce Výdělky nerozhodne posílat vlastní faktury. Od dalšího vyúčtování pak partner posílá fakturu jako PDF na contact@rediacc.com a její číslo zadá na stránce vyúčtování. Platba na toto číslo čeká.

Tlačítko **Něco je špatně** na vyúčtování pošle krátkou zprávu člověku, a to do data, které je tam uvedeno, i po platbě. Vyplacení částky na vyúčtování nezastaví. Na odpověď čeká jen část, které se dotaz týká.

**Vznést námitku** je něco jiného a kvůli nesprávné částce to potřeba není. Zákon umožňuje partnerovi vznést námitku proti vyúčtování jako faktuře. Doklad tím okamžitě přestává být fakturou a tento krok nelze na stránce vzít zpět. Částka se přesto vyplatí. Partner vystaví vlastní fakturu a její číslo zadá na stránce vyúčtování.

## Daňové a platební údaje

Karta na stránce Výdělky obsahuje právní název, adresu a zemi, DIČ nebo daňové číslo, zda se účtuje DPH, majitele účtu, IBAN a volitelně BIC. Výplata vyžaduje, aby byly tyto údaje úplné. Uložení vyžaduje ověření totožnosti. Potom se z daňového čísla a IBAN zobrazují jen poslední čtyři znaky a pole ponechané prázdné zachová uloženou hodnotu. O každé změně bankovního účtu nebo jeho majitele dostanou e-mail také vlastníci a správci organizace.

Bankovní účet musí být veden na jméno partnera nebo na název jeho firmy. Účet na jiné jméno nejprve posoudí člověk v Rediacc a partner dostane e-mail. Peníze zůstávají partnerovi. První platba na nový účet čeká nejméně dva a nejvýše sedm dní a než odejde, Rediacc partnerovi zavolá. Chrání to peníze partnera.

## Kalkulačka

Stránka **/account/partner-program/calculator** ukazuje, kolik objednávka vynese. Zadává se tarif, počet licencí, měsíční nebo roční platba a volitelná sleva. Výsledek uvede cenu za první rok, odměnu a nejvyšší částku, kterou objednávka může vynést. Doporučující partner vidí také bonusové stupně. Partner s oběma rolemi si vybere, kterou zobrazit. Reselleři si ceny vlastních nabídek stanovují v nástroji pro sestavení nabídky. Partner s podepsanou smlouvou vidí částky z její verze. Velkou objednávku od doporučeného zákazníka prodává Rediacc přímo a přináší nejvyšší odměnu, pokud tohoto zákazníka nezaregistroval dřív reseller.

## Obchodní zástupci

Obchodní zástupci vstupují na pozvání. Stránka **/account/partner-program/agent** ukazuje aktuální krok:

1. Podejte **žádost**. Uvádí se v ní počet zaměstnanců a kde si ho lze ověřit, cesta k této roli (doporučující partner, jehož zákazníci zaplatili, nebo zavedená firma), obě země a otázky k nim, údaje o firmě, několik odpovědí ke zkušenostem a reference. Obchodními zástupci jsou firmy s nejméně 3 zaměstnanci. Menší firma uvidí cestu do doporučovacího programu a nic se neuloží. Každou žádost čte člověk.
2. Absolvujte [pohovor](#agent-interview).
3. Přijměte pozvání před uvedeným datem tak, že smlouvu přečtete a podepíšete. Rediacc pak podepíše také a PDF lze stáhnout. Oba jazyky i otázka na jméno fungují stejně jako v [doporučovacím programu](#join-the-referral-program).

Aktivní zástupce najde kartu s osobním odkazem a kódem, výdělky, odkazy na vyúčtování a kalkulačku, zákazníky, materiály, které je potřeba přečíst před jednáním se zákazníky, a smlouvu. Podepsané kopie lze stáhnout. Jednou ročně krátké prohlášení potvrzuje, že práce je stále nezávislá. Nová verze smlouvy se zobrazí k přečtení a podpisu.

Někdy zákazník přijde díky práci zástupce, ale bez odkazu či kódu, nebo se na něm podílel i někdo další. Zástupce může takového zákazníka nahlásit na téže stránce, i po skončení smlouvy. Stránka se ptá na jméno, e-mailovou adresu účtu, den prvního kontaktu a na to, co zástupce udělal. Než zástupce hlášení odešle, řekne o něm kontaktní osobě u zákazníka. Rozhoduje člověk a uvede důvod. Pokud zákazník patří jinému partnerovi, může zástupce získat podíl.

## Pohovor na obchodního zástupce

Stránka **/account/partner-program/interview** je pro pozvaného uchazeče a vede na ni odkaz ze stránky zástupce. Uvítací stránka vysvětlí, co bude následovat, a před první otázkou se zobrazí text souhlasu. Odpovídat lze hlasem nebo písemně. Oba způsoby používají stejné otázky a mají stejnou váhu.

Při hovoru s uchazečem mluví AI, ne člověk. Nejprve se otestuje mikrofon a hovor lze kdykoli zastavit a pokračovat písemně. Rozepsaný text se během psaní ukládá a odeslané odpovědi nelze měnit.

Odpovědi čte a rozhoduje o nich člověk. Žádné skóre neexistuje. Odpovědi se uchovávají jako text do data uvedeného na stránce a zvuk se neukládá. Na téže stránce je lze stáhnout nebo odstranit. Pokud o žádosti ještě nebylo rozhodnuto, vrátí se k člověku, který může uchazeče pozvat na nový pohovor. Po hovoru si uchazeč může až do rozhodnutí přečíst přepsaný text a uvést, co je v něm špatně.

## Výpověď

Podepsanou smlouvu může ukončit kterákoli strana. Vlastník nebo správce podá výpověď v portálu tlačítkem **Podat výpověď** na domovské stránce doporučení nebo na stránce zástupce. Portál nejprve ukáže datum konce a může požadovat ověření totožnosti. Platí i výpověď dopisem nebo e-mailem, kterou zaznamená člověk v Rediacc. Do data konce vše pokračuje jako dřív. Výpovědní doba a pravidla pro dobu po skončení jsou ve smlouvě, která zůstává dostupná jako PDF. Obchodní zástupce, který podá výpověď, může přijít o platbu při skončení smlouvy, proto se vyplatí tuto část nejprve přečíst.

Po skončení odkaz a kód nezapočítávají nové zákazníky, seznam doporučení zůstává viditelný a vydělané odměny zůstávají. Návrat je později možný a někdy nejprve rozhodne člověk.

Účet nelze uzavřít, dokud k němu patří smlouva, dluží se mu peníze nebo ještě může vydělat odměnu od doporučeného zákazníka. Po skončení doporučovací smlouvy může vlastník na tyto odměny počkat, nebo se jich vzdát a účet ihned uzavřít. Takové rozhodnutí nelze vzít zpět. Provize obchodního zástupce se vzdát nelze, takže takový účet zůstává otevřený, dokud ještě může přijít další provize.

## Žebříček a odchod z něj

Stránka **/account/partner-program/leaderboard** ukazuje osobní pokrok a odznaky. Když se zapojí dost partnerů, přibude srovnání, pak společné mety a později prvních deset partnerů, každý s rozpětím počtu zákazníků. Jméno se zobrazí jen tehdy, když partner odpověděl ano. Všichni ostatní se zobrazují jako „Partner“. Tento seznam se spustí až po předchozím oznámení s náhledem. Stránka nikdy neukazuje peníze ani to, kdo jsou zákazníci.

Otázka na jméno přichází při podpisu. Partner si zvolí jméno k zobrazení, které se může lišit od názvu firmy. Odpověď lze na této stránce kdykoli změnit jedním kliknutím a na smlouvě ani na odměně tím nic nemění. Člověk v Rediacc může jméno odebrat, například když patří jiné firmě. Stránka pak uvede důvod a partner si může zvolit jiné.

**Opustit žebříček** odstraní partnera z toho, co vidí ostatní, okamžitě a kdykoli. Smlouva i odměny zůstávají stejné a tlačítkem **Vrátit se** se lze zapojit znovu.

## Partnerský chat

Na stránce **/account/partner-program/chat** odpovídá AI na otázky o produktu a partnerském programu z veřejné dokumentace a obchodních návodů a uvádí odkazy na zdroje. Může se mýlit, proto se vyplatí odkazované stránky zkontrolovat. Nejlépe fungují otázky v angličtině. Jména zákazníků ani tajné údaje do chatu nepatří a stránka uvádí, jak se s textem zachází. Chat je pro aktivní partnery.

## Doporučte a získejte

Stránka **/account/refer** je pro firemní zákazníky. Aktivní partner místo ní sdílí partnerský odkaz. Popisuje ji [Předplatné a licencování](/cs/docs/subscription-licensing#refer-and-earn).

## Související

- [Zákazníci, obchody a nabídky partnera](/cs/docs/partner-portal-customers)
- [Správa partnerů](/cs/docs/admin-portal-partners)
- [Předplatné a licencování](/cs/docs/subscription-licensing)
