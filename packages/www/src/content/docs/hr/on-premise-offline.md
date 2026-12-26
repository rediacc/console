---
title: "Instalacija bez pristupa internetu i CLI"
description: "Instalirajte poslužitelj na stroj bez pristupa internetu te instalirajte i ažurirajte CLI s vlastitog poslužitelja."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: hr
sourceHash: "80255c0fef27d0d8"
---

# Instalacija bez pristupa internetu i CLI

Strojevi bez pristupa internetu instaliraju se iz potpisanog paketa izrađenog drugdje. Kada poslužitelj radi, CLI se može instalirati s njega i podesiti da se s njega ažurira. Za standardnu instalaciju pogledajte [Instalacija na vlastitoj infrastrukturi](/hr/docs/on-premise).

## Instalacija na stroj bez pristupa internetu

1. Na stroju s pristupom internetu izradite paket:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Naredba ispisuje otisak potpisnika. Prenesite ga na odvojenu stranu drugim putem, a ne zajedno s paketom.

2. Premjestite paket na radnu stanicu koja dolazi do stroja i pokrenite instalaciju:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Instalacija provjerava paket, ne povezuje se ni s čim izvana i zaustavlja se kod koraka licenciranja. Zapisuje datoteku sa zahtjevom za certifikat. Izvanmrežno radi samo `--tls byo`.

3. Na stroju s pristupom internetu na kojem ste prijavljeni izdajte certifikat:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Ponovno pokrenite instalaciju iz koraka 2 s `--cert cert.json`.

Nadogradite na isti način, naredbom `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Instalacija CLI-ja s poslužitelja

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Skripta preuzima CLI s poslužitelja, s poslužitelja čita kanal ažuriranja i zapisuje zadanu konfiguraciju koja pokazuje na njega. `rdc update` tada provjerava poslužitelj. Nije potrebna varijabla za kanal.

Bez pristupa internetu postavite i lokaciju izdanja, kako bi ažuriranja dolazila s poslužitelja, a ne s javnog CDN-a:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Upotreba više poslužitelja

Imenovane konfiguracije drže okruženja odvojenima. Svaka pohranjuje vlastiti URL poslužitelja korisničkih računa i API token, pa se prebacivanjem konfiguracije prebacuje cijeli kontekst.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Varijable

| Varijabla | Koristi je | Namjena |
|---|---|---|
| `REDIACC_SERVER_URL` | Instalacijska skripta | URL poslužitelja korisničkih računa |
| `REDIACC_RELEASES_URL` | Instalacijska skripta, ažurator | Krajnja točka izdanja. Zadano: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Instalacijska skripta | Nadjačava kanal ažuriranja otkriven s poslužitelja |
| `REDIACC_ACCOUNT_SERVER` | CLI | Nadjačava poslužitelj korisničkih računa za sve naredbe |
| `REDIACC_UPDATE_CHANNEL` | CLI | Nadjačava kanal za `rdc update` |

CLI sam od poslužitelja saznaje njegov javni ključ za šifriranje, najnižu podržanu verziju CLI-ja i kanal ažuriranja, pa je potreban samo URL poslužitelja.

## Povezano

- [Instalacija na vlastitoj infrastrukturi](/hr/docs/on-premise)
- [Licenciranje na vlastitoj infrastrukturi](/hr/docs/on-premise-licensing)
- [Kanali izdanja](/hr/docs/release-channels)
