---
title: "Gruče Kubernetes"
description: "Z rdc cluster deklarirajte in pripravite gruče, jim spremenite velikost, naredite posnetek stanja in jih odstranite."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: sl
sourceHash: "cb5828c9e951fc17"
---

# Gruče Kubernetes

Gruča je poimenovan nabor skupin vozlišč v zasebnem omrežju. Najprej jo deklarirate v konfiguraciji, nato jo pripravite. Ta stran opisuje ukaze življenjskega cikla. Model in forki so opisani na strani [Kubernetes](/sl/docs/kubernetes).

## Ustvarjanje gruče

1. Deklarirajte gručo in njene skupine. Stroji se pri tem še ne pripravijo:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Opis skupine je `name:role:count[:size]`. Vloge so `ceph`, `k8s-server`, `k8s-agent` in `hyperconverged`. Gruča ima en nadzorni strežnik: če jih navedete več, se namesti samo prvi. Hiperkonvergirana vozlišča poganjajo shrambo in Kubernetes skupaj in jih je treba izrecno izbrati, saj tekmujeta za isti pomnilnik.

2. Pripravite stroje, na vsakem nastavite agenta Rediacc in namestite komponente, najprej Ceph:

   ```bash
   rdc cluster create prod
   ```

Pri ponudnikih v oblaku se stroji pripravijo prek OpenTofu, tako kot `rdc machine provision`. `--provider kvm` ustvari lokalno testno gručo (glejte [Poskusni virtualni stroji](/sl/docs/experimental-vms)).

## Pregled in spreminjanje gruče

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Skupinam `k8s-agent` lahko število strojev spreminjate med delovanjem. Povečanje skupine na ta način za zdaj deluje samo z `--provider kvm`. Pri ponudniku v oblaku najprej ustvarite stroj in ga dodajte z `rdc cluster join`. Skupino `ceph` povečate neposredno s cephadm.

## Pridobitev datoteke kubeconfig

```bash
rdc cluster kubeconfig prod
```

Datoteka kubeconfig se na zahtevo pridobi prek SSH in shrani v lokalni predpomnilnik z dovoljenji samo za lastnika. V konfiguracijsko datoteko se nikoli ne shrani.

## Posnetek stanja gruče

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Posnetek stanja zajame vse shrambe podatkov na osnovi Ceph v istem trenutku in ne ustavi ničesar. Ustreza stanju diska po nenadnem sesutju: če mora biti določen zapis vključen, ga prej sinhronizirajte na disk (sync). Shrambe podatkov na lokalnem zaledju so navedene kot nezajete v posnetku.

## Povezane strani

- [Kubernetes](/sl/docs/kubernetes)
- [Platforma Kubernetes](/sl/docs/kubernetes-platform)
- [Nastavitev stroja](/sl/docs/setup)
