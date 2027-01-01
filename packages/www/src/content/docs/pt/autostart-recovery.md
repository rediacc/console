---
title: "Arranque Automático e Recuperação"
description: "Como o arranque automático levanta os repositórios no arranque da máquina, como o reconciliador periódico recupera os repositórios que caem mais tarde e como inspecionar o estado da recuperação."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: pt
sourceHash: "03b14ffb143cdc05"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Arranque Automático e Recuperação

Os repositórios com o arranque automático ativado sobem por si no arranque da máquina. Se algum cair depois, um reconciliador periódico repõe-no, sem pedido de confirmação nem reinício manual. Ativar e desativar o arranque automático está descrito em [Serviços: Arranque Automático no Boot](/pt/docs/services-autostart).

## Como funciona o arranque automático

Ativar o arranque automático acrescenta um ficheiro de chave aleatório como segundo método de desbloqueio do volume encriptado do repositório, para que a máquina o monte sem a chave de disco. A chave de disco continua a funcionar sem alterações. No arranque, a unidade `rediacc-autostart.service` monta cada repositório de arranque automático, inicia o respetivo daemon Docker e executa o hook `up()` do Rediaccfile. No encerramento, executa o `down()`, para o Docker e fecha os volumes.

> **Nota de segurança:** o ficheiro de chave abre o repositório sem a chave de disco. Qualquer pessoa com root na máquina pode montar os repositórios de arranque automático. Pondere isso face ao modelo de ameaças antes de ativar o arranque automático em repositórios sensíveis.

Os repositórios criados antes de existir o desbloqueio rápido por ficheiro de chave pagam, em cada montagem, uma derivação de chave de vários segundos. Convertê-los é uma tarefa do operador na máquina, com o repositório desmontado.

## O reconciliador periódico

O arranque automático corre uma vez por arranque, e o watchdog do router só reinicia contentores dentro de um repositório montado com um daemon Docker em execução. O reconciliador cobre o resto. A unidade `rediacc-autostart-reconcile.timer` dispara cerca de cada 3 minutos e verifica cada repositório de arranque automático:

1. O volume está montado?
2. O daemon Docker está em execução?
3. Os serviços estão ativos?

Quando uma verificação falha, o reconciliador monta o volume, inicia o daemon e executa o `up()`, usando o ficheiro de chave. Os repositórios saudáveis, os repositórios pertencentes a um [backup a frio](/pt/docs/backup-restore-cold) em curso e os repositórios na sua janela de espera são ignorados.

| Camada | Trata de |
|-------|---------|
| Watchdog do router | Um contentor que falhou dentro de um repositório saudável |
| Reconciliador | Um repositório cujo volume ou daemon Docker desapareceu |

## Espera crescente e marcadores de falha

Um repositório que não consegue recuperar é tentado de novo com atrasos crescentes.

| Número de falhas | Espera antes da tentativa seguinte |
|---------------|------------------------------|
| 1 | 1 minuto |
| 2 | 2 minutos |
| 3 | 5 minutos |
| 4 | 15 minutos |
| 5 | 30 minutos |
| 6 e seguintes | 60 minutos |

Após 5 falhas consecutivas, o reconciliador escreve um ficheiro marcador e regista um erro. O marcador sobrevive à rotação dos registos e significa que o repositório precisa de atenção do operador. A recuperação automática continua, com uma tentativa a cada 60 minutos. Uma recuperação bem-sucedida remove o marcador.

Causas comuns:

- Uma licença do repositório não fidedigna ou expirada.
- Um ficheiro de chave eliminado, o que não deixa forma de montar sem a chave de disco.
- Um Rediaccfile com erro, como um erro de sintaxe ou um `up()` que falha sempre.

## Inspecionar a recuperação

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Cada ficheiro marcador tem o nome do GUID de um repositório. Associe-o a um nome com `rdc repo list`. Depois de corrigida a causa, a tentativa seguinte ocorre no prazo de 60 minutos. Para tentar de novo no ciclo seguinte do temporizador, elimine o marcador e a espera guardada:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Relacionado

- [Serviços: Arranque Automático no Boot](/pt/docs/services-autostart)
- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
