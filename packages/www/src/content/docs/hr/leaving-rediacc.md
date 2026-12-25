---
title: "Odlazak iz sustava Rediacc"
description: "Iznesite svaku aplikaciju, njezine podatke, ključeve i konfiguraciju te je pokrenite običnim alatom Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: hr
sourceHash: "631e4f2935303e6f"
---

# Odlazak iz sustava Rediacc

Ovim koracima premještate aplikaciju na Linux poslužitelj na kojem ne radi Rediacc. Aplikacije u međuvremenu nastavljaju raditi na svojim strojevima. Korake 1 i 2 napravite prije nego što plaćeni paket završi. Koraci vrijede za Docker repozitorije u zadanoj lokalnoj pohrani, ne za Kubernetes repozitorije ni Ceph. Snimke stanja u vlastitom bucketu kupca mogu se čitati samo s otvorenim korisničkim računom Rediacc, zato ih najprije preuzmite.

- Novom poslužitelju potrebni su Docker s alatom Compose i `cryptsetup`. Sliku onamo prenesite na vanjskom disku ili je kopirajte naredbom `rsync --sparse`.
- Na disku mora biti mjesta za sliku, koja može dosegnuti punu veličinu repozitorija. Novi poslužitelj treba mjesta i za raspakirane datoteke.
- Naredbe koriste oznaku `latest` i konfiguraciju `rediacc`. Druga oznaka zamjenjuje `latest` u pokazivačima i nazivima datoteka. Za drugu konfiguraciju dodajte `--config <name>`, a njezina je datoteka `<name>.json`.

## 1. Spremite konfiguraciju i ključeve

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` dohvaća najnoviju konfiguraciju i zadržava je na ovom uređaju. Preskočite ovu naredbu ako konfiguracija nikad nije bila u [pohrani konfiguracija](/hr/docs/config-storage).
2. Kopirajte `~/.config/rediacc/rediacc.json` na sigurno mjesto. U njoj su SSH ključevi, ključ diska svakog repozitorija i spremljene tajne u običnom tekstu.
3. Druge dvije naredbe ispisuju ključ diska jednog repozitorija, to jest polje `credential`, i njegove tajne. Spremite oboje u upravitelj lozinki. Za te je naredbe potreban interaktivni terminal.
4. Uz glavnu lozinku tajne u datoteci ostaju šifrirane, a gornje naredbe traže lozinku. `rdc config master-password remove` pretvara datoteku u običan tekst.

## 2. Kopirajte aplikaciju i njezine podatke

Aplikacija je zaustavljena samo dok se kopira njezina slika.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Aplikaciju ponovno pokrenite naredbom `rdc repo up my-app`, posljednjom gore navedenom. Kopija je `server-1/my-app.latest.<time>.img` na disku i ne sadrži izmjene napravljene nakon nje. Za konačno preseljenje još jednom pokrenite prve dvije naredbe i ostavite aplikaciju zaustavljenu. Svako pokretanje zapisuje zasebnu datoteku. Sa zastavicom `--update` šalju se samo razlike, a nova kopija zamjenjuje stariju.

Za starija stanja preuzmite i hostirane sigurnosne kopije. `rdc backup manifests -o json` ispisuje ID-ove, svaki s njegovim repozitorijem i strojem:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Svaka snimka stanja dobiva vlastitu datoteku, `my-app.latest.<snapshot>.img`, pa sve mogu biti u jednoj mapi. Token i opcije opisani su na stranici [Preuzimanje sigurnosne kopije](/hr/docs/backup-download).

## 3. Otvorite kopiju bez sustava Rediacc

Slika je standardni šifrirani Linux disk. Na bilo kojem Linux poslužitelju s alatom `cryptsetup` otvorite najnoviju datoteku i unesite ključ diska iz 1. koraka:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` zadržava vlasnike datoteka, što je potrebno bazama podataka. Slika dohvaćena zastavicom `--store` nalazi se izravno u mapi navedenoj uz `--to`, bez mape stroja.

## 4. Pokrenite je običnim alatom Docker

Najprije promijenite compose datoteku:

1. Dodajte `ports:` za svaku uslugu koja mora biti dostupna. To je prije radio proxy sustava Rediacc.
2. Zamijenite varijable koje postavlja Rediacc, poput `SERVICE_IP`, `DB_IP` i ostalih naziva `<SERVICE>_IP` te `REDIACC_*`. Za povezivanje upotrijebite naziv usluge, a za slušanje `0.0.0.0`.
3. Svaku varijablu `REDIACC_SECRET_<KEY>` i, pod `secrets:`, svaku putanju datoteke koju osigurava Rediacc zamijenite vlastitom datotekom `.env` ili datotekom s tajnom aplikacije.
4. Premjestite imenovane volumene. Njihovi su podaci u `.rediacc/docker/data/volumes/<volume>/_data`.
5. Ručno izvršite ono što `up()` u datoteci Rediaccfile radi prije pokretanja spremnika.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Prije pokretanja pročitajte ispis naredbe `docker compose config`. Upozorava na svaku varijablu koja nije postavljena. Compose se ipak pokreće i koristi praznu vrijednost, pa i za zaboravljenu tajnu.

Nazivi usluga i dalje rade među spremnicima. Zatim usmjerite domenu na novi poslužitelj, uz bilo koji obrnuti proxy za HTTPS.

## Što se događa nakon završetka paketa

| Što | Nakon završetka |
|---|---|
| Pokrenute aplikacije | Nastavljaju raditi i mogu se ponovno pokrenuti. Pogledajte [Što je potrebno za svaku operaciju](/hr/docs/subscription-licensing-operations) |
| Produljenja licenci | Nastavljaju se, bez obzira na broj strojeva |
| Hostirane sigurnosne kopije | Nove se ne stvaraju. Obnova i preuzimanje rade 30 dana, a zatim se kopije brišu. Podsjetnici stižu e-poštom |
| Sigurnosne kopije u vlastitom bucketu kupca | Datoteke ostaju u bucketu, ali se mogu čitati samo uz otvoreni korisnički račun Rediacc. Preuzmite ih kao u 2. koraku, uz `--from <store-id>` |
| Zatvoreni korisnički račun | Vlasnik ga može obnoviti u roku od 30 dana. Nakon toga brišu se korisnički račun i njegovi podaci, uključujući pohranu konfiguracija |
