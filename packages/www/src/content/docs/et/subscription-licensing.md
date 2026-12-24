---
title: Tellimus ja litsentsid
description: "Kuidas plaanid, masinad ja hoidla litsentsid kokku sobivad ning kuidas litsentsimist CLI-st kontrollida ja värskendada."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: et
sourceHash: "f6db5aca9d764765"
sourceCommit: "fbfd598a3b52a1d50ac4f84ee4ff5f6b23a50839"
---

# Tellimus ja litsentsid

Litsentsimine otsustab, mitu masinat tellimus katab ja kas hoidlat tohib luua, selle suurust muuta või sellest varukoopiat teha. Koostööd teeb kolm osa. Kontoserver allkirjastab litsentse ja jälgib kasutust. `rdc` töökohas taotleb litsentse ja paigaldab need SSH kaudu masinatesse. Iga masina Rediacci agent kontrollib paigaldatud litsentsi kohapeal, kutsumata kontoserverit.

## Kaks piirangu liiki

- **Litsentsid** katavad masinaid: igaüks kuni 5 samal ajal. Lisatud masin on esimesed 7 päeva tasuta. Vaata [Masinad ja klastrid](/et/docs/subscription-licensing-slots).
- **Hoidla litsentsid** on allkirjastatud failid, mis volitavad ühte hoidlat ühes masinas. Need kannavad plaani piiranguid ja aegumist. Vaata [Mida iga toiming vajab](/et/docs/subscription-licensing-operations).

Plaani piirangud pärinevad ühest tabelist jagatud paketis ning test tagab, et [hinnalehe](/et/pricing) ujuvlitsentside ja meeskondade lahtrid vastavad samale tabelile.

| Pakett | Ujuvlitsentsid | Masinad | Hoidla suurus (GB) | Seadistusi kuus | Kasutajad | Hoidlad | Protsessoreid masina kohta |
|---|---|---|---|---|---|---|---|
| Tasuta litsents | 1 | Piiramata arv | 3 | 0 | 1 | 1 | 16 |
| Tasuta | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 kuni {{limit:PROFESSIONAL.floatingMax}} | 5 litsentsi kohta | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 kuni {{limit:BUSINESS.floatingMax}} | 5 litsentsi kohta | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Piiranguta | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ja rohkem | 5 litsentsi kohta | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Piiranguta | Piiranguta | Piiranguta |

Enterprise paketi hoidla suurus ja seadistusi kuus on vaikeväärtused, mida Enterprise pakkumine saab tõsta.

## Kuidas hoidlakäsk litsentsitakse

1. Logi sisse käsuga `rdc auth login`.
2. Käivita hoidlakäsk, näiteks `rdc repo create` või `rdc repo up`.
3. Kui nõutav litsents puudub või on aegunud, taotleb `rdc` kontoserverilt uue.
4. `rdc` kirjutab allkirjastatud litsentsi masinasse, mis kontrollib selle kohapeal enne toimingu jätkumist.

Esimene litsentsitud toiming, mis litsentsi ei leia, algatab interaktiivses terminalis autoriseerimise üleandmise: CLI prindib URL-i, proovib brauseri avada ja proovib pärast kinnitust üks kord uuesti. Mitteinteraktiivsed keskkonnad ei oota kunagi brauserit. Need vajavad selle asemel ulatatud tokenit:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Töötab ka muutujate `REDIACC_TOKEN` ja `REDIACC_ACCOUNT_SERVER` seadmine keskkonnas. Ulata token toiminguteks, mida automatiseering vajab. Töökoha ja serveri jaotuse kohta vaata [CLI ja serveriagent](/et/docs/rdc-vs-renet).

<a id="license-check"></a>

## Mida litsentsikontroll saadab

`rdc` küsib kontoserverilt litsentsi, kui rakendus luuakse, kopeeritakse, teisaldatakse või taastatakse. Masin uuendab seda ise, umbes iga 30 päeva järel või koopia puhul umbes iga 4 päeva järel. Töötavad rakendused seda ühendust ei vaja.

| Saadetakse | Eesmärk | Säilitatakse |
|---|---|---|
| Masina kood: räsi riistvara ID-st, süsteemi ID-st ja võrgukaartide aadressidest | Siduda litsents masinaga ja lugeda masinaid | 13 kuud pärast viimast kasutust |
| CPU-de arv | Kontrollida paketi masinasuurust | 400 päeva |
| Rakenduse ja selle originaali ID, kas tegu on originaali või koopiaga, ning soovitud suurus | Väljastada õige litsents | Litsentsiajaloos 13 kuud pärast rakenduse viimast litsentsi või sama kaua kui ajalugu, kui rakendusele pole organisatsiooni salvestatud. Ülejäänu 400 päeva |
| Rakenduse ID koos organisatsiooniga, kellele see kuulub | Kliendi enda andmete taastamine igal ajal ja kaitse väärkasutuse eest | Seni kuni konto on olemas, seejärel 24 kuud ID kontrollsumma ilma kontota. Free License puhul pole ID-l lõppkuupäeva: üks selline litsents rakenduse kohta |
| Salvestuse ID | Siduda litsents sellega | 400 päeva |
| Rakendustel, mis ei ole üks krüptitud ketas, näiteks Kubernetes: salvestuse tüüp, suurus, muutmisaeg ja pääsuõigused. Muidu krüptitud ketta ID | Märgata mujal kasutatavat litsentsi | Ei säilitata |
| Sisse logitud konto | Teada, kes küsis | 400 päeva |
| Kas töö on uus või taastamine ja millise rakenduse oma | Taastamine ei oota kunagi | Ei säilitata |
| Kas `rdc` töötab tehisintellekti agendi jaoks | Masin märgitakse agendi omaks | Sama kaua kui masin |
| Uuendamisel praegune litsents või selle kuupäevad | Tõendada uuendamist ja jätta vahele see, mille aeg pole käes | Ei säilitata |
| `rdc` versioon | Keelduda liiga vanadest versioonidest | Ei säilitata. Free License puhul 3 aastat koos nõustumisega |
| Ainult Free License puhul nõustumine tingimustega | Tõend | 3 aastat |

IP-aadressi litsentsiga ei salvestata. Free License puhul säilitatakse selle võtmega räsi 72 tundi.

Litsentsipäring ei sisalda masinate ja rakenduste nimesid ega failide sisu. Eraldi kirjutab `rdc` teie organisatsiooni [tegevuslogi](/et/docs/account-security-activity): masina ja rakenduse nimi, käsk, selle tulemus ja veatekst, mida säilitatakse kolm kuud. [Oma kontoserveri](/et/docs/on-premise) puhul suhtlevad masinad ainult selle serveriga.

## Prooviperiood ja tasuta paketi tagavara

Uued registreerijad alustavad 14-päevast tasuta prooviperioodi Professionali või Businessi plaanil. Krediitkaart küsitakse registreerimisel ja esimene tasu tuleb alles prooviperioodi lõppedes, seega ei maksa selle enne tühistamine midagi. Kliendi kohta on saadaval üks prooviperiood.

Tasuta pakett (registreeritud konto tasuta) on püsiv põhi ja seda ei pakuta registreerimisvalikuna. Konto jõuab sinna, kui tellimus lõpeb: tühistatud prooviperiood, tühistatud tasuline plaan või ebaõnnestunud makse. Enne prooviperioodi mudelit loodud kontod säilitavad oma ligipääsu tasuta paketile. Töötavad hoidlad töötavad edasi pärast tellimuse lõppu. Mis peatub ja millal, vaata [Mida iga toiming vajab](/et/docs/subscription-licensing-operations).

Edge'i kanalil olevad kontod töötavad tasuta paketil kahekordsete piirangutega ega saa tasulisi plaane osta. Vaata [Väljalaskekanalid](/et/docs/release-channels).

## Litsentside kontrollimine ja värskendamine

Näita tellimuse olekut või ühe masina olekut:

```bash
rdc plan status
rdc plan status -m <machine>
```

Värskenda ühe hoidla litsentsi masinas:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Viide `--repo` peab lahenduma kohalikus `rdc` konfiguratsioonis. Hoidlast, mis on masinas leitud, kuid puudub konfiguratsioonis, teatatakse tõrkena. Paigaldatud litsentsi üksikasjade, uuenduse oleku kaasa arvatud, jaoks käivita `rdc machine status <machine> --licenses`.

## Prooviversiooni litsentsid

Konto seadete vahekaart Trials (**/account/eval-licenses**) loetleb organisatsioonile väljastatud prooviversiooni litsentse, tavaliselt Rediacci partneri poolt kontseptsiooni tõestuse jaoks. Iga rida näitab väljaannet, väljastuskuupäeva, aegumist koos allesjäänud päevadega ja olekut. **Download** salvestab aktiivse prooviversiooni litsentsifaili ja on pärast aegumist keelatud. Aegumine on kõva peatus. E-posti hoiatused järgivad prooviversiooni aegumise eelistust lehel [Portaali teated ja e-posti teavitused](/et/docs/portal-notifications).

## Seotud

- [Masinad ja klastrid](/et/docs/subscription-licensing-slots)
- [Mida iga toiming vajab](/et/docs/subscription-licensing-operations)
- [Litsentsi uuendamine masinates](/et/docs/subscription-licensing-renewal)
- [Litsentsiahelad ja delegeerimine](/et/docs/license-chain)
- [Kohapealne paigaldus](/et/docs/on-premise)
