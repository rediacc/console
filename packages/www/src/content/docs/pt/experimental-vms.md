---
title: "VMs Experimentais"
description: "Crie um cluster local de VMs para desenvolvimento e testes com o rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: pt
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# VMs Experimentais

O `rdc ops` cria um pequeno cluster de máquinas virtuais numa estação de trabalho. Não precisa de nenhum fornecedor de nuvem e usa a mesma infraestrutura dos testes de integração no CI. As utilizações típicas são experimentar a plataforma de forma isolada, depurar a configuração de repositórios e executar testes localmente.

## Plataformas suportadas

| Plataforma | Backend | Estado |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testado no CI |
| macOS Intel | QEMU com HVF | Testado no CI |
| Linux ARM64 | KVM (libvirt) | Suportado, não testado no CI |
| macOS Apple Silicon | QEMU com HVF | Suportado, não testado no CI |
| Windows | Hyper-V | Planeado |

As VMs KVM usam rede em ponte e obtêm IPs diretos em `192.168.111.x`. No macOS, o QEMU usa rede em modo de utilizador, e o SSH passa por portas localhost reencaminhadas.

## Configurar

1. Instale os pré-requisitos, ou siga os passos manuais abaixo:

   ```bash
   rdc ops setup
   ```

   Manualmente, em Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, depois `sudo systemctl enable --now libvirtd`. No macOS: `brew install qemu cdrtools`.

2. Verifique-os. O comando indica aprovado ou falhado para cada pré-requisito:

   ```bash
   rdc ops check
   ```

## Criar e usar um cluster

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Um `rdc ops up` completo cria a bridge (ID 1) e dois workers (IDs 11 e 12). O `--basic` cria apenas a bridge e o primeiro worker.

## Opções do `rdc ops up`

| Opção | Efeito |
|---|---|
| `--basic` | Bridge e um worker |
| `--lite` | Dispensa o aprovisionamento de VMs, configura apenas as chaves SSH |
| `--force` | Recria as VMs existentes |
| `--parallel` | Aprovisiona as VMs em paralelo |
| `--skip-orchestration` | Apenas as VMs, sem serviços Rediacc |
| `--backend <kvm\|qemu>` | Substitui o backend detetado |
| `--os <name>` | Imagem do SO, predefinida `ubuntu-24.04` |
| `--debug` | Saída detalhada |

## Tamanho das VMs

A bridge tem 1 CPU, 1024 MB de RAM e um disco de 8 GB. Os workers têm por omissão 2 CPUs, 4096 MB e 16 GB. Estas variáveis substituem o tamanho dos workers:

| Variável | Predefinição | Significado |
|---|---|---|
| `VM_CPU` | 2 | Núcleos de CPU por worker |
| `VM_RAM` | 4096 | RAM em MB por worker |
| `VM_DSK` | 16 | Disco em GB por worker |
| `VM_NET_BASE` | `192.168.111` | Prefixo de rede (apenas KVM) |
| `RENET_DATA_DIR` | Uma pasta oculta na pasta pessoal | Localização dos discos e da configuração das VMs |

## Resolução de problemas

Acrescente `--debug` a qualquer comando para obter saída detalhada.

- **KVM indisponível:** verifique se `/dev/kvm` existe, ative a virtualização no firmware e carregue `kvm_intel` ou `kvm_amd` com `modprobe`.
- **libvirtd não está em execução:** `sudo systemctl enable --now libvirtd`.
- **QEMU em falta no macOS:** `brew install qemu cdrtools`.
- **As VMs não arrancam:** verifique o espaço livre no disco que contém os discos das VMs (por predefinição, o disco da pasta pessoal), execute `rdc ops check`, depois `rdc ops down` e `rdc ops up --force`.

## Relacionado

- [Requisitos](/pt/docs/requirements)
- [A CLI e o agente do servidor](/pt/docs/cli-and-server-agent)
- [Clusters Kubernetes](/pt/docs/kubernetes-clusters)
