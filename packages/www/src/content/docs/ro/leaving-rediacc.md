---
title: "Părăsirea Rediacc"
description: "Scoateți fiecare aplicație, cu datele, cheile și configurația ei, și rulați-o cu Docker obișnuit."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: ro
sourceHash: "631e4f2935303e6f"
---

# Părăsirea Rediacc

Pașii de mai jos mută o aplicație pe un server Linux care nu rulează Rediacc. Între timp, aplicațiile continuă să ruleze pe sistemele lor. Faceți pașii 1 și 2 înainte de încheierea planului plătit. Ei acoperă depozitele Docker din stocarea locală implicită, nu depozitele Kubernetes sau Ceph. Instantaneele din bucketul propriu al clientului pot fi citite numai cu un cont Rediacc deschis, deci descărcați-le mai întâi.

- Serverul nou are nevoie de Docker cu Compose și de `cryptsetup`. Aduceți imaginea acolo pe un disc extern sau copiați-o cu `rsync --sparse`.
- Discul trebuie să aibă loc pentru imagine, care poate ajunge la dimensiunea completă a depozitului. Serverul nou are nevoie de loc și pentru fișierele despachetate.
- Comenzile folosesc eticheta `latest` și configurația `rediacc`. O altă etichetă înlocuiește `latest` în pointeri și în numele fișierelor. Pentru altă configurație, adăugați `--config <name>`; fișierul ei este `<name>.json`.

## 1. Salvați configurația și cheile

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` preia cea mai nouă configurație și o păstrează pe acest dispozitiv. Săriți peste această comandă dacă configurația nu a fost niciodată în [stocarea configurațiilor](/ro/docs/config-storage).
2. Copiați `~/.config/rediacc/rediacc.json` într-un loc sigur. Conține în text clar cheile SSH, cheia de disc a fiecărui depozit și secretele salvate.
3. Celelalte două comenzi afișează cheia de disc a unui depozit, adică câmpul `credential`, și secretele lui. Păstrați-le pe amândouă într-un manager de parole. Comenzile au nevoie de un terminal interactiv.
4. Cu o parolă principală, secretele din fișier rămân criptate, iar comenzile de mai sus cer parola. `rdc config master-password remove` transformă fișierul în text clar.

## 2. Copiați aplicația și datele ei

Aplicația este oprită numai cât i se copiază imaginea.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Porniți din nou aplicația cu `rdc repo up my-app`, ultima comandă de mai sus. Copia este `server-1/my-app.latest.<time>.img` pe disc, iar modificările făcute după ea nu sunt incluse. Pentru mutarea finală, rulați încă o dată primele două comenzi și lăsați aplicația oprită. Fiecare rulare scrie un fișier propriu. Cu `--update`, se trimit numai diferențele, iar copia nouă o înlocuiește pe cea veche.

Pentru stări mai vechi, descărcați și backupurile găzduite. `rdc backup manifests -o json` listează identificatorii, fiecare cu depozitul și sistemul său:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Fiecare instantaneu primește un fișier propriu, `my-app.latest.<snapshot>.img`, deci pot sta toate în același director. Tokenul și opțiunile sunt descrise în [Descărcarea backupului](/ro/docs/backup-download).

## 3. Deschideți copia fără Rediacc

Imaginea este un disc Linux criptat standard. Pe orice server Linux cu `cryptsetup`, deschideți cel mai nou fișier și introduceți cheia de disc de la pasul 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` păstrează proprietarii fișierelor, de care au nevoie bazele de date. O imagine preluată cu `--store` se află direct în directorul indicat cu `--to`, fără directorul sistemului.

## 4. Porniți aplicația cu Docker obișnuit

Modificați mai întâi fișierul compose:

1. Adăugați `ports:` pentru fiecare serviciu care trebuie să fie accesibil. Înainte, proxy-ul Rediacc făcea acest lucru.
2. Înlocuiți variabilele setate de Rediacc, cum ar fi `SERVICE_IP`, `DB_IP` și alte nume `<SERVICE>_IP`, precum și `REDIACC_*`. Folosiți numele serviciului pentru conectare și `0.0.0.0` pentru ascultare.
3. Înlocuiți fiecare variabilă `REDIACC_SECRET_<KEY>` și, sub `secrets:`, fiecare cale de fișier furnizată de Rediacc cu un fișier `.env` sau un fișier de secrete propriu al aplicației.
4. Mutați volumele cu nume. Datele lor sunt în `.rediacc/docker/data/volumes/<volume>/_data`.
5. Rulați manual ceea ce face `up()` din Rediaccfile înainte de pornirea containerelor.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Citiți rezultatul comenzii `docker compose config` înainte de pornire. Ea avertizează pentru fiecare variabilă nesetată. Compose pornește totuși și folosește o valoare goală, inclusiv pentru un secret uitat.

Numele serviciilor funcționează în continuare între containere. Apoi îndreptați domeniul spre serverul nou, cu orice reverse proxy pentru HTTPS.

## Ce se întâmplă după încheierea planului

| Ce | După încheiere |
|---|---|
| Aplicațiile pornite | Continuă să ruleze și pot fi repornite. Vedeți [De ce are nevoie fiecare operațiune](/ro/docs/subscription-licensing-operations) |
| Reînnoirile licențelor | Continuă, indiferent de numărul de sisteme |
| Backupurile găzduite | Nu se mai fac backupuri noi. Restaurarea și descărcarea funcționează 30 de zile, apoi backupurile sunt șterse. Primiți mementouri pe e-mail |
| Backupurile din bucketul propriu al clientului | Fișierele rămân în bucket, dar numai un cont Rediacc deschis le poate citi. Descărcați-le ca la pasul 2, cu `--from <store-id>` |
| Contul închis | Proprietarul îl poate restaura timp de 30 de zile. După aceea, contul și datele lui sunt șterse, inclusiv stocarea configurațiilor |
