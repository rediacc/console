---
title: Jednotné přihlášení a propojené účty
description: Přihlaste se přes Google, GitHub, Microsoft nebo GitLab, propojte tyto účty s jedním účtem Rediacc a zjistěte, jak relace zůstávají vázané na jednu organizaci.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: cs
sourceHash: "8e3fac202dd4dc98"
---

# Jednotné přihlášení a propojené účty

Přihlášení přes sociální účty umožňuje vstoupit do portálu se stávajícím účtem Google, GitHub, Microsoft nebo GitLab. Je dostupné ve všech tarifech. Poskytovatel se na přihlašovací stránce zobrazí jen tehdy, když ho má server nastaveného.

## Přihlášení přes sociální účet

1. Na přihlašovací stránce vyberte **Pokračovat přes** a poskytovatele.
2. Poskytovatel vás požádá o souhlas a vrátí vás do Rediacc.
3. Přihlášení dokončí krátká potvrzovací stránka **/account/sso/continue**.

Každý poskytovatel musí ručit za e-mailovou adresu a účet u poskytovatele, který to nedokáže, je odmítnut:

- **Google.** E-mail musí být ověřený.
- **GitHub.** Účet potřebuje ověřený primární e-mail a musí být starý alespoň 7 dní.
- **Microsoft.** Přijímají se osobní i pracovní účty. Účet se identifikuje podle tenanta a ID objektu, takže stejná osoba ve dvou tenantech se počítá jako dva účty.
- **GitLab.** E-mail musí být potvrzený na gitlab.com.

Účet se identifikuje podle stálého ID od poskytovatele, nikdy podle e-mailu, takže změna e-mailu u poskytovatele nezmění, který účet Rediacc se otevře.

## Propojení se stávajícím účtem

Když se e-mail od poskytovatele shoduje se stávajícím účtem Rediacc, nic se nepropojí automaticky. Propojení se dokončí až po jedné z těchto možností:

- V prohlížeči už běží relace daného účtu.
- Zadáte 6místný kód zaslaný na e-mailovou adresu účtu.

Pro e-mail bez účtu se účet vytvoří tam, kde je otevřená registrace, a e-mail se označí jako ověřený. Z [uzavřené země](/cs/docs/installation#closed-countries) se žádný účet nevytvoří. V zemi, kde je účet určen jen k pracovnímu použití, se přihlášením přes sociální účet žádný účet nevytvoří: první registrace vyžaduje e-mailovou adresu a potvrzení pracovního použití. V instanci ve firemním režimu je registrace uzavřená a přihlášení přes sociální účty zůstává vypnuté, dokud ho vlastník nezapne.

**Nastavení** obsahuje seznam propojených účtů. Zrušení propojení ukončí všechny relace, které se přes daného poskytovatele přihlásily. Poslední zbývající způsob přihlášení odpojit nelze, proto nejprve přidejte heslo nebo jiného poskytovatele.

## Zámek přihlašovacích údajů

Relace zahájená přes sociální účet není relací ověřenou vlastními přihlašovacími údaji. Požadavek na změnu hesla, registraci přístupového klíče, nastavení nebo vypnutí dvoufaktorového ověřování, změnu e-mailu, zásah do obnovovacích údajů nebo odpojení účtu je odmítnut s 403 `LOCAL_FACTOR_REQUIRED`, dokud relace neprokáže místní faktor. Nový kód z ověřovací aplikace nebo ověření přístupovým klíčem ve stejné relaci zámek uvolní na 10 minut. Přihlašovací odkaz ani heslo se nepočítají a ověření z jiné relace nic nepovolí.

Relace přes sociální účet navíc končí 12 hodin po přihlášení bez ohledu na aktivitu.

## Relace vázané na organizaci

Každá relace patří jedné organizaci, zvolené při přihlášení. Pokud máte více organizací a žádnou neuvedete, relace se naváže na tu, kterou jste použili naposledy.

- Požadavek, který uvádí jinou organizaci, vrací 403 `ORG_SESSION_MISMATCH` a portál zamkne každé odemčené úložiště konfigurací.
- Výběr jiné organizace v menu pracovního prostoru v portálu otevře novou relaci vázanou na cílovou organizaci a starou ukončí. Relace přes sociální účet přepnout nemůže a organizace, která vyžaduje vlastní přihlášení, vrací 403 `SSO_REQUIRED` s adresou URL pro přihlášení.
- Relace, kterou server odvolal, vrací 401 `SESSION_REBIND`. U relací vytvořených před zavedením této vazby je potřeba se ještě jednou přihlásit.

CLI tyto odpovědi převádí na srozumitelné zprávy. Po kterékoli z nich se znovu přihlaste příkazem `rdc auth login`, nebo použijte přihlašovací URL uvedenou ve zprávě, a příkaz zopakujte.
