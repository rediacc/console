---
title: "Avisos de Segurança: Verificações e Correções"
description: "A verificação de exposição e as estratégias de correção que o agente oferece para um repositório afetado, o que cada uma faz aos dados e as perguntas feitas antes de um fork de ensaio."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: pt
sourceHash: "3d13867263b71051"
sourceCommit: "fbaba986ab16064d5a009ec985e70b8ca47ba65d"
---

# Avisos de segurança: verificações e correções

A verificação de exposição indica se um repositório está afetado. As estratégias abaixo são as correções definidas para um repositório afetado, cada uma com a perda de dados indicada. O cartão de perguntas que as oferece no agente e a aprovação de uma correção por um administrador da equipa ([Avisos de segurança](/pt/docs/security-advisories#approvals)) estão planeados e ainda não ligados: hoje uma estratégia executa-se com os comandos `rdc` que nomeia.

## Verificação de exposição

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

A verificação executa a sonda do aviso sobre os contentores, sem chamar nenhum modelo. Uma sonda lê uma versão, um valor de ambiente, uma correspondência de configuração ou a exposição de um contentor, usando apenas binários permitidos, e a sua assinatura é verificada primeiro. Cada contentor recebe um veredito.

| Veredito | Significado |
|---|---|
| Exposed | Afetado e alcançável |
| Vulnerable, unreachable | Afetado mas não alcançável |
| Unaffected | Não afetado |
| Unknown | Não foi possível ler; nunca tratado como seguro |

O comando termina com `1` quando um repositório não pôde ser lido.

## Estratégias

| Estratégia | O que acontece | Perda de dados |
|---|---|---|
| Ensaio num fork e depois aplicação no local | A correção corre primeiro num fork e depois no repositório após um snapshot. Recomendada | Nenhuma em caso de êxito. Uma reversão perde as escritas posteriores |
| No local com um snapshot | Snapshot, aplicação, verificação. Para atualizações ao nível de patch | Uma reversão perde as escritas posteriores |
| Correção num fork e depois promoção | O fork é promovido e os dados antigos ficam como um fork de backup | Escritas entre o fork e a promoção |
| Promoção com congelamento de escritas | As escritas congelam, um fork final é corrigido e promovido, e as escritas retomam depois | Nenhuma. A indisponibilidade equivale ao congelamento |
| Promoção com atualização | As alterações desde o fork são fundidas antes da promoção | Possível, porque o merge trabalha sobre ficheiros. Não para repositórios com volumes de bases de dados; nada o impõe ainda |
| Blue-green por mudança de rota | O tráfego passa para o fork corrigido e pode voltar de imediato | Escritas que o fork não viu |
| Canary | Uma fração ponderada do tráfego vai primeiro para a imagem corrigida. Apenas repositórios de cluster | Nenhuma |
| Backup primeiro | Backup, aplicação no local, restauro em caso de falha | Um restauro perde as escritas posteriores |
| Mitigar sem atualizar | Uma alteração de configuração remove o gatilho | Disponibilidade, não dados |
| Ignorar, adiar ou aceitar o risco | O estado do caso muda, com um motivo | Nenhuma |

## Antes de um fork de ensaio

Planeado: o agente fará duas perguntas antes de um fork de ensaio, recomendando a escolha mais restrita, e mostrará o pedido da correção em modo só de leitura no chat como "Prompt from Rediacc, revision N". Até lá, ambas definem-se à mão:

1. **Saída de rede** do fork: um novo fork recebe `registry`, pelo que o próprio fork não alcança nada no exterior e apenas o seu daemon Docker descarrega imagens. O próprio fork continua a poder resolver nomes através dos servidores de nomes da sua máquina, e `none` acaba também com isso. `rdc repo policy set <fork> --egress` define `none`, `registry`, `open` ou uma lista de anfitriões (o fork alcança os anfitriões listados), ver [Saída de rede dos forks](/pt/docs/repositories-limits#fork-egress).
2. **Montagem de dados**: `rdc repo fork --read-only` executa os contentores do fork sobre uma vista só de leitura dos seus dados.

## Escolher

- Prefira o ensaio quando o repositório contém dados que não podem ser reconstruídos.
- Use um congelamento de escritas quando nenhuma escrita se possa perder e uma breve indisponibilidade seja aceitável.
- Use a mitigação quando ainda não existe uma versão corrigida.

## Relacionado

- [Avisos de segurança](/pt/docs/security-advisories)
- [Forks](/pt/docs/repositories)
- [Cópia de segurança e restauro](/pt/docs/backup-restore)
