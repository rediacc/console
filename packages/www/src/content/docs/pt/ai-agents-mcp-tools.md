---
title: Referência de Ferramentas MCP
description: Todas as ferramentas que os servidores MCP do Rediacc oferecem, com a descrição e a indicação de serem ou não destrutivas, além de conversas de exemplo com agentes.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 35
language: pt
sourceHash: "29e1f8d19087e3c9"
sourceCommit: "dd7415b5bdfc94599c856345b9e87ba49d1dae92"
---

Os dois servidores MCP vão buscar as suas ferramentas a um único registo. O servidor remoto oferece todas as ferramentas, exceto as exclusivamente locais, e o servidor local oferece todas. Uma ferramenta destrutiva altera ou elimina dados. Num repositório grand, o servidor local pede primeiro a confirmação de uma pessoa. O servidor remoto pede a aprovação dessa pessoa no portal, onde a função estiver ativada, e caso contrário indica o comando que ela pode executar. Uma concessão só de leitura esconde por completo as ferramentas destrutivas.

## Conversas de exemplo

- **Verificar uma máquina.** "Qual é o estado da máquina de produção?" O agente chama `machine_status` e obtém os detalhes da ligação, os contentores, os serviços, os repositórios e a utilização de recursos.
- **Implementar.** "Implementa o gitlab na máquina de staging." O agente chama `repo_up` com os nomes do repositório e da máquina.
- **Acompanhar uma tarefa longa.** "Restaura a cópia de segurança de ontem à noite do nextcloud." O agente chama `backup_restore` e depois `job_wait` (até 50 segundos por chamada) e `job_logs` até a tarefa terminar.
- **Depurar.** "O repositório nextcloud está lento." O agente chama `machine_health`, `machine_containers` e `repo_logs` e depois sugere uma correção.

## Ferramentas remotas e locais

<!-- >>> translated-table: mcp-tools -->
| Ferramenta | Destrutiva | Descrição |
|---|---|---|
| `advisory_check` | não | Executa a sonda de um aviso em cada contentor em execução dos repositórios indicados (em todos os repositórios da configuração quando nenhum é indicado) e imprime um veredito por contentor: `exposed`, `vulnerable-unreachable`, `unaffected` ou `unknown`. |
| `advisory_list` | não | Lista os avisos selecionados do feed assinado do servidor de conta e dos ficheiros de feed importados com rdc advisory import. |
| `advisory_show` | não | Mostra um aviso selecionado: gravidade, a marca KEV, os ids de origem, os componentes, a especificação da sonda e a sua publicação. |
| `backup_browse` | não | Lista os ficheiros que um repositório contém. |
| `backup_cancel` | não | Cancela um backup em execução numa máquina remota. |
| `backup_check` | não | Comprova que o snapshot mais recente deste repositório proveniente da sua máquina abre com a frase-passe (passphrase), restaurando um ficheiro. |
| `backup_immutability_show` | não | Mostra a janela de eliminação adiada em vigor. |
| `backup_list` | não | Lista os artefactos de backup de uma máquina. |
| `backup_manifests` | não | Lista os manifestos de snapshots de backup registados no servidor, cada um com o repositório e a máquina de onde veio. |
| `backup_reconcile` | sim | Redefine o registo de bytes armazenados de um repositório para o que o armazenamento contém (nunca elimina dados de backup). |
| `backup_repair` | sim | Reenvia, a partir da cópia desta máquina, os dados de backup que o armazenamento perdeu ou guarda com erro. |
| `backup_restore` | sim | Transforma um artefacto de backup num repositório ativo. |
| `backup_retention` | não | Mostra a política de retenção de snapshots que o servidor aplica. |
| `backup_retention_preview` | não | Mostra que snapshots a próxima limpeza eliminaria e quanto espaço libertaria. |
| `backup_run` | não | Executa um backup agora. |
| `backup_snapshot` | não | Envia um snapshot de backup: tudo na primeira vez e, depois, apenas o que mudou. |
| `backup_status` | não | Mostra o estado dos backups e do temporizador numa máquina remota. |
| `backup_strategy_list` | não | Lista todas as estratégias de backup. |
| `backup_strategy_show` | não | Mostra os detalhes de uma estratégia de backup. |
| `backup_toc-key_sync` | sim | Instala a chave de listagem do repositório na respetiva máquina, ou substitui uma diferente. |
| `backup_undelete` | não | Cancela a eliminação adiada de um snapshot antes de esta entrar em vigor. |
| `backup_usage` | não | Mostra a quota de armazenamento de backup, os bytes armazenados e a utilização por repositório. |
| `backup_verify` | não | Verifica a âncora de backup de um repositório em relação ao armazenamento de backup. |
| `blueprint_list` | não | Lista as aplicações que podem ser instaladas, com o que cada uma faz e de que precisa. |
| `blueprint_show` | não | Mostra do que uma aplicação precisa, que perguntas faz e o comando que a instala. |
| `cluster_snapshot_list` | não | Lista os snapshots de grupo do cluster. |
| `cluster_status` | não | Lista todos os clusters ou, com o nome de um cluster, mostra a respetiva configuração completa. |
| `config_access_list` | não | Lista as chaves de acesso da configuração. |
| `config_prune` | sim | Remove o que sobra do ficheiro de configuração local `~/.config/rediacc/<config>.json`. |
| `config_reconcile` | sim | Reconstrói o repositório de estado local a partir do que a máquina reporta. |
| `config_show` | não | Mostra os detalhes da configuração atual. |
| `datastore_list` | não | Lista os datastores nomeados, onde estão anexados e o que contêm. |
| `datastore_snapshot_list` | não | Lista os snapshots de um datastore. |
| `datastore_status` | não | Mostra um datastore: backend, anexo, utilização, repositórios e snapshots. |
| `feedback_list` | não | Lista os relatórios de feedback visíveis para esta máquina: id, impressão digital curta, estado e datas. |
| `feedback_report` | não | Monta um relatório a partir do último comando com falha (--last), de um comando registado (`--command <n>`) ou apenas de uma mensagem, mostra exatamente o que seria enviado e envia após a confirmação. |
| `feedback_show` | não | Mostra um relatório de feedback pelo id (ou por um prefixo único), com estado, número de ocorrências e datas. |
| `incident_status` | não | Lista os incidentes da organização ou mostra um com o seu âmbito, janela, etapas por máquina e os relógios dos prazos de alerta antecipado, notificação e relatório final. |
| `job_cancel` | sim | Cancela um job desanexado em execução. |
| `job_dismiss` | sim | Abandona tickets de job localmente: os passos pendentes são descartados e o ticket deixa de aparecer. |
| `job_gc` | sim | Remove jobs concluídos e os respetivos logs. |
| `job_list` | não | Lista os jobs desanexados de uma máquina, do mais recente ao mais antigo. |
| `job_logs` | não | Reproduz ou acompanha o log de eventos de um job desanexado. |
| `job_status` | não | Mostra o estado de um job desanexado. |
| `job_wait` | não | Aguarda até 50 s que um job termine. |
| `legal_credits` | não | Mostra o saldo de créditos restante desta conta. |
| `legal_terms` | não | Imprime os links dos documentos legais no idioma dos textos de consentimento juntamente com os links vinculativos em inglês, a versão atual dos Termos de Serviço com checksum e URL do arquivo, a aceitação registada (do servidor de conta quando há login, desta configuração no modo anónimo) e a entidade contratante. |
| `machine_access_show` | não | Mostra as chaves de acesso associadas a uma máquina e os intervalos que cada uma resolve nela. |
| `machine_add` | não | Regista uma máquina existente acessível por SSH. |
| `machine_containers` | não | Lista os contentores Docker de uma máquina. |
| `machine_converge` | sim | Reinicia, um repositório de cada vez, cada daemon de repositório que ainda é executado num layout de runtime mais antigo, para que passe ao atual. |
| `machine_deprovision` | sim | Destrói uma máquina provisionada na nuvem e remove-a da configuração. |
| `machine_gpu_list` | não | Lista as GPUs detetadas numa máquina, os nomes de dispositivo CDI definidos pelas suas especificações e os repositórios aos quais cada dispositivo é concedido. |
| `machine_health` | não | Verifica a saúde de uma máquina para pipelines de CI/CD. |
| `machine_infra_show` | não | Mostra a configuração de infraestrutura de uma máquina (domínio base, IPs públicos, portas) e as definições TLS partilhadas (e-mail do certificado, token DNS da CF). |
| `machine_infra_tls_status` | não | Mostra o inventário de certificados em cache. |
| `machine_list` | não | Lista as máquinas. |
| `machine_provision` | sim | Provisiona uma nova máquina num fornecedor de nuvem com o OpenTofu. |
| `machine_prune` | sim | Remove de uma máquina os recursos órfãos do datastore e os snapshots obsoletos. |
| `machine_remove` | sim | Remove uma máquina da configuração. |
| `machine_repos` | não | Lista os repositórios implementados numa máquina. |
| `machine_restart-services` | sim | Reinicia os serviços do Rediacc numa máquina que ainda executam uma versão substituída, um de cada vez, confirmando que cada um executa a nova versão antes de passar ao seguinte. |
| `machine_scan-keys` | sim | Regista na configuração as chaves de anfitrião SSH da máquina, em substituição das que lá estão. |
| `machine_services` | não | Lista os serviços geridos pelo Rediacc numa máquina (nome, estado, subestado, número de reinicializações, memória, repositório resolvido para o nome com o original em repository_guid). |
| `machine_setup` | sim | Conclui a integração de uma máquina: instala o agente de servidor do Rediacc e prepara-a para alojar repositórios. |
| `machine_status` | não | Obtém os detalhes de ligação (IP, utilizador, porta, datastore), as informações do sistema, os contentores (repositório resolvido para o nome, original em repository_guid, domínio, autoRoute), os serviços (repositório resolvido para o nome), os repositórios (nome resolvido a partir do GUID, original em guid) e a utilização de recursos de uma máquina. |
| `provider_add` | não | Adiciona um fornecedor de nuvem. |
| `provider_list` | não | Lista os fornecedores de nuvem configurados para o provisionamento de máquinas. |
| `provider_remove` | sim | Remove a configuração de um fornecedor de nuvem. |
| `repo_admin_fsck` | não | Valida as referências da configuração (branches/HEAD) em relação aos objetos presentes numa máquina e reporta referências pendentes e commits órfãos. |
| `repo_cat` | não | Lê em stdout uma janela limitada de um ficheiro de um repositório (os diagnósticos vão para stderr). |
| `repo_checkout` | sim | Clona instantaneamente um commit imutável (ou a ponta de um branch) num novo fork de trabalho gravável e aponta o HEAD para ele. |
| `repo_commit` | não | Congela um fork de trabalho montado num novo commit imutável (como no git). |
| `repo_create` | sim | Cria um novo repositório. |
| `repo_delete` | sim | Elimina um repositório: um original é mantido durante pelo menos sete dias e pode ser recuperado; um fork é eliminado de imediato. |
| `repo_deleted_list` | não | Lista os repositórios eliminados que as máquinas ainda mantêm, com a máquina, o nome, o GUID, o tamanho e a data a partir da qual cada um é eliminado definitivamente. |
| `repo_diff` | não | Diff ao nível do ficheiro no estilo git entre dois repositórios fork. |
| `repo_down` | sim | Interrompe os contentores Docker de um repositório (executa Rediaccfile down). |
| `repo_exec` | sim | Executa um comando dentro de um contentor de um repositório. |
| `repo_flows` | não | Lista os fluxos de rede registados para um repositório numa janela de tempo: hora, processo, destino, bytes enviados e recebidos, e o ASN e o país do destino quando conhecidos. |
| `repo_fork` | sim | Cria um fork quase instantâneo de um repositório com um GUID NOVO e a sua própria rede (cópia totalmente independente). |
| `repo_gc` | sim | Recolha de lixo por alcançabilidade: elimina os objetos de commit imutáveis de uma máquina que nenhum branch ou HEAD alcança. |
| `repo_health` | não | Executa as verificações health() do Rediaccfile de um repositório e termina com 0 (ok), 1 (aviso) ou 2 (erro). |
| `repo_list` | não | Lista os repositórios de uma máquina. |
| `repo_log` | não | Imprime o histórico de commits alcançável a partir do commit atual de um fork de trabalho (ou de uma referência de commit), percorrendo a cadeia de pais registada por 'rdc repo commit'. |
| `repo_logs` | não | Mostra os logs da aplicação dos contentores de um repositório. |
| `repo_merge` | sim | Faz merge, de forma segura para o ciclo de vida, um commit ou fork de origem num fork de trabalho de destino. |
| `repo_migrate` | sim | Move um repositório e os seus forks para outra máquina com uma breve paragem; a máquina antiga mantém os discos antigos durante pelo menos sete dias. |
| `repo_opens` | não | Lista as aberturas de ficheiros registadas para um repositório numa janela de tempo: hora, processo e caminho, com os caminhos sensíveis marcados. |
| `repo_own-port` | não | Dá a uma porta de uma aplicação o seu próprio número na máquina. |
| `repo_pull` | sim | Transfere um repositório de outra máquina. |
| `repo_push` | sim | Envia o backup de um repositório para o armazenamento ou diretamente para outra máquina. |
| `repo_replicate` | não | Provisiona réplicas de leitura de um repositório. |
| `repo_replicate_remove` | sim | Remove todos os conjuntos de réplicas de um repositório: elimina os objetos k8s gerados (limitados por etiqueta), descarta os datastores fork, remove o snapshot e esquece o estado. |
| `repo_replicate_status` | não | Mostra os conjuntos de réplicas geridos: réplicas, nós anfitriões, datastores fork, snapshot e horários de atualização. |
| `repo_secret_get` | não | Mostra o digest SHA-256 de um segredo. |
| `repo_secret_list` | não | Lista as chaves e os modos dos segredos (nunca valores, nunca digests). |
| `repo_status` | não | Obtém o estado de um repositório (estado da montagem, daemon do Docker em execução, número de contentores, utilização de disco). |
| `repo_trim` | sim | Recupera espaço do pool do datastore a partir de repositórios montados (online, sem indisponibilidade). |
| `repo_undelete` | não | Recupera um repositório eliminado cujo disco a máquina ainda mantém, pelo nome ou pelo GUID, com @machine quando mais do que uma máquina o mantém. |
| `repo_up` | sim | Implementa ou atualiza um repositório (executa os passos up() do Rediaccfile e inicia o que não está em execução). |

<!-- <<< translated-table -->

## Ferramentas exclusivamente locais

Estas ferramentas leem o disco de quem chama, pelo que só o `rdc mcp serve` as oferece.

<!-- >>> translated-table: mcp-tools-local -->
| Ferramenta | Destrutiva | Descrição |
|---|---|---|
| `cluster_kubeconfig` | não | Obtém por SSH o kubeconfig do nó de controlo do cluster e guarda-o em cache local (0600) para o kubectl. |
| `config_audit_log` | não | Lê o log de auditoria das alterações feitas por esta configuração. |
| `config_audit_verify` | não | Verifica se a cadeia de hashes do log de auditoria não foi adulterada. |
| `config_current` | não | Mostra a configuração ativa: nome, ficheiro, servidor e canal resolvidos, estado do token. |
| `config_list` | não | Lista todos os ficheiros de configuração. |
| `forensics_verify` | não | Recalcula a cadeia de hashes dos ficheiros diários de auditoria e as cadeias de lotes forenses assinados de um diretório de evidências (um diretório de exportação do rdc incident) e lista cada lacuna e cada edição. |
| `incident_export` | não | Grava a janela do incidente num diretório: o registo do incidente com os seus relógios, a cronologia combinada, os agregados de bytes enviados, o manifesto bruto da cadeia e os ficheiros brutos que este lista, sob as chaves do manifesto. |
| `server_status` | não | Mostra o estado, o nível, o certificado e a imagem de um servidor instalado. |
| `version` | não | Imprime a versão da CLI, a plataforma, o canal de atualização e a licença ativa: o plano quando há login, "anonymous (FREE per repository)" sem login e "unknown (server unreachable)" quando o servidor de conta está inacessível. |

<!-- <<< translated-table -->

## Relacionado

- [Configuração do servidor MCP](/pt/docs/ai-agents-mcp)
- [Servidor MCP remoto](/pt/docs/ai-agents-mcp-remote)
- [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety)
