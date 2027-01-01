---
title: "Referência do Servidor: Armazenamento"
description: "Os backends de datastore num servidor: disco local ou Ceph, quanto custam os forks em cada um e o comando de implementação para nós de cluster."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: pt
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Referência do Servidor: Armazenamento

Um datastore contém os repositórios de uma máquina. É local, no próprio disco da máquina e o predefinido, ou assenta num cluster Ceph externo. O backend é escolhido quando o datastore é criado. Os comandos de repositório comportam-se da mesma forma nos dois. Para a visão geral dos comandos, consulte [Referência do Servidor: comandos](/pt/docs/server-reference-commands).

## Inicializar um datastore

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

As opções e os comandos para mover e retirar estão em [Configuração da Máquina: datastore](/pt/docs/setup-datastore).

## Como diferem os forks

- **Local:** cada repositório faz fork individualmente com `rdc repo fork`.
- **Ceph:** os repositórios fazem fork da mesma forma, e um datastore inteiro também pode ser copiado de uma só vez com `rdc datastore fork {datastore} --tag {tag}`.

Em ambos, um fork partilha com a origem os dados que não mudaram, pelo que fica pronto em segundos, seja qual for o tamanho, e só ocupa disco extra à medida que muda. Consulte [Arquitetura](/pt/docs/architecture) para o modelo.

Em ambos os backends, cada repositório é encriptado com a sua própria chave. O volume Ceph por baixo não é encriptado uma segunda vez. No backend Ceph, a memória do nó acompanha o ajuste do próprio cluster Ceph. Uma segunda máquina pode anexar o mesmo datastore só de leitura, o que serve para escalonamento horizontal com predominância de leituras.

## Pacotes Ceph no openSUSE Leap

No openSUSE Leap 16.0, o Rediacc instala uma compilação fixa de `ceph-common` e `cephadm` do repositório OBS de origem. O OBS só guarda a sua última compilação, pelo que a fixa desaparece quando o OBS recompila. Para instalar a partir de uma cópia, ponha um URL na primeira linha de `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

O espelho tem de servir o repositório OBS sem modificações, porque as verificações de assinatura continuam ativas. Um repositório reassinado é recusado. A variável de ambiente `REDIACC_CEPH_ZYPPER_MIRROR` substitui o ficheiro, e um valor inválido é ignorado com uma linha de registo.

## Nós de cluster

Num nó de cluster não é preciso escrever nada. O `rdc repo up` aplica os ficheiros da pasta `manifests/` do repositório ao seu namespace. Para usar o `kubectl`, execute-o na estação de trabalho com o kubeconfig do cluster:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

O fluxo de trabalho do utilizador está em [Kubernetes](/pt/docs/kubernetes), conduzido pelo `rdc cluster` e pelos comandos de repositório.

## Relacionado

- [Referência do Servidor](/pt/docs/server-reference)
- [Plataforma Kubernetes](/pt/docs/kubernetes-platform)
- [Configuração da Máquina](/pt/docs/setup)
