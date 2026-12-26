---
title: "Diegimas savo serveriuose: be interneto ir CLI"
description: "Įdiekite serverį izoliuotame nuo tinklo įrenginyje ir diekite bei atnaujinkite CLI iš savo serverio."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: lt
sourceHash: "80255c0fef27d0d8"
---

# Diegimas savo serveriuose: be interneto ir CLI

Nuo tinklo izoliuoti įrenginiai įdiegiami iš kitur sukurto pasirašyto paketo. Kai serveris veikia, CLI galima įdiegti iš jo ir nurodyti jai atsinaujinti iš jo. Apie įprastą diegimą žr. [Diegimas savo serveriuose](/lt/docs/on-premise).

## Diegimas izoliuotame nuo tinklo įrenginyje

1. Įrenginyje, turinčiame interneto prieigą, sukurkite paketą:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Komanda išveda pasirašytojo kontrolinį kodą. Perduokite jį į izoliuotą pusę kitu keliu nei paketą.

2. Perkelkite paketą į darbo kompiuterį, iš kurio pasiekiamas įrenginys, ir pradėkite diegimą:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Diegimas patikrina paketą, nesikreipia į jokius išorinius šaltinius ir sustoja ties licencijavimo žingsniu. Jis įrašo sertifikato užklausos failą. Be interneto veikia tik `--tls byo`.

3. Įrenginyje, kuris turi interneto ryšį ir kuriame prisijungta prie paskyros, sukurkite sertifikatą:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Pakartokite 2 žingsnio diegimą su `--cert cert.json`.

Atnaujinama taip pat, su `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## CLI diegimas iš serverio

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Scenarijus atsisiunčia CLI iš serverio, perskaito iš serverio atnaujinimų kanalą ir įrašo numatytąją konfigūraciją, nukreiptą į jį. Tada `rdc update` tikrina serverį. Kanalo kintamojo nereikia.

Neturėdami interneto prieigos, nustatykite ir laidų vietą, kad atnaujinimai ateitų iš serverio, o ne iš viešo CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Kelių serverių naudojimas

Vardinės konfigūracijos atskiria aplinkas. Kiekviena saugo savo paskyrų serverio URL ir API žetoną, todėl perjungus konfigūraciją pasikeičia visas kontekstas.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Kintamieji

| Kintamasis | Kas naudoja | Paskirtis |
|---|---|---|
| `REDIACC_SERVER_URL` | Diegimo scenarijus | Paskyrų serverio URL |
| `REDIACC_RELEASES_URL` | Diegimo scenarijus, atnaujinimo programa | Laidų galinis adresas. Numatytasis: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Diegimo scenarijus | Pakeisti iš serverio nustatytą atnaujinimų kanalą |
| `REDIACC_ACCOUNT_SERVER` | CLI | Pakeisti paskyrų serverį visoms komandoms |
| `REDIACC_UPDATE_CHANNEL` | CLI | Pakeisti `rdc update` kanalą |

Serverio viešąjį šifravimo raktą, mažiausią palaikomą CLI versiją ir atnaujinimų kanalą CLI sužino iš paties serverio, todėl reikia tik serverio URL.

## Susiję puslapiai

- [Diegimas savo serveriuose](/lt/docs/on-premise)
- [Licencijavimas savo serveriuose](/lt/docs/on-premise-licensing)
- [Laidų kanalai](/lt/docs/release-channels)
