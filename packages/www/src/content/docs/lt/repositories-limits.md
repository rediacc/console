---
title: "Saugyklos išteklių ribos"
description: "Apribokite saugyklos atmintį, CPU, disko įvestį bei išvestį ir procesų skaičių ir suteikite jai RAM tomą."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: lt
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Saugyklos išteklių ribos

Pagal numatytuosius nustatymus saugykla neturi atminties, CPU ar įvesties bei išvesties ribos, todėl viena labai apkrauta saugykla gali atimti išteklius iš pagrindinio kompiuterio ir visų kitų jame esančių saugyklų. Riba galioja visai saugyklai: jos konteinerius, jos Rediaccfile funkcijas `up()` ir `down()` bei jos RAM tomą.

## Ribų nustatymas

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Parinktis | Reikšmė |
|---|---|
| `--memory-max` | Atminties riba (`10G`). Pasiekus ribą, vienas saugyklos konteineris nutraukiamas dėl atminties trūkumo (OOM), o niekas už saugyklos ribų nenutraukiama |
| `--memory-high` | Lėtinimo taškas žemiau ribos: jį viršijus, atmintis atlaisvinama intensyviau |
| `--cpu-max` | CPU riba branduoliais (`4`, `2.5`) arba procentais (`250%`) |
| `--io-max` | Disko riba: bet kuris `rbps=`, `wbps=` (baitai per sekundę), `riops=`, `wiops=` (operacijos per sekundę) poaibis |
| `--pids-max` | Procesų riba |
| `--ram-volume` | RAM tomo dydis (žr. toliau) |
| `--clear-limits` | Pašalinti visas ribas ir RAM tomą |
| `--force` | Leisti atminties ribą, mažesnę už dabartinį saugyklos naudojimą |

- Reikšmė `max` pašalina vieną ribą, pavyzdžiui, `--memory-max max` arba `--io-max wbps=max`.
- Pakeitimas veikiančiai saugyklai pritaikomas be paleidimo iš naujo.
- Pasiekus ribą, nutraukiamas tik tas konteineris, kuriame yra didžiausias procesas. Kiti konteineriai ir visos kitos saugyklos veikia toliau.
- `rdc machine status` rodo atminties naudojimą, palyginti su riba, OOM nutraukimus ir RAM tomą, taip pat įvardija kiekvieną saugyklą be atminties ribos.

## Kas gali keisti ribas

Saugyklos konteineriai, Rediaccfile ir terminalo seansai negali nei perskaityti, nei pakeisti jos ribų. DI agentui, keičiančiam pagrindinės (grand) saugyklos ribas, reikia `REDIACC_ALLOW_GRAND_REPO`, kaip ir kelio leidimui. Atšakai nieko nereikia.

Atšaka paveldi pirminės saugyklos ribas ir RAM tomą, todėl apribotos saugyklos atšaka niekada neveikia be ribų.

## RAM tomas

`--ram-volume 8G` suteikia saugyklai RAM diską kataloge `.ram` jos prijungimo vietoje. Konteineriai susieja kelią jame kaip bet kurį saugyklos kelią, pavyzdžiui, `./.ram/data:/var/lib/data`.

Jo atminties puslapiai įskaičiuojami į atminties ribą, todėl riba turi būti bent 1 GB didesnė už tomo dydį. `--memory-max 10G --ram-volume 8G` priimama, o `--memory-max 8G --ram-volume 8G` atmetama.

| Įvykis | Kas prarandama |
|---|---|
| `repo down --unmount`, planuotas paleidimas iš naujo | Viskas, ko neįrašo `down()` |
| Gedimas, elektros dingimas, neplanuotas paleidimas iš naujo | Viskas nuo paskutinio `down()` |
| Atsarginė kopija arba atšaka | Tomas nėra atvaizdo dalis. Atšakos `up()` atkuria iš paskutinio pirminės saugyklos įrašymo |

Kol tomas prijungtas, `up()` ir `down()` gauna `REDIACC_RAM_DIR`. Schema tokia: funkcijoje `up()` įrašytus duomenis atkurkite į `$REDIACC_RAM_DIR` tik tada, kai nėra `$REDIACC_RAM_DIR/.restored`, tada sukurkite šį žymeklį. Funkcijoje `down()` sustabdykite paslaugas, tada nukopijuokite duomenis į išsaugojimo katalogą saugykloje.

## Atšakos išeinantis srautas

`--egress <policy>` nustato, ką atšaka gali pasiekti tinkle: `none`, `registry`, `open` arba kableliais atskirtą serverių sąrašą. Atšakos atvaizdus atsisiunčia jos pačios Docker demonas iš žinomų konteinerių registrų pagal bet kurią politiką, išskyrus `none`. `--egress-shells bound|exempt` nurodo, ar terminalo ir VS Code apvalkalai laikosi šios politikos.

Atšaka, kuriai niekas nepriskyrė politikos, turi `registry`: pati atšaka nepasiekia nieko išorėje, o atvaizdus atsisiunčia tik jos Docker demonas. Jei atšakai reikia jungtis į išorę, nurodykite jai reikalingus adresus: `rdc repo policy set orders:test --egress api.example.com`. Jei programa atšakoje pati kreipiasi į registrą, ten turi būti nurodytas ir to registro serveris. Atšaka vis tiek gali ieškoti vardų per savo mašinos vardų serverius ir su prieigos raktu skaityti mašinos metrikas. `--egress none` nutraukia ir vardų paiešką.

Atšakoje yra tikri programos duomenys ir slaptažodžiai, todėl svarbu, kas gali atverti jos tinklą:

| Kas | Žmogus prie terminalo | DI agentas, scenarijus |
|---|---|---|
| Atskiri vardai ir atskiri adresai konteineriams | Taip | Taip, iki 16, nebent žmogus nustatė `none` |
| Visas internetas (`open`) arba rėžis, pavyzdžiui, `10.0.0.0/8` | Taip | Ne |
| Internetas pačios atšakos terminalui (`--egress-shells exempt`) | Taip | Taip |
| Leisti veikti pašto siuntėjams, planuokliams ir foninėms paslaugoms (`--workers run`) | Taip | Ne |
| Uždaryti tinklą, sulaikyti fonines paslaugas | Taip | Taip |

Agentas gali nurodyti ir tikros pašto tarnybos adresą. `rdc repo policy get orders:test` ir `rdc machine status <machine>` parodo, kas kurį adresą nurodė ir kada.

Vardas turi būti vieno serverio vardas: `com`, `github.io` ar `127.1` agentui atmetami. Agento nurodytas vardas atveria daugiausia 32 viešus adresus ir kas kelias minutes jo adresai nustatomi iš naujo. Politika veikia pagal adresus. Vardas, esantis už bendro priekinio serverio, pavyzdžiui, CDN, atveria ir kitas ten esančias svetaines.

Atšaka nepasiekia ir likusios savo pačios įrenginio dalies: nei kitos saugyklos, nei maršrutizatoriaus, nei pagrindinio kompiuterio pašto serverio. Programai, kuri kreipiasi į savo viešą vardą, pavyzdžiui, į prisijungimo puslapį adresu `auth-test.example.com`, to vardo reikia politikoje. Jei vardas veda į šį įrenginį ir jį nurodė agentas, atveriami tik 80 ir 443 prievadai. Įrenginys už savo maršrutizatoriaus (NAT) nežino savo viešo adreso, todėl ten atveriami visi to adreso prievadai. Tada atšaka gali naudotis viskuo, ką bet kuri šio įrenginio programa viešai siūlo internete, įskaitant tikrąją programą.

Politika apima konteinerius. Atšakos terminalas turi savo nuostatą: `--egress-shells bound`, kuri yra numatytoji, palieka jam tą pačią politiką. Palikite ją, kai atšakoje dirba DI agentas.

Atšakos konteineris naudoja `--network host` arba `none`. Kiti Docker tinklai atmetami, kol atšakos tinklas apribotas.

## Atšakos foninės paslaugos

Atšaka sulaiko paslaugas, kurios siunčia paštą, vykdo tvarkaraščius ar apdoroja eilę. `renet compose up` jų nepaleidžia, o Docker atmeta ir bet kokį kitą tokios paslaugos paleidimą. Jei kuriai nors `up()` reikia vienos iš jų, pavyzdžiui, per `renet compose exec worker`, ji nepavyksta ir įvardija paslaugą. Atskira komanda foninės paslaugos atvaizde vis tiek veikia, pavyzdžiui, migracija: `renet compose run worker bin/migrate`. Paslauga atpažįstama dviem būdais:

- Ji turi žymą `rediacc.park`.
- Jos pavadinime kaip atskiras žodis yra vienas iš šių: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Tinka ir daugiskaita ar skaičius po žodžio, pavyzdžiui, `mail-worker-2` ar `webhooks`. Tinka ir `mail`, po kurio eina kitas žodis, pavyzdžiui, `mail-sender`. Žodžio dalis netinka: `micronaut` veikia toliau.

Neatpažinta paslauga nesulaikoma, net jei pati siunčia paštą. Suteikite jai žymą `rediacc.park`, kad ją pažymėtumėte. Ir atvirkščiai, paslaugai, kuri turi tik foninės paslaugos pavadinimą, pavyzdžiui, pranešimų brokeriui, pavadintam `queue`, kad būtų paleista, reikia žymos `rediacc.park: none`.

`rdc repo policy set orders:test --workers run` leidžia joms veikti toje vienoje atšakoje nuo kito jos paleidimo, o `--workers held` jas vėl sulaiko. Atšakos tinklas lieka toks, kaip nustato jos politika, todėl su `registry` veikiantis pašto siuntėjas vis tiek nepasiekia jokio pašto serverio. `run` gali nurodyti tik žmogus prie terminalo. Komanda atmeta DI agentą, scenarijų ir `--yes`.

Kubernetes klasteryje kitas paleidimas vėl įjungia tuos CronJob ir fonines paslaugas, kuriuos buvo sustabdžiusi Rediacc. Kažkieno kito sustabdytas CronJob lieka sustabdytas, ir komanda jį įvardija. Atšakos tinklo politika neapima klasterio: `--egress` neturi poveikio jos pod objektams.

| Kas nutinka atšakai | Jos tinklo politika ir foninės paslaugos |
|---|---|
| Iš jos vėl sukuriama atšaka arba ji išsiunčiama į kitą įrenginį | Nauja kopija pradeda su `registry` ir `held` |
| Perkeliama su `rdc repo migrate` | Abi keliauja kartu. Kai perkelti nurodo ne žmogus, foninės paslaugos lieka sulaikytos, o atviras tinklas kartu neperkeliamas. Jei žmogus kiekviename iš dviejų įrenginių yra nustatęs vieną iš jų, galioja siauresnė nuostata |
| Paverčiama pagrindine (promote) | Programa yra originalas ir vykdo savo fonines paslaugas. Seni jos duomenys tampa atšaka su `registry` ir `held` |

## Senesne versija sukurtos atšakos

Senesne versija sukurta atšaka dar neturi politikos, o kas nors su ja galbūt dirba kasdien. Atnaujinus įrenginį, kiekviena atšaka peržiūrima vieną kartą:

| Atšaka tuo metu | Kas vyksta |
|---|---|
| Veikia | Lieka tokia, kokia yra: atvira, su savo foninėmis paslaugomis |
| Ją sustabdė gedimas ar paleidimas iš naujo, ir įjungtas jos automatinis paleidimas | Tas pats |
| Neveikia | Per kitą paleidimą gauna `registry` ir `held`, o paleidžiant pranešama, kad anksčiau ji buvo atvira |
| Neveikia, o jos pačios licencija ar įrašas įrenginyje sako, kad tai programa | Nieko, nebent jos atvaizdas rodo, kad ji nukopijuota iš programos. `rdc` ją įvardija ir per kitą paleidimą terminale paklausia |

Iš naujo paleidžiamas įrenginys nieko neperžiūri. Pati pasileidžianti atšaka veikia kaip anksčiau, kol `rdc` vėl pradeda dirbti su tuo įrenginiu.

Kol žmogus nenusprendžia dėl tokios atšakos, `rdc machine status` ir `rdc repo list` ją įvardija. Nuspręskite vieną kartą:

- `rdc repo policy set orders:test --egress open --workers run` palieka ją atvirą.
- `rdc repo policy set orders:test --egress registry --workers held` ją uždaro.

## Atšaka ar atkurta programa

Apie saugyklą, sukurtą su `rdc repo fork`, žinoma, kad ji yra atšaka. Atsarginė kopija atrodo vienodai, nesvarbu, ar iš jos atsiras kopija, ar pati programa. Kopija pradeda veikti apribota, kaip atšaka, o iš atšakos atsarginės kopijos visada atsiranda kopija. Programos atsarginės kopijos atveju `rdc backup restore` pirmiausia patikrina, ar programa vis dar yra savo įrenginyje:

| Programa | Terminale | Scenarijuje |
|---|---|---|
| Vis dar savo įrenginyje | Paklausiama. Enter reiškia kopiją | Kopija, kad niekas neišsiųstų savo pašto du kartus |
| Jos ten nebėra | Paklausiama. Enter reiškia pačią programą | Pati programa |
| Įrenginyje, kuris neatsako | Paklausiama. Enter reiškia pačią programą | Pati programa, su įspėjimu |

Tai iš anksto pasako `--lineage fork` arba `--lineage original`. Kai įrenginys neatsako, žiniatinklio konsolė prašo šio pasirinkimo, o DI agentas atmetamas. DI agentas gali pasakyti tik `fork`. Pati programa paleidžiama su atviru tinklu ir visomis savo foninėmis paslaugomis.

Saugykla, anksčiau atkurta ar įkelta į esamos programos žymą, pavyzdžiui, `orders:old`, gali būti ir viena, ir kita. Kol kas nors nepasako, kas ji yra, ji išlaiko savo tinklą ir fonines paslaugas, o kiekvienas paleidimas išveda įspėjimą. Pasakykite vieną kartą:

- `rdc repo policy set orders:old --lineage original` tikrai programai.
- `rdc repo policy set orders:old --lineage fork` kopijai.

Tai pasakyti gali tik žmogus prie terminalo. Komanda atmeta DI agentą, scenarijų ir `--yes` ir tada nieko nepakeičia. Pavadinus ją kopija, DI agentai taip pat galės ją keisti ar ištrinti kaip bet kurią kitą atšaką, todėl komanda prieš tai paklausia.

Iki tol žmogus taip pat gali apriboti jos tinklą su `--egress`. Tai, kas buvo nustatyta atšakai, galioja ir tada, kai įrenginys praranda apie ją įrašą: savo fonines paslaugas sulaikiusi atšaka jas sulaiko ir toliau.

`rdc machine status <machine>` parodo kiekvienos atšakos politiką, ar veikia jos foninės paslaugos ir kas bei kada tai nurodė. Ji įvardija kiekvieną saugyklą, dėl kurios vis dar laukiama atsakymo. Šios taisyklės galioja tam, kas nurodoma per `rdc`. Kas įrenginyje turi root teises, jų nėra saistomas, todėl root prieigą turėtų turėti tik tie, kas gali tai spręsti.

## Susiję puslapiai

- [Saugyklos](/lt/docs/repositories)
- [Saugyklos vieta ir dydis](/lt/docs/repositories-storage)
- [Paslaugos](/lt/docs/services)
