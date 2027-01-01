---
title: "Snapshots a Frio"
description: "Pare um repositório durante o congelamento para que a imagem guardada seja consistente com a aplicação, e o que uma execução a frio recusa."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: pt
sourceHash: "2836918c2216fdac"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Snapshots a Frio

Um snapshot a quente é consistente em caso de falha: o estado após um corte de energia, sem indisponibilidade. A maioria das bases de dados e filas recupera a partir dele. Um snapshot a frio pára os contentores do repositório antes do congelamento, para que a aplicação abra a imagem sem ter de recuperar primeiro. O frio troca uma breve interrupção por essa garantia.

```bash
rdc backup snapshot my-app --cold
```

## O que faz uma execução a frio

Para cada repositório selecionado:

1. Pára os seus contentores através do hook `down()` do Rediaccfile.
2. Escreve o repositório em disco.
3. Confirma que os contentores pararam.
4. Faz uma cópia instantânea do repositório nesse momento.
5. Volta a iniciar os contentores.

O envio só começa depois de todos os repositórios estarem de novo ativos. A interrupção é a paragem e o arranque, e não cresce com o tamanho do repositório, porque a cópia demora o mesmo instante qualquer que seja o tamanho. Um repositório sem contentores em execução é registado num snapshot sem interrupção.

Paragem e arranque típicos por repositório: 5-15 s para um pequeno, 20-45 s para uma aplicação web com cache, 60-120 s para uma base de dados com filas e correio. Os repositórios reiniciam em simultâneo, pelo que o tempo total da execução depende do anfitrião.

## O que uma execução a frio recusa

Uma execução a frio nunca é rebaixada silenciosamente para a quente.

- **Contentores que não pararam.** O repositório é recusado. Não conseguir confirmar conta como não parado.
- **Uma licença ilegível.** Esse repositório é ignorado sem ser parado. Se nenhuma for legível, a execução é recusada antes de parar o que quer que seja.
- **Uma segunda execução a frio no mesmo datastore.** Um bloqueio ocupado recusa-a de imediato.

Se uma execução for interrompida com contentores parados, estes são iniciados de novo antes de ela terminar, e a recuperação da máquina reinicia-os se a execução tiver desaparecido.

## Verificar o resultado

Se o `up()` falhar depois do snapshot, os contentores são reiniciados diretamente e um watchdog continua a tentar até estarem em execução, seja qual for a sua política de reinício.

1. Execute `rdc machine status <machine> --containers` e compare com o conjunto esperado.
2. Leia a última linha de registo da execução, `Cold backup: post-snapshot restart summary`. Um `failed_repos` não vazio indica os repositórios a inspecionar.

## Agendas sobrepostas

Uma execução que ultrapasse o intervalo da sua agenda não coloca outra em fila. Os disparos do temporizador durante a execução são descartados, sem alarme nem recuperação, e o `Persistent=true` não os repete. Verifique `systemctl show <unit> -p ActiveEnterTimestamp` para um serviço que esteja a ativar há mais tempo do que o esperado. Para executar todos os ciclos, use `OnUnitInactiveSec` em vez de `OnCalendar`, que inicia cada execução depois de a anterior terminar e deixa a hora do dia derivar.

## Escolher entre quente e frio

| | Quente | Frio |
|---|-----|------|
| Consistência | Consistente em caso de falha | Consistente com a aplicação |
| Indisponibilidade | Nenhuma | Paragem e arranque por repositório |
| Frequência | De hora a hora ou mais rápido | Diária ou semanal |

Ambos escrevem no mesmo armazenamento de chunks, e os dados que ambos contêm são guardados uma só vez. Um repositório pode ter uma estratégia a quente de hora a hora e uma a frio semanal. As estratégias estão em [Backups agendados](/pt/docs/backup-restore-schedules).

## Relacionado

- [Snapshots de Backup](/pt/docs/backup-restore-snapshots)
- [Arranque Automático e Recuperação](/pt/docs/autostart-recovery)
