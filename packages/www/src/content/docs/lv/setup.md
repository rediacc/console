---
title: "Ierīces iestatīšana"
description: "Izveidojiet konfigurāciju, reģistrējiet serveri un sagatavojiet to šifrētiem repozitorijiem."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: lv
sourceHash: "af09c2e52c2868a8"
---

# Ierīces iestatīšana

Ierīce ir serveris, kas mitina repozitorijus. Tās iestatīšanai vajag trīs komandas: izveidot konfigurāciju, reģistrēt serveri un sagatavot to. Publiskā datplūsma, krātuves aizmugursistēmas un mākoņa resursu izveide nav obligātas, un tām ir savas lapas.

## Konfigurācijas izveide

Konfigurācija ir nosaukts fails, kurā glabājas SSH iestatījumi, ierīces un repozitoriju kartējumi. Tā atrodas `~/.config/rediacc/<name>.json`; noklusējuma konfigurācija ir `rediacc.json`, un to automātiski izveido pirmajā lietošanas reizē.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Lai vēlāk nomainītu atslēgu, izpildiet `rdc config ssh set --key <path>`.

## Ierīces pievienošana

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Opcija | Apraksts |
|--------|-------------|
| `--ip <address>` | Servera IP adrese vai resursdatora nosaukums |
| `--user <username>` | SSH lietotājs, kam vajadzīgas `sudo` tiesības |
| `--port <port>` | SSH ports, pēc noklusējuma `22` |

Komanda iegūst servera SSH resursdatora atslēgas. Pēc servera pārinstalēšanas atsvaidziniet tās ar `rdc machine scan-keys server-1`. Reģistrētās ierīces parāda `rdc machine list`.

## Ierīces sagatavošana

```bash
rdc machine setup server-1
```

Komanda instalē atbilstošo Rediacc aģentu, Docker, containerd un diska šifrēšanas rīkus, izveido sistēmas lietotāju `rediacc` un sagatavo datu krātuvi šifrētajiem repozitorijiem. To var droši izpildīt atkārtoti.

| Opcija | Apraksts |
|--------|-------------|
| `--datastore-path <path>` | Datu krātuves mape serverī, pēc noklusējuma `/mnt/rediacc` |
| `--datastore-size <size>` | Piešķiramā diska daļa, pēc noklusējuma `95%`; pieņem `50G` vai `1T` |
| `--offline` | Iestatīšana no tīkla izolētā vidē: pakotņu pārvaldnieks netiek izsaukts, tāpēc Docker un tā rīkiem jau jābūt instalētiem |
| `--no-converge` | Nerestartēt repozitoriju dēmonus, kas darbojas ar vecāku izpildvides izkārtojumu |
| `--debug` | Detalizēta izvade |

Par datu krātuvju aizmugursistēmām un lieluma maiņu skatiet [Datu krātuves](/lv/docs/setup-datastore).

## Savienojuma pārbaude

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Pirmā rinda caur SSH izpilda vienu komandu serverī. `rdc doctor` pārbauda lokālos rīkus, SSH atslēgu un konfigurāciju. Kļūmes izskaidrotas lapā [Problēmu novēršana](/lv/docs/troubleshooting).

## Infrastruktūras konfigurācija

Ierīcei, kas apkalpo publisku datplūsmu, vajadzīgs bāzes domēns, publiskās adreses un TLS kontaktpersona. Tos iestata ar `rdc machine infra set` un nosūta ar `rdc machine infra push`. Opcijas un DNS darbība aprakstītas lapā [Publiskās datplūsmas iestatīšana](/lv/docs/setup-infrastructure).

## Vairākas konfigurācijas

Katrai videi turiet savu konfigurāciju un jebkurā komandā izvēlieties to ar `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` izdrukā aktīvo konfigurāciju. Vides mainīgais `REDIACC_CONFIG` izvēlas konfigurāciju visai čaulai.

## Saistītās lapas

- [Datu krātuves](/lv/docs/setup-datastore): lokālā un Ceph krātuve
- [Publiskās datplūsmas iestatīšana](/lv/docs/setup-infrastructure): domēni, TLS un DNS
- [Serveru izveide mākonī](/lv/docs/setup-cloud-provisioning): serveru izveide pie pakalpojumu sniedzēja
- [Prasības](/lv/docs/requirements): atbalstītās serveru operētājsistēmas
- [Repozitoriji](/lv/docs/repositories): nākamais solis
