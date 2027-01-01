---
title: "GPU"
description: "Suteikite saugyklai prieigą prie GPU CDI įtaiso leidimu: peržiūrėkite įrenginio GPU, suteikite ir atšaukite leidimus, rezervuokite plokštę išimtinai ir naudokite WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: lt
sourceHash: "caa11265c095095e"
---

# GPU

Saugykla GPU pasiekia tik turėdama **įtaiso leidimą**. Įrenginys skelbia savo GPU kaip pavadintus įtaisus, o operatorius suteikia saugyklai pavadinimus, kuriuos ji gali naudoti. Saugykla be leidimo GPU negauna, o [atšaka](/lt/docs/repositories) pradedama be leidimo, net jei pirminė saugykla jį turi.

Įtaisų pavadinimai atitinka Docker 25 ir naujesnių versijų naudojamą Container Device Interface (CDI), jų forma yra `<vendor>/<class>=<device>`, pavyzdžiui, `nvidia.com/gpu=all`.

## Kaip veikia leidimas

Kiekviena saugykla turi savo Docker demoną, kuris atmeta visus aparatinės įrangos prijungimo prie konteinerio būdus, todėl `docker run` parinktimis GPU nepasieksite. Leidimas yra vienintelis kelias.

- Leidimas nurodo lygiai vieną įtaisą: `nvidia.com/gpu=all` leidžia tik šį pavadinimą, o ne `nvidia.com/gpu=0`.
- Jis įsigalioja nuo kitos Docker užklausos, demono iš naujo paleisti nereikia.
- Neteisingai parašytas pavadinimas atmetamas jau įrašant leidimą.
- Atšakoms ir kopijoms reikia savo leidimo.

## Įrenginio paruošimas

`rdc machine setup <machine>` aptinka įrenginio GPU. Jei yra NVIDIA GPU, sąranka taip pat įdiegia NVIDIA Container Toolkit, paskelbia jo įtaisus ir atnaujina juos per kiekvieną sąranką, kad jie atitiktų tvarkyklės pakeitimus.

Įtaisų pavadinimai:

- NVIDIA: `nvidia.com/gpu=all` ir po vieną pavadinimą kiekvienai plokštei.
- Bet kuris atvaizdavimo mazgas (render node), be gamintojo programinės įrangos serveryje: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` kiekvienai plokštei arba `all`. AMD skaičiavimams konteinerio atvaizde reikia ROCm bibliotekų.

## Sąrašas, leidimo suteikimas ir atšaukimas

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` rodo kiekvieną GPU su pavadinimu, tvarkyklės versija, atmintimi ir platforma (native arba WSL), visus įtaisų pavadinimus, kuriems galima suteikti leidimą, ir juos turinčias saugyklas. Pridėję `-o json` gausite visą sąrašą. Ir `grant`, ir `revoke` galima kartoti su skirtingomis `--device` reikšmėmis.

Suteikus leidimą, toje saugykloje veikia `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L`. Be leidimo komanda atmetama, o pranešime nurodomas trūkstamas leidimas. Atšauktas įtaisas lieka pas jį jau naudojančius konteinerius, kol jie paleidžiami iš naujo.

## Išimtiniai leidimai

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Išimtinis leidimas rezervuoja įtaisą vienai saugyklai: jis atmetamas, jei šį pavadinimą jau turi kita saugykla, o kol jis galioja, vėlesni to pavadinimo leidimai atmetami. Tai rezervacija, o ne planuoklė, todėl konteineriai leidimą turinčioje saugykloje plokšte vis tiek dalijasi.

## Serverio įrankiai faile Rediaccfile

Iš `up()` ar `down()` iškviestas serverio įrankis, pavyzdžiui, `nvidia-smi`, naudoja tą patį leidimą. Be jo įrankis baigiasi klaida, nes neranda įtaiso, o žurnale nurodoma leidimo komanda. Įrankiui, kuriam reikia daugiau nei įtaiso, reikia kelio leidimo, žr. [Teisės ir galimybės](/lt/docs/services-privileges).

## Rašybos būdai, kurie visada atmetami

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, tiesioginiai `/dev/dri` ar `/dev/kfd` įtaisai, susiejimai iš `/dev` ir įtaisų cgroup taisyklės atmetami, nesvarbu, ar leidimas suteiktas. Vietoj jų naudokite CDI pavadinimą (`--device nvidia.com/gpu=all`, `devices:` compose faile arba `rediacc.io/dri=renderD128`). `group_add` su `video` ar `render` priimamas, bet nieko nesuteikia.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

WSL2 aplinkoje GPU teikia Windows tvarkyklė. Įrenginys praneša, kad jo platforma yra `wsl`, o sąranka paskelbia NVIDIA įtaisus WSL forma. Windows tvarkyklės atnaujinimas perimamas kitą kartą įvykdžius `rdc machine setup`. Suteikimas, sąrašas ir atšaukimas veikia taip pat, kaip įrenginyje be WSL.

## Susiję puslapiai

- [Teisės ir galimybės](/lt/docs/services-privileges)
- [Paslaugos](/lt/docs/services)
- [Saugyklos](/lt/docs/repositories)
