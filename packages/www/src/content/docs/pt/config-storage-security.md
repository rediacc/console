---
title: Segurança do Armazenamento de Configuração
description: "A Rediacc consegue ler palavras-passe e chaves guardadas? O que o armazenamento de configuração protege, o que não pode proteger e como resolver erros comuns."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: pt
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Segurança do armazenamento de configuração

A Rediacc não consegue ler palavras-passe, chaves ou outros valores de uma configuração armazenada, porque o seu servidor não tem nenhuma chave que abra uma. Um comando ou um chat que corre no serviço de comandos alojado é diferente: esse serviço abre as partes de que precisa na própria memória de trabalho durante um tempo limitado ([o que abre e durante quanto tempo](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

O armazenamento de configuração foi concebido para que o comprometimento dos dados armazenados no servidor não exponha uma configuração. Um servidor que sirva uma aplicação web alterada é um caso diferente. Esta página indica o que está protegido, o que nenhuma conceção consegue impedir e como resolver erros comuns.

## O que está protegido

As configurações guardadas continuam confidenciais perante um comprometimento do servidor: este não tem nenhuma chave da organização, nenhum segredo de desbloqueio e nenhuma chave privada. Cada configuração está ligada ao seu armazenamento, equipa e versão, pelo que o servidor não a pode trocar nem alterar sem ser detetado.

Por predefinição, as equipas são separadas por **controlo de acesso do lado do servidor, não por isolamento criptográfico**: uma chave da organização encripta as configurações de todas as equipas, e o servidor impõe que equipas um membro pode ler. Com o [isolamento por equipa](/pt/docs/config-storage#team-isolation), cada equipa tem a sua própria chave; a passagem de uma organização para esse isolamento não está disponível nesta versão.

## O que nenhuma conceção consegue impedir

As ferramentas de programador no navegador desbloqueado da própria pessoa, um script que corra na página enquanto está desbloqueada, uma aplicação web maliciosa servida por um servidor não fidedigno e extensões do navegador com acesso à página.

## O que o servidor pode e não pode fazer

| O servidor pode | O servidor não pode |
|---|---|
| Ver os ids das configurações, as equipas, os números de versão, as datas, os tamanhos dos blobs, o número e o tipo dos campos e os endereços IP dos clientes | Ver os nomes de máquinas, repositórios ou armazenamentos (estão cegados) nem qualquer valor de configuração |
| Ver o número de partes seladas de uma configuração (cada máquina, repositório e fornecedor de IA é uma parte própria, tal como as definições e as chaves) e, assim, ver que uma parte foi acrescentada ou removida | Ver o nome de uma parte |
| Recusar, atrasar ou eliminar configurações e o seu histórico | Servir o conteúdo de uma configuração como se fosse de outra, nem editá-lo, sem que o dispositivo o detete |
| Servir uma versão antiga a um dispositivo que nunca viu uma mais recente | Servir à CLI uma versão mais antiga do que uma que ela já viu |
| Ocultar-lhe uma versão ou guardar uma cópia de uma que apagou | Fazer passar uma versão por outra |

## No navegador

- A chave da organização fica dentro de um worker em segundo plano do navegador e não pode ser exportada. Um desbloqueio serve todos os separadores abertos.
- Os segredos aparecem mascarados, e um valor de cada vez é revelado durante 2 minutos.
- A configuração bloqueia a pedido, ao terminar a sessão ou após o tempo de inatividade que o membro escolher (5 minutos a 4 horas, 30 minutos por omissão), limitado pela organização. Um bloqueio termina também as sessões de comandos e o modo Permitir por sua conta e risco.

## Outras salvaguardas

- **Eliminar exige conhecimento.** Remover um valor guardado exige provar que o valor era conhecido, pelo que um agente com acesso parcial não consegue largar campos em silêncio.
- **Tokens rotativos.** Os tokens de configuração rodam a cada pedido, ficam ligados ao endereço IP da primeira utilização e expiram ao fim de 7 dias sem utilização.
- **Selado em repouso.** a cache local e os ficheiros de token guardam os segredos apenas como texto cifrado com uma chave do chaveiro do sistema operativo, pelo que um ficheiro de configuração ou uma cópia de segurança copiados não os expõem enquanto o selo estiver ativo (`rdc config seal off` e `REDIACC_SECRET_STORE=file` desativam-no; consulte [Sincronização do armazenamento de configuração](/pt/docs/config-storage-sync)).
- **Revogação.** Remover um membro elimina de imediato as suas chaves e tokens. O que já obteve fica no seu dispositivo, e a mudança de chave seguinte impede que a sua chave antiga abra versões posteriores.

## Resolução de problemas

| Erro | Causa | Solução |
|---|---|---|
| PRF not supported | A passkey não consegue produzir um segredo PRF | Use-a como chave de aprovação e desbloqueie com um fornecedor PRF ou com um telemóvel por QR |
| X25519 not supported | Navegador demasiado antigo | Atualize para Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+ |
| Already configured | Já existe um armazenamento para a organização | Gira-o em `/account/config-storage` |
| Token expired | Sem atividade durante 7 dias, ou uma mudança de rede | Execute `rdc auth login` ou `rdc vault enable` |
| Config came back at an older version | O servidor devolveu uma cópia mais antiga do que a que o dispositivo já tinha visto | Tente de novo e comunique o problema se persistir |
| Cannot remove last member | Bloquearia o armazenamento de forma permanente | Adicione primeiro outro membro |
| Approval refused | O comando mudou depois da aprovação, ou a aprovação já foi usada | Execute o comando de novo e aprove-o |

## Relacionado

- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Modelo de Segurança](/pt/docs/security-model)
- [Proxy e Executor](/pt/docs/proxy-and-executor)
