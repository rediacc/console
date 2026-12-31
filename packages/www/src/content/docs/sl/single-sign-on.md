---
title: Enotna prijava in povezani računi
description: "Prijava z računom Google, GitHub, Microsoft ali GitLab, prek lastnega ponudnika OpenID Connect organizacije ali prek SAML oziroma LDAP na lastnem strežniku. Opisani so tudi povezani računi in to, kako seje ostanejo vezane na eno organizacijo."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: sl
sourceHash: "df304669e9657c77"
---

# Enotna prijava in povezani računi

Prijava prek družbenih računov omogoča, da pridete v portal z obstoječim računom Google, GitHub, Microsoft ali GitLab. Na voljo je v vsakem paketu. Ponudnik je na strani za prijavo prikazan samo, če ga ima strežnik nastavljenega.

## Prijava prek družbenih računov

1. Na strani za prijavo izberite gumb **Nadaljuj s ponudnikom** z imenom želenega ponudnika.
2. Ponudnik prosi za privolitev in vas vrne na Rediacc.
3. Kratka potrditvena stran na **/account/sso/continue** dokonča prijavo.

Vsak ponudnik mora jamčiti za e-poštni naslov, račun ponudnika, ki tega ne more, pa je zavrnjen:

- **Google.** E-poštni naslov mora biti preverjen.
- **GitHub.** Račun mora imeti preverjen primarni e-poštni naslov in biti star vsaj 7 dni.
- **Microsoft.** Sprejeti so osebni in službeni računi. Račun se prepozna po identifikatorju najemnika (tenant) in objekta, zato ista oseba v dveh najemnikih šteje kot dva računa.
- **GitLab.** E-poštni naslov mora biti potrjen na gitlab.com.

Račun se prepozna po stalnem identifikatorju pri ponudniku in nikoli po e-poštnem naslovu, zato sprememba naslova pri ponudniku ne spremeni, kateri uporabniški račun Rediacc odpre.

## Povezovanje z obstoječim uporabniškim računom

Če se e-poštni naslov ponudnika ujema z obstoječim uporabniškim računom Rediacc, se nič ne poveže samodejno. Povezava se dokonča šele, ko je izpolnjen eden od teh pogojev:

- Brskalnik že ima sejo tega računa.
- Vnesete 6-mestno kodo, poslano na e-poštni naslov računa.

Če za e-poštni naslov še ni uporabniškega računa, se ta ustvari tam, kjer je registracija odprta, naslov pa se označi kot potrjen. Iz [zaprte države](/sl/docs/installation#closed-countries) se račun ne ustvari. V državi, kjer je uporabniški račun namenjen samo za delo, se s prijavo prek družbenega računa ne ustvari: prva registracija zahteva e-poštni naslov in potrditev, da gre za uporabo pri delu. Pri namestitvi v načinu za podjetje je registracija zaprta, prijava prek družbenih računov pa ostane izklopljena, dokler je lastnik ne omogoči.

**Nastavitve** naštejejo povezane račune. Odklop konča vsako sejo, prijavljeno prek tega ponudnika. Edine preostale poti za prijavo ni mogoče odklopiti, zato najprej dodajte geslo ali drugega ponudnika.

## Zaklep poverilnic

Seja, začeta z družbenim računom, ni seja s poverilnicami. Zahteva za spremembo gesla, registracijo ključa za dostop, vklop ali izklop dvofaktorskega preverjanja pristnosti, spremembo e-poštnega naslova, poseg v obnovitveno gradivo ali odklop računa je zavrnjena s 403 `LOCAL_FACTOR_REQUIRED`, dokler seja ne potrdi lokalnega faktorja. Nova koda iz aplikacije za preverjanje pristnosti ali preverjanje ključa za dostop v isti seji odpravi zaklep za 10 minut. Povezava za prijavo ali geslo ne štejeta, potrditev v drugi seji pa ne odpre ničesar.

Seje z družbenim računom se poleg tega končajo 12 ur po prijavi, ne glede na dejavnost.

## Seje, vezane na organizacijo

Vsaka seja pripada eni organizaciji, ki jo izberete ob prijavi. Če je organizacij več in ni navedena nobena, se seja veže na nazadnje uporabljeno.

- Zahteva, ki navede drugo organizacijo, vrne 403 `ORG_SESSION_MISMATCH`, portal pa zaklene vse odklenjene shrambe konfiguracij.
- Če v meniju delovnega prostora v portalu izberete drugo organizacijo, se odpre nova seja, vezana na izbrano organizacijo, stara pa se konča. Seja, začeta z družbenim računom, preklopi na enak način. Seja iz enotne prijave organizacije ne more preklopiti, organizacija, ki zahteva lastno prijavo, pa odgovori 403 `SSO_REQUIRED` s svojim URL za prijavo.
- Seja, ki jo je strežnik preklical, vrne 401 `SESSION_REBIND`. Pri sejah, ustvarjenih pred uvedbo te vezave, se je treba še enkrat prijaviti.

CLI te odgovore pretvori v razumljiva sporočila. Po takem sporočilu se z `rdc auth login` prijavite znova ali uporabite URL za prijavo iz sporočila in ponovite ukaz.

## Enotna prijava organizacije

V oblaku Rediacc lahko organizacija svoje ljudi prijavlja prek lastnega ponudnika OpenID Connect. Enotna prijava je del paketov od Professional navzgor.

1. Lastnik ali skrbnik v portalu odpre **Enotna prijava** in vnese izdajatelja, ID odjemalca in skrivnost odjemalca pri ponudniku.
2. Ime v URL za prijavo na isti strani določa naslov, na katerem se ljudje prijavljajo: `/account/login/<name>`.

Na tej strani se z zapisom TXT preverijo tudi domene organizacije. SCIM, v paketih od Business navzgor, ponudniku identitete omogoča dodajanje in odstranjevanje članov. Njegovi žetoni se ustvarijo prek API, saj portal zanje še nima strani.

## SAML in LDAP na lastnem strežniku

Na [lastni strežnik](/sl/docs/on-premise) se je mogoče prijaviti prek ponudnika SAML ali imenika LDAP samega podjetja. Oblak Rediacc ne ponuja nobenega od tega, lastni strežnik pa ne ponuja prijave prek družbenih računov. Enotna prijava je del paketov od Professional navzgor.

Strežnik nastavitve za oboje prebere iz svojih okoljskih spremenljivk. Če so nastavljene le nekatere od obveznih spremenljivk, se strežnik ne zažene, dnevnik pa navede, kaj manjka. Datoteka compose iz `rdc server install` teh spremenljivk ne posreduje, zato se vsaka uporabljena doda na seznam `environment` njene storitve `web`.

**SAML** potrebuje `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` in `PUBLIC_SITE_URL`. Stran za prijavo nato prikaže gumb, ki vodi k ponudniku. Ponudnik se nastavi s temi vrednostmi:

| Nastavitev pri ponudniku | Vrednost |
|---|---|
| ID entitete (Entity ID, audience) | `https://<server>/account/api/v1/auth/saml` |
| Naslov za odgovor (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Podpis | Podpisana je trditev (assertion), ne le odgovor |
| Name ID | Trajen (persistent). E-poštni naslov ali začasen (transient) ID se zavrne. |
| Atribut | E-poštni naslov, kot `email` ali `mail` |

**LDAP** potrebuje `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` in `LDAP_BASE_DN`. Povezava je vedno šifrirana: `ldaps://` ali `ldap://` z `LDAP_START_TLS=true`. `LDAP_CA_CERT` navede zasebnega overitelja potrdil, `LDAP_USER_FILTER` pa nadomesti iskalni filter. Ta mora vsebovati `{username}`, sicer se strežnik ne zažene. Prijava je zahteva `POST /account/api/v1/auth/ldap/login` s poljema `username` in `password`. Stran za prijavo zanjo nima obrazca.

Za oboje veljajo ista pravila:

- Prijavljajo se samo člani organizacije strežnika, zato se nova oseba najprej povabi.
- Ob prvi prijavi se e-poštni naslov od ponudnika ali iz imenika poveže s članom. Ljudje tam tega naslova ne smejo moči sami spremeniti.
- Pri poznejših prijavah se uporablja trajni ID, zato novo ime ali e-poštni naslov ničesar ne spremeni.
- Seja se konča 12 ur po prijavi, velja pa tudi [zaklep poverilnic](/sl/docs/single-sign-on#the-credential-lock).

## Identitete pripadajo enemu strežniku

Lastni strežnik si ob prvi prijavi SAML ali LDAP dodeli ID in vsaka tam povezana identiteta ga nosi. Z identiteto iz oblaka Rediacc se nikoli ni mogoče prijaviti na lastni strežnik in obratno, tudi če oba uporabljata istega ponudnika identitete. Oseba, ki uporablja oba, ima dva ločena uporabniška računa.
