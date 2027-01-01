---
title: "Instalare on-premise"
description: "Instalați serverul de conturi Rediacc, cu o singură comandă, pe un sistem aflat sub controlul operatorului și păstrați-l actualizat."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: ro
sourceHash: "1dd0a3795414c4d9"
---

# Instalare on-premise

Rediacc poate rula serverul de conturi, portalul web și distribuția CLI pe infrastructura controlată de client. `rdc server install` se ocupă de tot pe un sistem accesibil prin SSH: verificările sistemului, configurarea agentului Rediacc, DNS, TLS, generarea cheilor, licențierea, pornirea și contul de proprietar. Este necesar un cont înregistrat (`rdc auth login`). Serverul își gestionează apoi propriile licențe, în limitele planului.

Fiecare valoare are o opțiune proprie. Într-un terminal, o valoare lipsă este cerută. Cu `--yes`, nu se întreabă nimic, iar o valoare lipsă duce la refuz. Fiecare pas este înregistrat, așa că o nouă rulare sare peste ce este deja făcut.

## Instalare

Sistemul trebuie să existe deja: un server într-un centru de date sau un dispozitiv în rețeaua locală. Mașinile virtuale din cloud se creează mai întâi cu `rdc machine provision`.

1. Instalați pe un sistem configurat sau înregistrați unul nou după adresă:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` și `--name` setează portul SSH și numele sistemului înregistrat.

2. Creați înregistrările DNS pe care le afișează instalarea. Ea listează înregistrările A și AAAA pentru domeniul serverului și pentru domeniul spațiului de backup (`--store-domain`) și așteaptă până când ambele se rezolvă. Nu se scrie nicio înregistrare într-o zonă. `--no-dns-wait` le afișează și continuă, ceea ce este potrivit pentru un nume din rețeaua locală.

3. Alegeți o metodă TLS cu `--tls`:

   | Metodă | Necesită |
   |---|---|
   | `letsencrypt` | Portul 443 accesibil de pe internet. Let's Encrypt primește adresa din `--cert-email`, dar nu trimite anunțuri de expirare. |
   | `cloudflare` | `--cf-token`, pentru verificarea DNS-01 |
   | `byo` | `--tls-cert` și `--tls-key` pentru un certificat PEM care acoperă ambele domenii. `--tls-ca` numește CA folosită de verificarea de stare. |

4. Salvați pachetul de recuperare. Într-un terminal, instalarea se încheie afișându-l o singură dată: cheile de semnare și datele de autentificare pentru stocarea de obiecte. Nu este scris niciodată în jurnale și nu face parte din `--output json`. Îl puteți scrie din nou oricând:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` scrie fișierul cu permisiuni doar pentru proprietar. Fără această opțiune, pachetul merge la stdout. `--bws-project <id>` copiază cheile și într-un proiect Bitwarden Secrets Manager. Fără această opțiune, cheile părăsesc sistemul doar în pachetul de recuperare.

Imaginea de server este implicit `ghcr.io/rediacc/server:latest`. `--image` alege altă referință, `--image-file` trimite o arhivă tar creată cu `docker save`, iar `--local-image` salvează imaginea din `--image` din Docker-ul local și o trimite. Ultimele două evită accesul sistemului la un registru.

## Verificarea stării

```bash
rdc server status accounts.example.com
```

Rezultatul arată starea, nivelul planului, certificatul și imaginea. `--machine` și `--repo` indică ținta când dispozitivul nu are o înregistrare de instalare pentru domeniu.

## Chei de acces și stocarea configurațiilor

[Stocarea configurațiilor](/ro/docs/config-storage) necesită chei de acces, iar un browser leagă o cheie de acces de domeniul portalului. Serverul ia ambele valori din adresa sa publică, așa că o instalare cu `--domain` nu mai necesită nicio setare. Două variabile din `secrets.env` al serverului le înlocuiesc:

| Variabilă | Valoare |
|---|---|
| `WEBAUTHN_ORIGIN` | Adresa la care se deschide portalul, de exemplu `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Domeniul de care sunt legate cheile de acces: gazda din acea adresă sau un domeniu părinte al ei |

Serverul nu pornește cu o valoare de înlocuire care nu poate funcționa, iar jurnalul numește valoarea de corectat. La o adresă IP sau prin HTTP simplu, browserele nu oferă chei de acces. Serverul rulează atunci fără stocarea configurațiilor și notează motivul în jurnal.

Schimbarea ulterioară a domeniului face inutilizabile cheile de acces existente. Membrii se conectează din nou la stocarea configurațiilor cu kitul de recuperare și adaugă o cheie de acces nouă.

## Actualizare

| Componentă | Comandă |
|---|---|
| CLI | `rdc update` |
| Agentul Rediacc de pe sistem | `rdc machine setup <machine>` |
| Imaginea și șablonul serverului | `rdc server upgrade <domain>` |

`rdc server upgrade` creează un fork al depozitului ca punct de revenire, plasează imaginea nouă, reaplică șablonul când cel inclus este mai nou și repornește. Acceptă `--image`, `--image-file` și `--local-image`, ca instalarea.

## Endpoint MCP la distanță

Serverul găzduiește și [endpoint-ul MCP la distanță](/ro/docs/ai-agents-mcp-remote) sub `/mcp`, așa că un agent se conectează la `/mcp/g/<grantId>` pe domeniul propriu al serverului, nu la o adresă `mcp.<region>.rediacc.cloud`. Aici rulează același handler ca în cloud, pe baza de date proprie a serverului, cu aceleași limite de 60 de apeluri pe minut și 5 apeluri în curs pentru fiecare autorizație.

Apelurile de instrumente rulează pe un daemon controlat de organizație, pornit cu `rdc serve --mode daemon` și cu `REDIACC_TOKEN` setat la un token cu permisiunile `proxy:exec` și `audit:write`, creat de un proprietar sau administrator (consultați [Proxy și executant](/ro/docs/proxy-and-executor)). Serverul ajunge la el prin setarea `EXECUTOR_URL` sau printr-un URL de executant stocat în organizație, când o instalare deservește mai multe. URL-ul trebuie să fie HTTPS, sau HTTP doar către o adresă de loopback, iar un certificat CA stocat fixează certificatul daemonului. O organizație fără un daemon utilizabil primește `EXECUTOR_NOT_MAPPED` sau `EXECUTOR_ENDPOINT_REFUSED`, nu daemonul altei organizații. O licență de care are nevoie o comandă se emite pe numele persoanei care a lansat comanda.

Diferențe față de cloud:

- Pe traseu nu există Cloudflare. Secretele pe care cloud-ul le păstrează ca secrete Worker sunt variabile de mediu sau configurație pe gazda serverului, așa că accesul la acea gazdă înlocuiește granița oferită de secretele Worker.
- Cele două chei de semnare a cererilor sunt aleatorii pentru fiecare proces. O conectare sau o confirmare aflată în curs în timpul unei reporniri este cerută din nou.
- Clienții OAuth care se înregistrează printr-un document de metadate au nevoie ca serverul să îl preia, așa că o gazdă fără acces la internet nu îi poate înregistra. Tokenul bearer al agentului funcționează în continuare.

## Pagini conexe

- [Licențiere on-premise](/ro/docs/on-premise-licensing): certificate de delegare și reînnoire
- [Instalare on-premise offline și CLI](/ro/docs/on-premise-offline): instalări pe sisteme izolate de rețea și CLI-ul de pe server
- [Lanțul de licențe și delegarea](/ro/docs/license-chain)
- [Canale de lansare](/ro/docs/release-channels)
