---
title: "Teisės ir galimybės"
description: "Ką gali daryti Rediaccfile funkcijos, kaip operatorius suteikia daugiau ir kurių galimybių žymų gali prašyti konteineriai."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: lt
sourceHash: "cdaecf96720e54a1"
---

# Teisės ir galimybės

`up()` ir `down()` vykdomos universalaus naudotojo (`rediacc`), o ne root, vardu smėliadėžėje, kuri riboja, kur jos gali skaityti ir rašyti. Aplinka sukuriama būtent funkcijai: puslapyje [Paslaugos](/lt/docs/services) išvardyti kintamieji, saugyklos `REDIACC_SECRET_*` reikšmės ir minimalus `PATH`. `sudo` neprieinama jokiu atveju. Įrenginys, kurio branduolyje smėliadėžės nėra, atsisako vykdyti `up()` ir `down()`, o ne vykdo jas be apribojimų.

## Kas nepavyksta ir kaip pataisyti

Kai eilutei reikia daugiau, nei leidžiama pagal numatytuosius nustatymus, ji nepavyksta su smėliadėžės klaida. Žurnalas ir CLI parodo atitinkamą Rediaccfile eilutę kartu su leidimo suteikimo komanda.

| Rediaccfile daro | Ką matote | Sprendimas |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Pašalinkite `sudo`. Veiksmui arba nereikia root, arba reikia leidimo |
| `chown` arba `rm -rf` katalogui, kuris priklauso konteineriui | `Operation not permitted` | Vykdykite veiksmą vienkartiniame konteineryje kaip root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Rašo `.env` ar kitus failus prijungtame kataloge | Veikia, failai priklauso universaliam naudotojui | Nereikia |
| Skaito apsaugotą sistemos kelią ar blokinį įrenginį | `Permission denied` | Paprašykite operatoriaus suteikti kelio leidimą |
| Tiesiogiai skaito failo tipo paslaptį | `Permission denied` | Naudokite compose `secrets:` arba env režimo paslaptį |
| `nvidia-smi` be įrenginio leidimo | Įrenginio nėra | Suteikite leidimą įrenginiui, žr. [GPU](/lt/docs/gpu) |
| `sysctl -w` | `Permission denied` | Vieną kartą nustatykite tai įrenginyje kaip administratorius |

## Suteikite daugiau prieigos

Prieigą suteikia tik operatorius, iš saugyklos išorės:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` prideda vieną kelią, tik skaitymui, nebent nurodyta `:rw`. Įrenginys atmeta kelią, kuris siekia kitą saugyklą, duomenų talpyklą ar pačios Rediacc konfigūraciją.
- `--root` vykdo funkcijas root teisėmis, jų nesumažinant. Šaltoji atsarginė kopija tokios saugyklos atsisako.
- Agentas negali suteikti `--root`, nebent operatorius nustatė `REDIACC_ALLOW_GRAND_REPO` prieš paleidžiant agentą.
- Atšaka pradžioje neturi jokio leidimo.

## Nurodykite, ko reikia Rediaccfile

Komentaro eilutė nurodo reikalavimą. Tai tik prašymas, ir jis nieko nesuteikia:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` palygina šiuos reikalavimus su suteiktais leidimais. Jei kurio nors trūksta, `up()` atmetama dar neįvykdžius nė vienos eilutės, o pranešime parodoma tiksli leidimo suteikimo komanda. `down()` to niekada netikrina, todėl pakeistas komentaras negali užblokuoti operatoriaus `repo down`. `machine converge` tokią saugyklą praleidžia kaip `needs_lifecycle_grant`.

## Galimybių žymos

Konteineriai paleidžiami su minimaliu Linux galimybių (capabilities) rinkiniu. Paslauga daugiau jų prašo compose žyma:

| Žyma | Suteikia | Kam naudoti |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU kontroliniam taškui ir atkūrimui. Parinktis `--checkpoint` šioje versijoje nepriimama. Žr. [Perkėlimo veikiant taisyklės](/lt/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` ir `/dev/net/tun` | WireGuard klientui konteineryje |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Kiekviena paslauga naudoja pagrindinio kompiuterio tinklą, todėl WireGuard tunelį apribokite konteinerio viduje esančia tinklo vardų sritimi, kad jis nekeistų pagrindinio kompiuterio maršrutų. Tokios parinktys kaip `privileged: true`, `pid: host` ir `ipc: host` atmetamos, kad ir kokios būtų žymos, o saugyklos Docker demonas į jas atsako `403`.

## Susiję puslapiai

- [Paslaugos](/lt/docs/services)
- [GPU](/lt/docs/gpu)
- [DI agentų saugumas](/lt/docs/ai-agents-safety)
