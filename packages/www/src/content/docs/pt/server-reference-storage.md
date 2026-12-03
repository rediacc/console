---
title: "Referência do Servidor: Armazenamento"
description: "Os backends de datastore num servidor: BTRFS local ou Ceph RBD, como funcionam os forks em cada um e o renet kube para nós de cluster."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: pt
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Referência do Servidor: Armazenamento

Um datastore contém os repositórios de uma máquina. É local, um sistema de ficheiros BTRFS no disco da máquina e o predefinido, ou assenta num cluster Ceph externo através de uma imagem RBD. O backend é escolhido quando o datastore é inicializado. Os comandos de repositório comportam-se da mesma forma nos dois. Para a visão geral dos comandos, consulte [Referência do Servidor: comandos](/pt/docs/server-reference-commands).

## Inicializar um datastore

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## Como diferem os forks

- **Local:** um fork é um reflink BTRFS da imagem do repositório.
- **Ceph:** um fork é um snapshot RBD, protegido e clonado. Crie um ao nível do datastore com `renet datastore fork --parent {image} --tag {tag}`.

Ambos são copy-on-write e de tempo constante, qualquer que seja o tamanho dos dados. Consulte [Arquitetura](/pt/docs/architecture) para o modelo.

No backend Ceph não existe camada de encriptação por imagem, pelo que a memória do nó acompanha o ajuste do daemon Ceph. Um segundo cliente pode mapear a mesma imagem só de leitura com uma sobreposição copy-on-write local, o que serve para escalonamento horizontal com predominância de leituras.

## Pacotes Ceph no openSUSE Leap

No openSUSE Leap 16.0, o `renet ceph install` instala uma compilação fixa de `ceph-common` e `cephadm` do repositório OBS de origem. O OBS só guarda a sua última compilação, pelo que a fixa desaparece quando o OBS recompila. Para instalar a partir de uma cópia, ponha um URL na primeira linha de `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

O espelho tem de servir o repositório OBS sem modificações, porque as verificações de assinatura continuam ativas. Um repositório reassinado é recusado. A variável de ambiente `REDIACC_CEPH_ZYPPER_MIRROR` substitui o ficheiro, e um valor inválido é ignorado com uma linha de registo.

## Nós de cluster

Num nó de cluster, o `renet kube` é o equivalente do `renet compose`. Define o `KUBECONFIG` e aplica manifestos ou charts Helm a partir do `up()` de um Rediaccfile:

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

O fluxo de trabalho do utilizador está em [Kubernetes](/pt/docs/kubernetes), conduzido pelo `rdc cluster` e pelos comandos de repositório.

## Relacionado

- [Referência do Servidor](/pt/docs/server-reference)
- [Plataforma Kubernetes](/pt/docs/kubernetes-platform)
- [Configuração da Máquina](/pt/docs/setup)
