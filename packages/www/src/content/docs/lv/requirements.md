---
title: Prasības
description: Atbalstītās darbstaciju un serveru platformas Rediacc darbināšanai.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: lv
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Prasības

Vajadzīgas divas ierīces: darbstacija, kurā darbojas `rdc` CLI, un viens vai vairāki serveri, kas mitina repozitorijus. Darbstacija vada serverus caur SSH, tāpēc prasības abās pusēs atšķiras.

## Darbstacija

| Platforma | Minimums |
|----------|---------|
| macOS | 12 (Monterey), Intel vai Apple Silicon |
| Linux x86_64 | glibc 2.31 vai jaunāka (Ubuntu 20.04, Debian 11, Fedora 34 vai jaunāka) |
| Windows | 10, ar PowerShell instalētāju |

Darbstacijai vajadzīgs arī SSH atslēgu pāris un tīkla piekļuve katra servera SSH portam (pēc noklusējuma 22). CLI var instalēt arī Alpine 3.19+ un Arch Linux, bet tos nevar izmantot kā serverus. Skatiet [Instalēšana](/lv/docs/installation).

## Serveris

Serverī Rediacc aģents darbojas kā root. Tas glabā katru repozitoriju šifrētu un katram piešķir savu izolētu Docker dēmonu. Kurš rīks kur darbojas, aprakstīts lapā [CLI un servera aģents](/lv/docs/cli-and-server-agent).

### Atbalstītās operētājsistēmas

Katrā izmaiņu pieprasījumā (pull request) tiek pārbaudītas piecas distribūcijas, un tikai tās tiek atbalstītas. Visas darbojas uz `x86_64`.

| OS | Versija | Kodols | Obligātā piekļuves kontrole |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (ieteicama) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor pieejams |
| Fedora | 43 | 6.12 | SELinux enforcing režīmā |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, ar UEK | UEK | SELinux enforcing režīmā |

Citas systemd distribūcijas ar Docker var darboties, bet pēc jaunināšanas var bez brīdinājuma pārstāt darboties.

Rediacc šifrētajai krātuvei vajadzīgs kodola krātuves modulis, kura standarta RHEL 10 kodolā nav, tāpēc Rocky Linux 10, AlmaLinux 10 un RHEL 10 nevar būt serveri. Oracle Linux 10 var, jo tā Unbreakable Enterprise Kernel (UEK) to ietver.

### Oracle Linux 10: ieslēdziet Landlock

Landlock ir iebūvēts UEK, bet tā nav noklusējuma ielādes sarakstā, un tā vajadzīga repozitoriju čaulām un pārsūtīšanai. Pievienojiet to un pārstartējiet:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Drošības politikas

Iestatīšana neinstalē ne pielāgotu SELinux politiku, ne AppArmor profilu. Katrā atbalstītajā OS repozitoriju konteineri darbojas ar resursdatora noklusējuma konteineru politiku. Pakalpojums darbojas bez AppArmor profila ierobežojumiem tikai tad, ja tā compose failā ir norādīts `security_opt: [apparmor=unconfined]`. Resursdatoriem, kam vajadzīga stingrāka konteineru izolācija, tā jākonfigurē pirms izvietošanas. Par atteikumiem iestatīšanas laikā skatiet [Rediacc noteikumi](/lv/docs/rules-of-rediacc) un [Problēmu novēršana](/lv/docs/troubleshooting).

### Konts un resursi

- Lietotājs ar `sudo` tiesībām, vēlams bez paroles
- Darbstacijas publiskā atslēga failā `~/.ssh/authorized_keys`
- Vismaz 20 GB brīvas vietas diskā, lielākām darba slodzēm vairāk
- Interneta piekļuve Docker attēlu lejupielādei vai privāts reģistrs

### Ko instalē iestatīšana

`rdc machine setup` instalē Docker, containerd, diska šifrēšanas rīkus un Rediacc aģentu. Neko no tā nevajag instalēt ar roku. Ar `--offline` Docker un tā rīkiem jau jābūt instalētiem.

**Vairāk nekā viena ierīce.** Lai sāktu, pietiek ar vienu serveri. Tālākai izaugsmei ir līdz četriem soļiem, un neviens nav obligāts:

1. **Viens serveris.** `rdc machine setup` izveido lokālu datu krātuvi servera paša diskā. Skatiet [Datu krātuves](/lv/docs/setup-datastore).
2. **Vairāki serveri.** `rdc repo push <repo> --to <machine>` kopē repozitoriju uz citu serveri, un `rdc repo migrate <repo> --to <machine>` to pārceļ turp tikai ar īsu pārtraukumu. Skatiet [Kopēšana starp ierīcēm](/lv/docs/backup-restore-machine-copy) un [Repozitorija migrēšana](/lv/docs/repositories-migrate).
3. **Koplietota krātuve.** Datu krātuve ārējā Ceph klasterī sadala datus pa daudziem diskiem un ierīcēm. Vienā brīdī to izmanto tikai viena ierīce, un `rdc datastore attach <datastore> --to <machine>` to pārceļ uz citu, tāpēc bojātas ierīces krātuvi var pārņemt (`--force` nošķir iepriekšējo ierīci, kas to nav pareizi atbrīvojusi). Skatiet [Ceph kā koplietotā krātuve](/lv/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Klasteri.** `rdc cluster create` izveido Kubernetes (k3s) klasteri. Ja tā sējumi ir Ceph, `rdc cluster fork` un `rdc cluster migrate` kopē vai pārceļ visu strādājošo klasteri uz citām ierīcēm tajā pašā Ceph krātuvē. Skatiet [Kubernetes](/lv/docs/kubernetes) un [Kubernetes klasteri](/lv/docs/kubernetes-clusters).

Katrs klastera mezgls tiek skaitīts kā viena ierīce. Skatiet [Ierīces un klasteri](/lv/docs/subscription-licensing-slots#clusters).

## Lokālās virtuālās mašīnas

Lai izvietošanu pārbaudītu lokāli ar `rdc ops`, Linux vajadzīgs KVM, bet macOS vajadzīgs QEMU. Skatiet [Eksperimentālās virtuālās mašīnas](/lv/docs/experimental-vms).

## Saistītās lapas

- [Instalēšana](/lv/docs/installation)
- [Ierīces iestatīšana](/lv/docs/setup)
- [Ātrais sākums](/lv/docs/quick-start)
- Plāna ierīču ierobežojumi: [Ierobežojumi un kvotas](/lv/docs/limits) un [Abonements un licencēšana](/lv/docs/subscription-licensing)
