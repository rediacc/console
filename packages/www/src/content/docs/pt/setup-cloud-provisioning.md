---
title: "Aprovisionamento na Nuvem"
description: "Crie e destrua servidores num fornecedor de nuvem a partir da CLI rdc, com a configuração do servidor e do proxy incluída."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: pt
sourceHash: "c11ae943b94e8040"
sourceCommit: "8f6b79c367106d4c05b4d70105b14fb132b0e08a"
---

# Aprovisionamento na Nuvem

Em vez de criar um servidor à mão, registe um fornecedor de nuvem uma vez e deixe o `rdc machine provision` criar a máquina virtual, registá-la e configurá-la. O aprovisionamento corre através do [OpenTofu](https://opentofu.org/), que tem de estar instalado na estação de trabalho.

## Preparar

1. Instale o OpenTofu a partir de [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Registe uma chave SSH na configuração, para que os novos servidores confiem nela:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Exporte o token de API do fornecedor numa variável de ambiente. O token nunca é passado na linha de comandos.

## Adicionar um fornecedor

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Opção | Descrição |
|--------|-------------|
| `--provider <source>` | Fornecedor conhecido, como `linode/linode` ou `hetznercloud/hcloud`. Apenas alguns estão testados. As definições para AWS, Azure e Google Cloud ainda não estão testadas |
| `--source <source>` | Origem OpenTofu de um fornecedor personalizado, com `--resource`, `--ipv4-output` e `--ssh-key-attr` para o mapear |
| `--token-env <var>` | Variável de ambiente que contém o token de API |
| `--region <region>`, `--type <type>`, `--image <image>` | Valores predefinidos para máquinas novas |
| `--ssh-user <user>` | Utilizador SSH, `root` por omissão |

É obrigatório um de `--provider` ou `--source`. O `rdc provider list` mostra os fornecedores registados e o `rdc provider remove <name>` elimina um.

## Aprovisionar uma máquina

```bash
rdc machine provision prod-2 --provider my-linode
```

O comando:

1. Cria a máquina virtual.
2. Espera pelo SSH.
3. Regista a máquina na configuração.
4. Instala o agente Rediacc e as suas dependências.
5. Configura o proxy e o DNS, obtendo o domínio base das máquinas irmãs, a menos que se passe `--base-domain`.

O `--region`, o `--type` e o `--image` substituem os valores predefinidos do fornecedor para uma máquina. O `--no-infra` salta o passo do proxy e do DNS, e o `--debug` imprime uma saída detalhada.

## Desaprovisionar uma máquina

```bash
rdc machine deprovision prod-2
```

O comando destrói a máquina virtual e remove-a da configuração. Pede confirmação, a menos que se passe `--force`, e só funciona para máquinas criadas com `machine provision`. O `--archive-repos` arquiva as entradas de configuração dos repositórios colocados na máquina, com as credenciais mantidas e restauráveis.

O comando lista primeiro os repositórios na máquina. É recusado, mesmo com `--force`, quando um deles não é indicado pela configuração atual ou quando não é possível ler a lista, porque o repositório de outra configuração se perderia. Uma máquina que desapareceu ou já não responde remove-se da configuração com `rdc machine remove prod-2`, que não destrói nada. Se o servidor ainda existir, elimine-o depois no fornecedor.

## Relacionado

- [Configuração da Máquina](/pt/docs/setup) para servidores criados à mão
- [Configuração do Tráfego Público](/pt/docs/setup-infrastructure) para o passo do proxy e do DNS
- [Cópia de Segurança e Restauro](/pt/docs/backup-restore) para proteger os repositórios antes de desaprovisionar
