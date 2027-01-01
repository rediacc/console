---
title: "Vaatimukset"
description: "Tuetut työasema- ja palvelinalustat Rediaccin käyttämiseen."
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: fi
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Vaatimukset

Mukana on kaksi konetta: työasema, jolla ajetaan `rdc`-CLI:tä, ja yksi tai useampi palvelin, jolla säilöt sijaitsevat. Työasema ohjaa palvelimia SSH:n yli, joten kummankin puolen vaatimukset ovat erilaiset.

## Työasema

| Alusta | Vähimmäisvaatimus |
|----------|---------|
| macOS | 12 (Monterey), Intel tai Apple Silicon |
| Linux x86_64 | glibc 2.31 tai uudempi (Ubuntu 20.04, Debian 11, Fedora 34 tai uudempi) |
| Windows | 10, PowerShell-asennusohjelman kautta |

Työasema tarvitsee lisäksi SSH-avainparin ja verkkoyhteyden jokaisen palvelimen SSH-porttiin (oletuksena 22). Alpine 3.19+ ja Arch Linux voivat myös asentaa CLI:n, mutta eivät toimia palvelimina. Katso [Asennus](/fi/docs/installation).

## Palvelin

Palvelimella Rediacc-agentti toimii root-käyttäjänä. Se pitää jokaisen säilön salattuna ja antaa jokaiselle oman eristetyn Docker-daemonin. Se, mikä työkalu ajetaan missäkin, kerrotaan sivulla [CLI ja palvelinagentti](/fi/docs/cli-and-server-agent).

### Tuetut käyttöjärjestelmät

Viisi jakelua testataan jokaisessa pull requestissa, ja vain ne ovat tuettuja. Kaikki toimivat `x86_64`-arkkitehtuurilla.

| Käyttöjärjestelmä | Versio | Ydin | Pakollinen pääsynvalvonta (MAC) |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (suositeltu) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor saatavilla |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, UEK-ytimellä | UEK | SELinux enforcing |

Muut Dockeria käyttävät systemd-jakelut saattavat toimia, mutta ne voivat rikkoutua päivityksessä ilman ennakkoilmoitusta.

Rediaccin salattu tallennustila tarvitsee ytimen tallennusmoduulin, jota RHEL 10:n vakioydin ei sisällä, joten Rocky Linux 10, AlmaLinux 10 ja RHEL 10 eivät voi toimia palvelimina. Oracle Linux 10 voi, koska sen Unbreakable Enterprise Kernel (UEK) sisältää sen.

### Oracle Linux 10: ota Landlock käyttöön

Landlock on sisäänrakennettuna UEK-ytimeen, mutta se puuttuu oletuskäynnistysluettelosta, ja säilöjen komentotulkit ja siirrot tarvitsevat sitä. Lisää se ja käynnistä sitten kone uudelleen:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Tietoturvakäytännöt

Käyttöönotto ei asenna omaa SELinux-käytäntöä eikä AppArmor-profiilia. Säilön kontit ajetaan jokaisessa tuetussa käyttöjärjestelmässä isännän oletuskonttikäytännöllä. Palvelu poistuu AppArmor-profiilin piiristä vain, kun sen compose-tiedostossa on `security_opt: [apparmor=unconfined]`. Jos isäntä tarvitsee tiukemman konttien rajoituksen, se on määritettävä ennen sovellusten käyttöönottoa. Koneen käyttöönoton aikaisista estoista kerrotaan sivuilla [Rediaccin säännöt](/fi/docs/rules-of-rediacc) ja [Vianmääritys](/fi/docs/troubleshooting).

### Tili ja resurssit

- Käyttäjä, jolla on `sudo`-oikeudet, mieluiten ilman salasanaa
- Työaseman julkinen avain tiedostossa `~/.ssh/authorized_keys`
- Vähintään 20 Gt vapaata levytilaa, suuremmille työkuormille enemmän
- Internet-yhteys Docker-levykuvien hakemiseen tai yksityinen rekisteri

### Käyttöönoton asentamat ohjelmat

`rdc machine setup` asentaa Dockerin, containerd:n, levysalauksen työkalut ja Rediacc-agentin. Mitään näistä ei tarvitse asentaa käsin. Valitsimella `--offline` Dockerin ja sen työkalujen on oltava jo asennettuina.

**Useampi kuin yksi kone.** Alkuun riittää yksi palvelin. Sitä laajempaan kasvuun on enintään neljä vaihetta, ja jokainen niistä on valinnainen:

1. **Yksi palvelin.** `rdc machine setup` luo paikallisen tietovaraston palvelimen omalle levylle. Katso [Tietovarastot](/fi/docs/setup-datastore).
2. **Useita palvelimia.** `rdc repo push <repo> --to <machine>` kopioi säilön toiselle palvelimelle, ja `rdc repo migrate <repo> --to <machine>` siirtää sen sinne niin, että se on pysähdyksissä vain hetken. Katso [Kopiointi koneelta koneelle](/fi/docs/backup-restore-machine-copy) ja [Säilön siirtäminen](/fi/docs/repositories-migrate).
3. **Jaettu tallennustila.** Ulkoisessa Ceph-klusterissa oleva tietovarasto hajauttaa datansa usealle levylle ja koneelle. Yksi kone kerrallaan pitää sitä hallussaan, ja `rdc datastore attach <datastore> --to <machine>` siirtää sen toiselle koneelle, joten vikaantuneen koneen tallennustila voidaan ottaa haltuun (`--force` eristää haltijan, joka ei luovuttanut sitä hallitusti). Katso [Ceph jaettuna tallennustilana](/fi/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Klusterit.** `rdc cluster create` rakentaa Kubernetes-klusterin (k3s). Kun sen taltiot ovat Cephissä, `rdc cluster fork` ja `rdc cluster migrate` kopioivat tai siirtävät koko käynnissä olevan klusterin muille koneille, jotka käyttävät samaa Ceph-tallennustilaa. Katso [Kubernetes](/fi/docs/kubernetes) ja [Kubernetes-klusterit](/fi/docs/kubernetes-clusters).

Jokainen klusterisolmu lasketaan yhdeksi koneeksi. Katso [Koneet ja klusterit](/fi/docs/subscription-licensing-slots#clusters).

## Paikalliset virtuaalikoneet

Käyttöönottojen testaaminen paikallisesti komennolla `rdc ops` vaatii KVM:n Linuxissa tai QEMU:n macOS:ssä. Katso [Kokeelliset virtuaalikoneet](/fi/docs/experimental-vms).

## Aiheeseen liittyvää

- [Asennus](/fi/docs/installation)
- [Koneen käyttöönotto](/fi/docs/setup)
- [Pika-aloitus](/fi/docs/quick-start)
- [Rajat ja kiintiöt](/fi/docs/limits) sekä [Tilaus ja lisensointi](/fi/docs/subscription-licensing) pakettien konerajoista
