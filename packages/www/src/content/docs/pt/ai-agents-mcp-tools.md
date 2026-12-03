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
sourceHash: "d4e7987279ca0731"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Os dois servidores MCP vão buscar as suas ferramentas a um único registo. O servidor remoto oferece todas as ferramentas, exceto as exclusivamente locais, e o servidor local oferece todas. Uma ferramenta destrutiva altera ou elimina dados e, num repositório grand, pede primeiro a confirmação de uma pessoa. Uma concessão só de leitura esconde por completo as ferramentas destrutivas.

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
| `advisory_list` | não | Lista os avisos selecionados do feed assinado do servidor de contas e dos ficheiros de feed importados com rdc advisory import. |
| `advisory_show` | não | Mostra um aviso selecionado: gravidade, a marca KEV, os ids de origem, os componentes, a especificação da sonda e a sua publicação. |
| `backup_browse` | não | Lista os ficheiros que um repositório contém. |
| `backup_cancel` | não | Cancela um backup em execução numa máquina remota. |
| `backup_check` | não | Comprova que um snapshot armazenado abre com a frase-passe (passphrase), restaurando um ficheiro. |
| `backup_immutability_show` | não | Mostra a janela de exclusão adiada em vigor. |
| `backup_list` | não | Lista os artefatos de backup de uma máquina. |
| `backup_manifests` | não | Lista os manifestos de snapshots de backup registados no servidor. |
| `backup_reconcile` | sim | Redefine o registro de bytes armazenados de um repositório para o que o armazenamento realmente contém (nunca exclui um chunk). |
| `backup_repair` | sim | Reenvia, a partir da âncora desta máquina, os chunks que o armazenamento perdeu ou guarda com erro. |
| `backup_restore` | sim | Transforma um artefato de backup num repositório ativo. |
| `backup_retention` | não | Mostra a política de retenção de snapshots que o servidor aplica. |
| `backup_retention_preview` | não | Mostra quais snapshots a próxima limpeza excluiria e quanto espaço liberaria. |
| `backup_run` | não | Executa um backup agora. |
| `backup_snapshot` | não | Envia um snapshot do armazenamento de chunks: primeiro o inventário completo, depois as células alteradas. |
| `backup_status` | não | Mostra o status dos backups e do temporizador numa máquina remota. |
| `backup_strategy_list` | não | Lista todas as estratégias de backup. |
| `backup_strategy_show` | não | Mostra os detalhes de uma estratégia de backup. |
| `backup_toc-key_sync` | sim | Instala a chave de listagem do repositório na máquina dele, ou substitui uma diferente. |
| `backup_undelete` | não | Cancela a exclusão adiada de um snapshot antes que ela entre em vigor. |
| `backup_usage` | não | Mostra a cota de armazenamento de backup, os bytes armazenados e o uso por repositório. |
| `backup_verify` | não | Verifica a âncora de backup de um repositório em relação ao armazenamento de chunks. |
| `cluster_snapshot_list` | não | Lista os snapshots de grupo do cluster. |
| `cluster_status` | não | Lista todos os clusters ou, com o nome de um cluster, mostra a configuração completa dele. |
| `config_access_list` | não | Lista as chaves de acesso da configuração. |
| `config_prune` | sim | Remove o que sobra do ficheiro de configuração local `~/.config/rediacc/<config>.json`. |
| `config_reconcile` | não | Reconstrói o repositório de estado local a partir do estado real das máquinas (renet list all). |
| `config_show` | não | Mostra os detalhes da configuração atual. |
| `datastore_list` | não | Lista os datastores nomeados, onde estão anexados e o que contêm. |
| `datastore_snapshot_list` | não | Lista os snapshots de um datastore. |
| `datastore_status` | não | Mostra um datastore: backend, anexo, uso, repositórios e snapshots. |
| `feedback_list` | não | Lista os relatórios de feedback visíveis para esta máquina: id, impressão digital curta, status e datas. |
| `feedback_report` | não | Monta um relatório a partir do último comando com falha (--last), de um comando registado (`--command <n>`) ou apenas de uma mensagem, mostra exatamente o que seria enviado e envia após a confirmação. |
| `feedback_show` | não | Mostra um relatório de feedback pelo id (ou por um prefixo único), com status, número de ocorrências e datas. |
| `incident_status` | não | Lista os incidentes da organização ou mostra um com seu escopo, janela, etapas por máquina e os relógios dos prazos de alerta antecipado, notificação e relatório final. |
| `job_cancel` | sim | Cancela um job desanexado em execução. |
| `job_dismiss` | sim | Abandona tickets de job localmente: os passos pendentes são descartados e o ticket deixa de aparecer. |
| `job_gc` | sim | Remove jobs concluídos e seus logs. |
| `job_list` | não | Lista os jobs desanexados de uma máquina, do mais recente ao mais antigo. |
| `job_logs` | não | Reproduz ou acompanha o log de eventos de um job desanexado. |
| `job_status` | não | Mostra o status de um job desanexado. |
| `job_wait` | não | Aguarda até 50 s para um job terminar. |
| `legal_credits` | não | Mostra o saldo de créditos restante desta conta. |
| `legal_terms` | não | Imprime os links dos documentos legais no idioma da CLI junto com os links vinculantes em inglês, a versão atual dos Termos de Serviço com checksum e URL do ficheiro, o aceite registado (do servidor de contas quando há login, desta configuração no modo anónimo) e a entidade contratante. |
| `machine_access_show` | não | Mostra as chaves de acesso vinculadas a uma máquina e os intervalos que cada uma resolve nela. |
| `machine_add` | não | Registra uma máquina existente acessível por SSH. |
| `machine_containers` | não | Lista os contentores Docker de uma máquina. |
| `machine_converge` | sim | Reinicia, um repositório por vez, cada daemon de repositório que ainda roda num layout de runtime mais antigo, para que passe ao atual. |
| `machine_deprovision` | sim | Destrói uma máquina provisionada na nuvem e a remove da configuração. |
| `machine_gpu_list` | não | Lista as GPUs detectadas numa máquina, os nomes de dispositivo CDI definidos pelas suas especificações e os repositórios aos quais cada dispositivo é concedido. |
| `machine_health` | não | Verifica a saúde de uma máquina para pipelines de CI/CD. |
| `machine_infra_show` | não | Mostra a configuração de infraestrutura de uma máquina (domínio base, IPs públicos, portas), as configurações TLS compartilhadas (e-mail do certificado, token DNS da CF) e o ID da zona da Cloudflare. |
| `machine_infra_tls_status` | não | Mostra o inventário de certificados em cache. |
| `machine_list` | não | Lista as máquinas. |
| `machine_provision` | sim | Provisiona uma nova máquina num provedor de nuvem com o OpenTofu. |
| `machine_prune` | sim | Remove de uma máquina os recursos órfãos do datastore e os snapshots obsoletos. |
| `machine_remove` | sim | Remove uma máquina da configuração. |
| `machine_repos` | não | Lista os repositórios implantados numa máquina. |
| `machine_restart-services` | sim | Passa os daemons do renet que ainda executam um binário substituído para o binário instalado, uma unidade por vez, confirmando que cada uma está ativa antes de seguir para a próxima. |
| `machine_scan-keys` | não | Registra na configuração local as chaves de host SSH da máquina. |
| `machine_services` | não | Lista os serviços systemd gerenciados pelo Rediacc numa máquina (nome, estado, subestado, número de reinicializações, memória, repositório resolvido para o nome com o original em repository_guid). |
| `machine_setup` | não | Conclui a integração de uma máquina: instala o renet e a prepara para hospedar repositórios. |
| `machine_status` | não | Obtém os detalhes de conexão (IP, utilizador, porta, datastore), as informações do sistema, os contentores (repositório resolvido para o nome, original em repository_guid, domínio, autoRoute), os serviços (repositório resolvido para o nome), os repositórios (nome resolvido a partir do GUID, original em guid) e o uso de recursos de uma máquina. |
| `provider_add` | não | Adiciona um provedor de nuvem. |
| `provider_list` | não | Lista os provedores de nuvem configurados para o provisionamento de máquinas. |
| `provider_remove` | sim | Remove a configuração de um provedor de nuvem. |
| `repo_admin_fsck` | não | Valida as referências da configuração (branches/HEAD) em relação aos objetos presentes numa máquina e informa referências pendentes e commits órfãos. |
| `repo_cat` | não | Lê em stdout uma janela limitada de um ficheiro de um repositório (os diagnósticos vão para stderr). |
| `repo_checkout` | sim | Clona por reflink um commit imutável (ou a ponta de um branch) num novo fork de trabalho gravável e aponta o HEAD para ele. |
| `repo_commit` | sim | Congela um fork de trabalho montado num novo commit imutável (como no git). |
| `repo_create` | sim | Cria um novo repositório. |
| `repo_delete` | sim | Exclui um repositório e seus dados. |
| `repo_diff` | não | Diff em nível de ficheiro no estilo git entre dois repositórios fork com copy-on-write. |
| `repo_down` | sim | Interrompe os contentores Docker de um repositório (executa Rediaccfile down). |
| `repo_exec` | sim | Executa um comando dentro de um contentor de um repositório. |
| `repo_flows` | não | Lista os fluxos de rede registados para um repositório numa janela de tempo: hora, processo, destino, bytes enviados e recebidos, e o ASN e o país do destino quando conhecidos. |
| `repo_fork` | sim | Cria um fork CoW quase instantâneo de um repositório com um GUID e um networkId NOVOS (cópia totalmente independente). |
| `repo_gc` | sim | Coleta de lixo por alcançabilidade: exclui os objetos de commit imutáveis de uma máquina que nenhum branch ou HEAD alcança. |
| `repo_health` | não | Executa as verificações health() do Rediaccfile de um repositório e termina com 0 (ok), 1 (aviso) ou 2 (erro). |
| `repo_list` | não | Lista os repositórios de uma máquina. |
| `repo_log` | não | Imprime o histórico de commits alcançável a partir do commit atual de um fork de trabalho (ou de uma referência de commit), percorrendo a cadeia de pais registrada por 'rdc repo commit'. |
| `repo_logs` | não | Mostra os logs da aplicação dos contentores de um repositório. |
| `repo_merge` | sim | Mescla, de forma segura para o ciclo de vida, um commit ou fork de origem num fork de trabalho de destino. |
| `repo_migrate` | sim | Move um repositório para outra máquina com o mínimo de indisponibilidade: cópia em duas fases (sincronização em massa em execução, depois uma parada curta, sincronização do delta e início no destino) com troca de DNS. |
| `repo_opens` | não | Lista as aberturas de ficheiros registadas para um repositório numa janela de tempo: hora, processo e caminho, com os caminhos sensíveis marcados. |
| `repo_pull` | sim | Baixa um repositório de outra máquina. |
| `repo_push` | sim | Envia o backup de um repositório para o armazenamento ou diretamente para outra máquina. |
| `repo_replicate` | não | Provisiona réplicas de leitura de um repositório. |
| `repo_replicate_remove` | sim | Remove um conjunto de réplicas: exclui os objetos k8s gerados (limitados por rótulo), descarta os datastores fork, remove o snapshot e esquece o estado. |
| `repo_replicate_status` | não | Mostra os conjuntos de réplicas gerenciados: réplicas, nós hospedeiros, datastores fork, snapshot e horários de atualização. |
| `repo_secret_get` | não | Mostra o digest SHA-256 de um segredo. |
| `repo_secret_list` | não | Lista as chaves e os modos dos segredos (nunca valores, nunca digests). |
| `repo_status` | não | Obtém o status de um repositório (estado da montagem, daemon do Docker em execução, número de contentores, uso de disco). |
| `repo_trim` | não | Recupera espaço do pool do datastore a partir de repositórios montados (online, sem indisponibilidade). |
| `repo_up` | sim | Implanta ou atualiza um repositório (executa Rediaccfile up via renet compose e inicia os contentores). |

<!-- <<< translated-table -->

## Ferramentas exclusivamente locais

Estas ferramentas leem o disco de quem chama, pelo que só o `rdc mcp serve` as oferece.

<!-- >>> translated-table: mcp-tools-local -->
| Ferramenta | Destrutiva | Descrição |
|---|---|---|
| `cluster_kubeconfig` | não | Obtém por SSH o kubeconfig do nó de controlo do cluster e o guarda em cache local (0600) para o kubectl. |
| `config_audit_log` | não | Lê o log de auditoria das alterações feitas por esta configuração. |
| `config_audit_verify` | não | Verifica se a cadeia de hashes do log de auditoria não foi adulterada. |
| `config_current` | não | Mostra a configuração ativa: nome, ficheiro, servidor e canal resolvidos, estado do token. |
| `config_list` | não | Lista todos os ficheiros de configuração. |
| `forensics_verify` | não | Recalcula a cadeia de hashes dos ficheiros diários de auditoria e as cadeias de lotes forenses assinados de um diretório de evidências (um diretório de exportação do rdc incident) e lista cada lacuna e cada edição. |
| `incident_export` | não | Grava a janela do incidente num diretório: o registro do incidente com seus relógios, a linha do tempo mesclada, os agregados de bytes enviados, o manifesto bruto da cadeia e os ficheiros brutos que ele lista, sob as chaves do manifesto. |
| `server_status` | não | Mostra o estado, o nível, o certificado e a imagem de um servidor instalado. |
| `version` | não | Imprime a versão da CLI, a plataforma, o canal de atualização e a licença ativa: o plano quando há login, "anonymous (FREE per repository)" sem login e "unknown (server unreachable)" quando o servidor de contas está inacessível. |

<!-- <<< translated-table -->

## Relacionado

- [Configuração do servidor MCP](/pt/docs/ai-agents-mcp)
- [Servidor MCP remoto](/pt/docs/ai-agents-mcp-remote)
- [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety)
