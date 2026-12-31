---
title: "Limites de recursos do repositório"
description: "Limite a memória, o CPU, a E/S de disco e o número de processos de um repositório, e dê-lhe um volume em RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: pt
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Limites de recursos do repositório

Um repositório não tem, por omissão, nenhum limite de memória, CPU ou E/S, pelo que um repositório ocupado pode tirar recursos ao anfitrião e a todos os outros repositórios nele. Um limite restringe o repositório como um todo: os seus contentores, o `up()` e o `down()` do seu Rediaccfile e o seu volume em RAM.

## Definir limites

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Opção | Significado |
|---|---|
| `--memory-max` | Limite de memória (`10G`). No limite, um dos contentores do repositório é terminado por falta de memória e nada fora do repositório o é |
| `--memory-high` | Ponto de estrangulamento abaixo do limite, acima do qual a memória é recuperada com mais força |
| `--cpu-max` | Limite de CPU em núcleos (`4`, `2.5`) ou em percentagem (`250%`) |
| `--io-max` | Limite de disco: qualquer subconjunto de `rbps=`, `wbps=` (bytes por segundo), `riops=`, `wiops=` (operações por segundo) |
| `--pids-max` | Limite de processos |
| `--ram-volume` | Tamanho do volume em RAM (ver abaixo) |
| `--clear-limits` | Remove todos os limites e o volume em RAM |
| `--force` | Permite um limite de memória abaixo da utilização atual do repositório |

- O valor `max` remove um único limite, por exemplo `--memory-max max` ou `--io-max wbps=max`.
- Uma alteração aplica-se ao repositório em execução sem reinício.
- Quando o limite é atingido, só o contentor que tem o maior processo é terminado. Os outros contentores e todos os outros repositórios continuam a funcionar.
- O `rdc machine status` mostra a utilização de memória face ao limite, as terminações por falta de memória e o volume em RAM, e nomeia todos os repositórios sem limite de memória.

## Quem pode alterar os limites

Os contentores, o Rediaccfile e as sessões de terminal do repositório não podem ler nem alterar os seus limites. Um agente de IA que altere os limites de um repositório grand precisa de `REDIACC_ALLOW_GRAND_REPO`, tal como para uma concessão de caminho. Um fork não precisa de nada.

Um fork herda os limites e o volume em RAM do original, pelo que um fork de um repositório com limites nunca corre sem limites.

## Volume em RAM

O `--ram-volume 8G` dá ao repositório um disco em RAM em `.ram` dentro da sua montagem. Os contentores ligam-se a um caminho dentro dele como a qualquer caminho do repositório, por exemplo `./.ram/data:/var/lib/data`.

As suas páginas contam para o limite de memória, pelo que o limite tem de ficar pelo menos 1 GB acima do tamanho do volume. O `--memory-max 10G --ram-volume 8G` é aceite, e o `--memory-max 8G --ram-volume 8G` é recusado.

| Evento | O que se perde |
|---|---|
| `repo down --unmount`, reinício planeado | O que o `down()` não guardar |
| Falha, corte de energia, reinício não planeado | Tudo desde o último `down()` |
| Backup ou fork | O volume não faz parte da imagem. O `up()` de um fork restaura a partir da última gravação do original |

Enquanto o volume está montado, o `up()` e o `down()` recebem `REDIACC_RAM_DIR`. O padrão: no `up()`, restaure os dados guardados para `$REDIACC_RAM_DIR` apenas quando `$REDIACC_RAM_DIR/.restored` não existir e crie depois esse marcador. No `down()`, pare os serviços e copie depois os dados para um diretório de gravação no repositório.

## Saída de rede dos forks

O `--egress <policy>` define o que um fork pode alcançar na rede: `none`, `registry`, `open` ou uma lista de anfitriões separada por vírgulas. As imagens de um fork são descarregadas pelo seu próprio daemon Docker, de registos de contentores conhecidos, em todas as políticas exceto `none`. O `--egress-shells bound|exempt` escolhe se as shells do terminal e do VS Code seguem essa política.

Um fork ao qual ninguém deu uma política tem `registry`: o próprio fork não alcança nada no exterior, e apenas o seu daemon Docker descarrega imagens. Para deixar o fork ligar-se ao exterior, indique os endereços de que precisa: `rdc repo policy set orders:test --egress api.example.com`. Um programa no fork que consulte um registo por si próprio precisa de ter também aí o anfitrião desse registo. Um fork continua a poder resolver nomes através dos servidores de nomes da sua máquina e pode ler as métricas da máquina com um token. `--egress none` acaba também com a resolução de nomes.

Um fork contém os dados e as palavras-passe reais da aplicação, por isso importa quem pode abrir a sua rede:

| O quê | Uma pessoa num terminal | Um agente de IA, um script |
|---|---|---|
| Nomes individuais e endereços individuais para os contentores | Sim | Sim, até 16, a menos que uma pessoa tenha definido `none` |
| A Internet inteira (`open`) ou um intervalo como `10.0.0.0/8` | Sim | Não |
| A Internet para o seu próprio terminal (`--egress-shells exempt`) | Sim | Sim |
| Deixar funcionar os serviços de correio, as tarefas agendadas e os workers (`--workers run`) | Sim | Não |
| Fechar a rede, reter os workers | Sim | Sim |

Um agente também pode indicar o endereço de um serviço de correio real. O `rdc repo policy get orders:test` e o `rdc machine status <machine>` mostram quem indicou que endereço, e quando.

Um nome tem de ser o de um único anfitrião: `com`, `github.io` ou `127.1` são recusados a um agente. Um nome dado por um agente abre no máximo 32 endereços públicos, e é resolvido de novo de poucos em poucos minutos. A política funciona por endereço. Um nome atrás de um front end partilhado, como uma CDN, abre também os outros sites que lá estão.

Um fork também não alcança o resto da sua própria máquina: nem outro repositório, nem o router, nem um servidor de correio do anfitrião. Uma aplicação que chama o seu próprio nome público, por exemplo uma página de início de sessão em `auth-test.example.com`, precisa desse nome na política. Se o nome levar a esta máquina e tiver sido um agente a dá-lo, só se abrem as portas 80 e 443. Uma máquina atrás de um router próprio (NAT) não conhece o seu endereço público, por isso aí abrem-se todas as portas desse endereço. O fork pode então usar tudo o que qualquer aplicação desta máquina disponibiliza ao público na web, incluindo a aplicação real.

A política abrange os contentores. O terminal do fork tem uma definição própria: `--egress-shells bound`, que é a predefinida, mantém-no sob a mesma política. Deixe-o assim quando um agente de IA trabalha no fork.

Um contentor num fork usa `--network host` ou `none`. As outras redes Docker são recusadas enquanto a sua rede estiver limitada.

## Os workers de um fork

Um fork retém os serviços que enviam correio, executam tarefas agendadas ou processam uma fila. O `renet compose up` deixa-os de fora, e o Docker recusa qualquer outra forma de arrancar um deles. Se um `up()` precisar de um deles, por exemplo com `renet compose exec worker`, falha e nomeia o serviço. Um comando próprio continua a ser executado na imagem de um worker, como uma migração: `renet compose run worker bin/migrate`. Um serviço é reconhecido de duas formas:

- Tem a etiqueta `rediacc.park`.
- O seu nome contém um destes como palavra inteira: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Um plural ou um número a seguir à palavra também conta, como em `mail-worker-2` ou `webhooks`. O mesmo vale para `mail` seguido de outra palavra, como em `mail-sender`. Uma parte de uma palavra não conta: `micronaut` continua a funcionar.

Um serviço que não é reconhecido não é retido, mesmo que envie correio por si só. Dê-lhe a etiqueta `rediacc.park` para o indicar. No sentido inverso, um serviço que só tem o nome de um worker, como um broker de mensagens chamado `queue`, precisa da etiqueta `rediacc.park: none` para arrancar.

O `rdc repo policy set orders:test --workers run` deixa-os funcionar nesse único fork a partir do seu próximo arranque, e `--workers held` volta a retê-los. A sua rede continua como a política diz, por isso um serviço de correio que funcione sob `registry` continua sem alcançar qualquer servidor de correio. Só uma pessoa num terminal pode ordenar `run`. O comando recusa um agente de IA, um script e `--yes`.

Num cluster Kubernetes, o próximo arranque retoma os CronJobs e os workers que o Rediacc tinha parado. Um CronJob suspenso por outra pessoa continua suspenso, e o comando nomeia-o. A política de rede de um fork não abrange um cluster: `--egress` não tem efeito nos seus pods.

| O que acontece ao fork | A sua política de rede e os seus workers |
|---|---|
| É feito um novo fork dele, ou é enviado por push para outra máquina | A nova cópia começa com `registry` e `held` |
| É movido com `rdc repo migrate` | Ambos vão com ele. Quando nenhuma pessoa ordena a mudança, os workers continuam retidos e uma rede aberta não o acompanha. Se uma pessoa tiver definido um deles em cada uma das duas máquinas, conta a definição mais restrita |
| É promovido | A aplicação é um original e executa os seus workers. Os seus dados antigos passam a ser um fork com `registry` e `held` |

## Forks criados com uma versão anterior

Um fork criado com uma versão anterior ainda não tem política, e pode haver quem trabalhe com ele todos os dias. Quando uma máquina é atualizada, cada fork é analisado uma vez:

| O fork nesse momento | O que acontece |
|---|---|
| Está em execução | Fica como está: aberto, com os seus workers |
| Uma falha ou um reinício parou-o, e tem arranque automático | O mesmo |
| Está parado | Recebe `registry` e `held` no próximo arranque, que indica que antes estava aberto |
| Está parado, e a sua própria licença ou o seu registo na máquina diz que é uma aplicação | Nada, a menos que a sua imagem mostre que foi copiado da aplicação. O `rdc` nomeia-o, e pergunta no próximo arranque num terminal |

Uma máquina que reinicia não analisa nada. Um fork que arranca sozinho funciona como antes até que o `rdc` volte a trabalhar com essa máquina.

Até que uma pessoa decida sobre um fork destes, o `rdc machine status` e o `rdc repo list` nomeiam-no. Decida sobre ele uma vez:

- `rdc repo policy set orders:test --egress open --workers run` mantém-no aberto.
- `rdc repo policy set orders:test --egress registry --workers held` sela-o.

## Fork ou aplicação restaurada

Sabe-se que um repositório criado com `rdc repo fork` é um fork. Um backup tem o mesmo aspeto, quer se torne uma cópia, quer a própria aplicação. Uma cópia começa limitada, como um fork, e o backup de um fork torna-se sempre uma. Para o backup de uma aplicação, o `rdc backup restore` verifica primeiro se a aplicação ainda está na sua máquina:

| A aplicação | Num terminal | Num script |
|---|---|---|
| Ainda está na sua máquina | Pergunta-se. Enter significa uma cópia | Uma cópia, para que nada envie o seu correio duas vezes |
| Já não está nela | Pergunta-se. Enter significa a própria aplicação | A própria aplicação |
| Está numa máquina que não responde | Pergunta-se. Enter significa a própria aplicação | A própria aplicação, com um aviso |

`--lineage fork` ou `--lineage original` di-lo de antemão. Quando a máquina não responde, a consola web pede essa escolha, e um agente de IA é recusado. Um agente de IA só pode dizer `fork`. A própria aplicação arranca com a rede aberta e com todos os seus workers.

Um repositório que foi antes restaurado ou carregado para uma tag de uma aplicação existente, como `orders:old`, pode ser uma coisa ou outra. Até que alguém diga o que é, conserva a sua rede e os seus workers, e cada arranque apresenta um aviso. Diga-o uma vez:

- `rdc repo policy set orders:old --lineage original` para uma aplicação real.
- `rdc repo policy set orders:old --lineage fork` para uma cópia.

Só uma pessoa num terminal o pode dizer. O comando recusa um agente de IA, um script e `--yes`, e nesse caso não altera nada. Declará-lo uma cópia também permite que os agentes de IA o alterem ou eliminem como qualquer outro fork, por isso o comando pergunta antes de o fazer.

Antes disso, uma pessoa também pode limitar a sua rede com `--egress`. O que foi definido para um fork continua em vigor quando uma máquina perde o registo que tinha disso: um fork que retinha os seus workers continua a retê-los.

O `rdc machine status <machine>` mostra a política de cada fork, se os seus workers funcionam, e quem o disse e quando. Nomeia todos os repositórios que ainda esperam uma resposta. Estas regras valem para o que é ordenado através do `rdc`. Quem é root na máquina não está sujeito a elas, por isso o acesso root pertence apenas às pessoas que podem decidir isto.

## Relacionado

- [Repositórios](/pt/docs/repositories)
- [Armazenamento e dimensionamento](/pt/docs/repositories-storage)
- [Serviços](/pt/docs/services)
