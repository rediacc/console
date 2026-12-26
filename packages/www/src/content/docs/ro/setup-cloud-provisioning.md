---
title: "Provizionare în cloud"
description: "Creați și ștergeți servere la un furnizor de cloud din CLI-ul rdc, cu configurare și proxy incluse."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: ro
sourceHash: "c11ae943b94e8040"
---

# Provizionare în cloud

În loc să creați un server manual, înregistrați o singură dată un furnizor de cloud și lăsați `rdc machine provision` să creeze mașina virtuală, să o înregistreze și să o configureze. Provizionarea rulează prin [OpenTofu](https://opentofu.org/), care trebuie instalat pe stația de lucru.

## Pregătire

1. Instalați OpenTofu de la [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Înregistrați o cheie SSH în configurație, pentru ca serverele noi să aibă încredere în ea:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Exportați tokenul API al furnizorului într-o variabilă de mediu. Tokenul nu se transmite niciodată în linia de comandă.

## Adăugarea unui furnizor

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Opțiune | Descriere |
|--------|-------------|
| `--provider <source>` | Furnizor cunoscut, de exemplu `linode/linode` sau `hetznercloud/hcloud`. Doar câțiva sunt testați. Setările pentru AWS, Azure și Google Cloud nu sunt încă testate |
| `--source <source>` | Sursa OpenTofu a unui furnizor personalizat, cu `--resource`, `--ipv4-output` și `--ssh-key-attr` pentru maparea lui |
| `--token-env <var>` | Variabila de mediu care conține tokenul API |
| `--region <region>`, `--type <type>`, `--image <image>` | Valori implicite pentru sistemele noi |
| `--ssh-user <user>` | Utilizatorul SSH, implicit `root` |

Una dintre opțiunile `--provider` sau `--source` este obligatorie. `rdc provider list` afișează furnizorii înregistrați, iar `rdc provider remove <name>` șterge unul.

## Provizionarea unui sistem

```bash
rdc machine provision prod-2 --provider my-linode
```

Comanda:

1. Creează mașina virtuală.
2. Așteaptă SSH.
3. Înregistrează sistemul în configurație.
4. Instalează agentul Rediacc și dependențele lui.
5. Configurează proxy-ul și DNS, preluând domeniul de bază de la celelalte sisteme, dacă nu indicați `--base-domain`.

`--region`, `--type` și `--image` suprascriu valorile implicite ale furnizorului pentru un singur sistem. `--no-infra` omite pasul pentru proxy și DNS, iar `--debug` afișează detalii.

## Dezafectarea unui sistem

```bash
rdc machine deprovision prod-2
```

Comanda șterge definitiv mașina virtuală și o elimină din configurație. Fără `--force`, cere confirmare. Funcționează doar pentru sistemele create cu `machine provision`. `--archive-repos` arhivează intrările din configurație ale depozitelor aflate pe sistem, cu datele de autentificare păstrate și restaurabile.

Comanda listează mai întâi depozitele de pe sistem. Este refuzată, chiar și cu `--force`, când unul dintre ele nu este numit de configurația curentă sau când lista nu poate fi citită, pentru că s-ar pierde depozitul altei configurații. Un sistem care nu mai există sau nu mai răspunde este scos din configurație cu `rdc machine remove prod-2`, care nu distruge nimic. Dacă serverul încă există, ștergeți-l apoi la furnizor.

## Pagini conexe

- [Configurarea sistemului](/ro/docs/setup) pentru serverele create manual
- [Configurarea traficului public](/ro/docs/setup-infrastructure) pentru pasul de proxy și DNS
- [Backup și restaurare](/ro/docs/backup-restore) pentru protejarea depozitelor înainte de dezafectare
