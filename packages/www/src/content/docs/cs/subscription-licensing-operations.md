---
title: "Co která operace potřebuje"
description: "Které operace s repozitářem vyžadují platnou licenci, co funguje dál po skončení předplatného a jak se řeší chyby licencování."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: cs
sourceHash: "2aae94fb62c6febe"
---

# Co která operace potřebuje

Licence repozitáře váže jeden repozitář k jednomu stroji a jednomu předplatnému. Operace se kontrolují na jedné ze čtyř úrovní a úroveň rozhoduje, co prošlá licence nebo zaniklé předplatné zastaví.

| Úroveň | Operace | Kontrola platnosti |
|---|---|---|
| Provisioning | `repo create`, `repo fork`, `repo commit` | Ano, a nejprve se vydá licence |
| Full | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, plánované zálohy | Ano |
| Operate | `repo up`, `repo up --all`, `repo exec`, automatické spouštění po restartu | Ne |
| None | `repo down`, `repo delete`, výpisy a příkazy jen pro čtení | Licence není potřeba |

Podpisy, vazba na stroj a vazba na repozitář se vynucují na všech úrovních. Na úrovni Operate se uvolňují jen časová okna, takže prošlá licence nikdy nemůže zabránit spuštění ani vypnutí repozitáře.

Stroj nad limitem tarifu nepřijímá novou práci; to, co běží, pokračuje. Viz [Stroje a clustery](/cs/docs/subscription-licensing-slots).

## Po skončení předplatného

Běžící repozitáře fungují dál. Pro všechno ostatní platí dvě pravidla:

- **Operace, které potřebují server účtů**, se zastaví okamžitě, protože server odmítne podepsat: `create`, `fork` a každé obnovení údajů nebo prodloužení licence.
- **Operace, které potřebují jen platnou nainstalovanou licenci**, fungují dál, dokud její platnost definitivně neskončí: `resize`, `expand` a přenos záloh. Platnost licence repozitáře definitivně končí 60 dní po datu konce předplatného. Licence forku platí nejvýše 7 dní, takže stroje s velkým počtem forků spoléhají na [samostatné prodlužování](/cs/docs/subscription-licensing-renewal).

Zaniklé předplatné tedy okamžitě zastaví růst počtu repozitářů a po 60 dnech i zvětšování těch existujících.

## Stroje bez připojení

Ověření probíhá na stroji, takže běžící příkazy nepotřebují spojení se serverem účtů. Ověřování podpisů nelze vypnout. Prošlou licenci je nutné před `resize` nebo `expand` nahradit, buď z pracovní stanice, nebo tak, že si ji stroj prodlouží sám.

## Přesun virtuálního stroje

ID stroje se odvozuje z identifikátorů hardwaru a změní se, když poskytovatel virtuální stroj přemigruje. Licence je přijímána 40 dní ode dne vydání, i když ID stroje už nesouhlasí. Obnovení v této době ji sváže s novým ID. U tarifu poskytovaného bezplatně organizaci, která nikdy neplatila, je tato lhůta 72 hodin. V této době běží repozitáře dál bez ručního zásahu a po obnovení se přesunutý stroj pro [počet strojů](/cs/docs/subscription-licensing-slots) počítá jako tentýž stroj. Zkontrolujete to pomocí `rdc machine status <machine> --system --licenses`.

## Zotavení z chyb

| Výsledek | Chování |
|---|---|
| `missing` | `rdc` v případě potřeby provede autorizaci, obnoví licence a jednou to zkusí znovu. Při prvním použití v datovém úložišti, které právě vzniklo jako fork, je to běžné |
| `expired` | `rdc` obnoví licence a jednou to zkusí znovu |
| `machine_mismatch` | Selže; nechte licenci vydat znovu z aktuálního stroje |
| `repository_mismatch` | Selže; obnovte licence výslovně pomocí `rdc plan refresh` |
| `identity_mismatch` | Selže; repozitář neodpovídá nainstalované licenci, například u souboru zkopírovaného z jiného datového úložiště |
| `invalid_signature`, `sequence_regression` | Selže jako problém integrity |
| `cert_expired` | Selže každá operace úrovní Provisioning a Full, zatímco `repo up` a automatické spouštění fungují dál. Prodlužte delegační certifikát |
| `cert_invalid` | Selže; po nápravě porušeného limitu nechte certifikát vydat znovu |

Neúspěšné případy neubírají účtu volání pro obnovení ani vydání licencí.

## Související

- [Předplatné a licencování](/cs/docs/subscription-licensing)
- [Řetězec licencí a delegace](/cs/docs/license-chain)
- [Repozitáře](/cs/docs/repositories)
