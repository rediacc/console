---
title: Jednotné přihlášení a propojené účty
description: "Přihlášení přes Google, GitHub, Microsoft nebo GitLab, přes vlastního poskytovatele OpenID Connect dané organizace, nebo přes SAML či LDAP na vlastním serveru. Popisuje také propojené účty a to, jak se relace vážou na jednu organizaci."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: cs
sourceHash: "df304669e9657c77"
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
- Výběr jiné organizace v menu pracovního prostoru v portálu otevře novou relaci vázanou na cílovou organizaci a starou ukončí. Relace zahájená přes sociální účet se přepíná stejně. Relace z jednotného přihlášení (SSO) některé organizace přepnout nemůže a organizace, která vyžaduje vlastní přihlášení, vrací 403 `SSO_REQUIRED` s adresou URL pro přihlášení.
- Relace, kterou server odvolal, vrací 401 `SESSION_REBIND`. U relací vytvořených před zavedením této vazby je potřeba se ještě jednou přihlásit.

CLI tyto odpovědi převádí na srozumitelné zprávy. Po kterékoli z nich se znovu přihlaste příkazem `rdc auth login`, nebo použijte přihlašovací URL uvedenou ve zprávě, a příkaz zopakujte.

## Jednotné přihlášení organizace

V cloudu Rediacc může organizace přihlašovat své uživatele přes vlastního poskytovatele OpenID Connect. Jednotné přihlášení je součástí tarifů od Professional výše.

1. Vlastník nebo správce otevře v portálu stránku **Jednotné přihlášení** a zadá vydavatele, Client ID a Client secret od poskytovatele.
2. Název v URL pro přihlášení na téže stránce určuje adresu, na které se uživatelé přihlašují, `/account/login/<name>`.

Na stránce se také ověřují domény organizace pomocí záznamu TXT. SCIM, v tarifech od Business výše, umožňuje poskytovateli identity přidávat a odebírat členy. Jeho tokeny se vytvářejí přes API, protože portál pro ně zatím nemá stránku.

## SAML a LDAP na serveru ve vlastním provozu

[Server ve vlastním provozu](/cs/docs/on-premise) může přihlašovat uživatele přes firemního poskytovatele SAML nebo adresář LDAP. Cloud Rediacc nenabízí ani jedno a server ve vlastním provozu nenabízí přihlášení přes sociální účet. Jednotné přihlášení je součástí tarifů od Professional výše.

Server čte nastavení pro obojí ze svých proměnných prostředí. Pokud je nastavena jen část povinných proměnných, server se nespustí a log uvede, co chybí. Soubor compose z `rdc server install` tyto proměnné nepředává, proto se každá používaná přidá do seznamu `environment` u jeho služby `web`.

**SAML** vyžaduje `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` a `PUBLIC_SITE_URL`. Stránka pro přihlášení pak zobrazí tlačítko, které vede k poskytovateli. U poskytovatele se nastaví tyto hodnoty:

| Nastavení u poskytovatele | Hodnota |
|---|---|
| ID entity (audience) | `https://<server>/account/api/v1/auth/saml` |
| Adresa pro odpověď (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Podpis | Podepsána je asertace, nejen odpověď |
| Name ID | Trvalé (persistent). E-mailová adresa nebo dočasné (transient) ID se odmítne. |
| Atribut | E-mailová adresa, jako `email` nebo `mail` |

**LDAP** vyžaduje `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` a `LDAP_BASE_DN`. Spojení je vždy šifrované: `ldaps://`, nebo `ldap://` s `LDAP_START_TLS=true`. `LDAP_CA_CERT` určuje soukromou certifikační autoritu a `LDAP_USER_FILTER` nahrazuje vyhledávací filtr. Ten musí obsahovat `{username}`, jinak se server nespustí. Přihlášení je požadavek `POST /account/api/v1/auth/ldap/login` s `username` a `password`. Stránka pro přihlášení pro něj nemá formulář.

Pro obojí platí stejná pravidla:

- Přihlásit se mohou jen členové organizace serveru, takže novou osobu je nejprve potřeba pozvat.
- Při prvním přihlášení se e-mailová adresa od poskytovatele nebo z adresáře přiřadí ke členovi. Uživatelé nesmí mít možnost tuto adresu tam sami měnit.
- Další přihlášení se řídí trvalým ID, takže nové jméno nebo e-mailová adresa nic nemění.
- Relace končí 12 hodin po přihlášení a platí [zámek přihlašovacích údajů](/cs/docs/single-sign-on#the-credential-lock).

## Identity patří jednomu serveru

Server ve vlastním provozu si při prvním přihlášení přes SAML nebo LDAP přidělí ID a každá identita, která se tam propojí, ho nese. Identita z cloudu Rediacc nikdy nikoho nepřihlásí na serveru ve vlastním provozu ani naopak, a to ani když oba používají stejného poskytovatele identity. Kdo používá obojí, má dva samostatné účty.
