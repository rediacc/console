---
title: Proxy e Executor
description: Como os comandos do navegador e dos clientes leves correm através de um serviço de comandos que prova a sua identidade e só vê o que cada comando precisa
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: pt
sourceHash: "0d448b1249e0eae7"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Proxy e Executor

Por predefinição, o `rdc` corre na máquina do operador, com a sua configuração e as suas chaves SSH, e liga-se diretamente aos servidores. O modelo de proxy divide isto em dois: um cliente leve e um **serviço de comandos** (o executor) que faz o trabalho. O botão Executar da [consola web](/pt/docs/web-console) e a opção `--proxy` da CLI são ambos clientes leves e falam o mesmo protocolo.

## Intenção do comando

Um cliente leve envia a intenção do comando: um identificador do comando (o seu caminho no contrato da CLI, por exemplo `repo up`) mais os parâmetros. O serviço de comandos procura o comando no mesmo contrato, resolve-o para a função subjacente do lado do servidor e executa-o através da sua própria ligação SSH. A saída é devolvida ao cliente em streaming.

O serviço de comandos é a própria CLI, iniciada como servidor com `rdc serve`. Tem duas colocações:

- **`--mode daemon`**: corre num anfitrião controlado pela organização, inscrito em modo headless como qualquer CLI (ver [Armazenamento de Configuração](/pt/docs/config-storage)), pelo que deriva a chave de configuração por si. O SSH nunca sai da rede da organização e nenhum sistema da Rediacc vê um segredo.
- **`--mode container`**: corre num contentor com chave da organização, alojado por região. Não guarda nenhuma chave de configuração e recebe apenas o que cada comando precisa.

## Sessões com o serviço alojado

O serviço de comandos alojado nunca recebe a chave da organização. Cada sessão decorre assim:

1. **Identidade comprovada.** O serviço abre a sessão com uma oferta assinada com a sua chave de identidade. O navegador e a CLI verificam a assinatura com as chaves fixadas no seu próprio código e confirmam a sessão, a organização, a região de destino e a validade. Uma oferta reescrita falha a verificação e nada é selado para ela.
2. **Chave de sessão associada.** O cliente e o serviço acordam uma chave de sessão associada à sessão, à organização e ao destino, de modo que nada selado para uma sessão se abre noutra.
3. **Material por comando.** Para cada comando, o navegador sela o comando, a sua aprovação e apenas os segredos de que esse comando precisa (o endereço e a chave SSH da máquina de destino, a credencial do repositório). O serviço descarta-os quando o comando termina.
4. **Saída selada.** A saída volta selada com a mesma chave de sessão. O servidor da conta e o edge transportam apenas texto cifrado.
5. **Limites.** Uma sessão termina após 30 minutos de inatividade, no máximo às 8 horas, e quando a configuração bloqueia no navegador.

Os comandos perigosos levam uma aprovação assinada pela chave de aprovação do membro para exatamente esse comando, e o serviço executa cada aprovação uma só vez. O trabalho sem supervisão, como as rotinas agendadas e as concessões a agentes, recebe apenas as máquinas e os repositórios aprovados para ele.

A mesma identidade de utilizador atravessa todas as etapas (abrir a sessão, selar o material, executar os comandos). O servidor da conta nunca reencaminha a sua própria credencial para o serviço. Para cada etapa, emite um token de curta duração atribuído ao utilizador real e volta a verificar a pertença desse utilizador de cada vez.

A metade `state` de uma configuração (dados de execução locais do anfitrião) nunca chega ao serviço.

## Apenas máquinas conhecidas

O serviço de comandos recusa uma máquina sem identidade de anfitrião registada (`SSH_HOST_KEY_UNPINNED`). Um administrador regista-a uma vez: a consola web analisa a chave de anfitrião da máquina e o administrador confirma a impressão digital, ou então `rdc machine scan-keys <machine>` regista-a a partir da CLI. Uma chave de anfitrião alterada é recusada até um administrador confirmar a nova.

## Passes de máquina

As pessoas e o serviço de comandos chegam às máquinas com passes de máquina: certificados SSH de cerca de 8 horas, assinados por uma autoridade que os administradores da organização detêm. As máquinas confiam na autoridade, não em chaves individuais. Um membro removido perde o acesso às máquinas quando o seu passe expira, ou de imediato através do corte de emergência.

## O que pode correr através de um proxy

Nem todos os comandos fazem sentido remotamente. Cada comando do contrato leva um indicador `proxyCapable`, e o serviço de comandos aplica-o no servidor, independentemente de qualquer configuração de políticas:

- Os **comandos do plano de máquina, não interativos** (deploy, backup, status, logs, etc.) são compatíveis com proxy.
- Os **comandos do plano de configuração** não são: editam a configuração, o que neste percurso é tarefa do browser (a consola web encaminha-os antes para o seu próprio editor de configuração).
- Os **comandos interativos** (terminais, sessões VS Code) não são: não há um TTY neste canal.
- Os **comandos de transferência do lado do cliente** (`rdc repo sync`) não são: movem dados entre o sistema de ficheiros do *cliente* e uma máquina, e o executor não tem os ficheiros do cliente.

A consola web lê a mesma flag para decidir se um comando recebe ou não um botão Executar, mas o executor recusa comandos não compatíveis independentemente do que o cliente enviar.

## O executor fictício

Em desenvolvimento, quando não está configurado nenhum executor real, o servidor da conta responde ele próprio aos pedidos de comando com streams fictícios e dados claramente falsos (nomes de recursos com o prefixo `mock-`). Isto torna toda a consola utilizável, incluindo formulários, streaming e renderização de resultados, sem necessidade de uma máquina ou de um desbloqueio. A execução real requer um executor real.

## Restringir de onde o executor se liga

O bucket `access` da configuração guarda os intervalos de origem IPv4 e IPv6 permitidos para as chaves SSH. Os intervalos podem ser definidos para toda a configuração, por chave e por máquina, de modo que uma máquina só aceite uma chave a partir dos endereços de onde o respetivo executor se liga.

- `rdc config access add <key> --public-key ... --hosted-executor` regista uma chave e associa os dois intervalos do executor alojado: `104.28.0.0/16` e `2a09:bac0::/29`. Ambos são intervalos de saída da Cloudflare observados, e não uma lista publicada pela Cloudflare, pelo que podem mudar.
- `rdc machine access set <machine> --key <key>` atribui uma chave a uma máquina; `--ipv4`, `--ipv6` e `--clear-ranges` ajustam os intervalos dessa máquina.
- `rdc machine access push <machine>` escreve as linhas de acesso na máquina, e `--dry-run` mostra o resultado sem alterar nada.
- `rdc machine access show <machine>` mostra as linhas de acesso em vigor.

`machine setup` volta a aplicar as linhas de acesso, pelo que uma máquina reconstruída recupera as suas restrições.

Um push que bloquearia a sessão SSH atual, porque o respetivo endereço fica fora dos intervalos da chave em uso, é recusado com `ACCESS_LOCKOUT` e nada é escrito. Um push é recusado com `ACCESS_FILE_CHANGED` quando o ficheiro mudou na máquina entretanto; nada foi aplicado, por isso o push pode ser repetido em segurança.

## Jobs, tickets e consulta periódica

Cada comando do plano de máquina é executado na máquina como um job: uma unidade systemd gerida pelo renet, com o estado e o registo de eventos guardados num spool na máquina. Uma ligação interrompida nunca pára o trabalho, e qualquer cliente pode retomar o job pelo seu identificador.

- **A janela de ligação.** O executor transmite os eventos de um job durante um máximo de 20 segundos, com uma linha de heartbeat a cada 10 segundos enquanto o fluxo está em silêncio. Um job que termina dentro da janela devolve o resultado no mesmo pedido. Um job mais longo devolve um resultado com `state: running` e o identificador do job, depois de uma linha `job` que traz a máquina e os jobs sobrepostos.
- **A consulta periódica.** O cliente pede então a `GET /v1/jobs/<id>/poll` os eventos posteriores à última linha vista, juntamente com o estado do job, e espaça os pedidos enquanto as respostas vierem vazias. `POST /v1/jobs/<id>/cancel` cancela o job. Ambas as rotas aplicam a mesma política do comando que iniciou o job, e a consulta que vê primeiro um estado terminal escreve o evento de auditoria uma única vez.
- **Os tickets.** Cada invocação escreve também um ticket na pasta de configuração da CLI (`jobs/<config>.jsonl`). `rdc job wait <id>` espera por um job e termina com o seu código de saída; `rdc job list`, `status`, `logs`, `cancel` e `gc` gerem o resto. Ctrl-C durante um acompanhamento desliga-se sem cancelar e sai com 130. Um acompanhamento cuja ligação não pôde ser restabelecida sai com 16 e mantém o ticket.
- **Os passos.** O trabalho que se segue a um job, como registar um resultado na configuração ou mostrar uma listagem, é um passo anotado no ticket e no spool. Um passo corre uma vez, no sítio que primeiro vê o job terminar: o próprio comando, `rdc job wait`, o aviso impresso pelo comando seguinte ou a consulta do executor. A reivindicação faz-se na máquina, pelo que dois observadores nunca executam o mesmo passo.
- **As sobreposições.** Um arranque que se sobrepõe a um job ativo no mesmo repositório ou na mesma máquina imprime um aviso com o comando que se liga ao job ativo. Quando a política de sobreposição recusa o arranque, o comando sai com 15 (`BUSY`), e a recusa indica os jobs sobrepostos em `overlaps`.
- **Os passos enquanto o cliente está ausente.** Um passo de sucesso só corre quando o job termina em `succeeded`, e um passo de falha, como uma reversão, só quando termina em `failed` ou é cancelado. Quando um job termina dentro da janela de ligação, o executor mantém a ligação mesmo que o cliente se desligue e executa os passos, pelo que um comando curto cujo cliente perdeu a resposta conclui na mesma os seus passos. Os passos só correm para um observador cuja configuração coincide com a que iniciou o job (o executor que mantém a ligação executa-os com essa configuração, pelo que a condição se cumpre); qualquer outra configuração mostra `N steps pending for config <name>`. O aviso impresso pelo comando seguinte executa os passos pendentes durante no máximo 20 segundos depois da saída desse comando, e só numa execução de texto interativa. Com `-o json`, `-q` ou MCP não executa nada e imprime `steps pending: rdc job wait <id>` no stderr. Enquanto nenhum observador viu o job terminar, o serviço continua a funcionar, mas os passos esperam: os nomes DNS, a sincronização de certificados e a listagem de URL depois de `repo up`, os agendamentos de cópias de um fork, de uma migração ou de uma restauração, e o registo de base que faz do próximo push um delta. `rdc job list` mostra `steps pending` até correrem.
- **As exceções.** Os comandos interativos (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i` e `repo logs -f`), as transferências do lado do cliente (`repo sync upload`, `download` e `status`, e `backup upload` e `download`), os comandos `job`, `serve`, `vscode serve status` e `stop`, e os comandos que não fazem nenhuma chamada ao renet, como `cluster kubeconfig` e `machine access push`, não correm como jobs. Os troços locais de OpenTofu de `machine provision` e `deprovision` correm no cliente como antes. Qualquer outro comando do plano de máquina é um job.
- **A retenção.** Um job de leitura terminado é guardado durante uma hora e qualquer outro job terminado durante sete dias. Um job com um passo que ninguém reclamou é guardado sete dias seja qual for a sua classe, e um job em execução nunca é removido. O spool guarda no máximo 2000 jobs terminados e 256 MiB, saindo primeiro os mais antigos; os limites ignoram um job com um passo por reclamar até se esgotarem os seus sete dias. A limpeza corre ao iniciar um job, no máximo uma vez por hora. A unidade systemd do job é parada na primeira leitura de estado ou passagem de limpeza que o vê terminado.

## Relacionados

- [Consola Web](/pt/docs/web-console), o cliente de navegador construído sobre este modelo
- [Armazenamento de Configuração](/pt/docs/config-storage), o armazém encriptado e as suas chaves
- [Modelo de Segurança](/pt/docs/security-model), o que o serviço de comandos consegue ver e o que não consegue
