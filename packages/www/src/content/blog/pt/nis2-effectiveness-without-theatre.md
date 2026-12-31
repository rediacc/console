---
title: "O Teste de Intrusão Anual é Teatro de Conformidade. O Artigo 21(2)(f) da NIS2 Tornou Isso num Problema."
description: "A NIS2 pede provas de que as medidas de segurança e de recuperação funcionam na produção atual. Um exercício semanal numa cópia nova da produção transforma um teste anual num ano de registos datados."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - sre
  - dr-testing
  - effectiveness
  - incident-reporting
featured: false
language: pt
audience: "Responsáveis de SRE, gestores de operações e engenheiros de segurança em entidades essenciais ou importantes ao abrigo da NIS2 que conduzem exercícios de recuperação e de correções."
readerProblem: "Os auditores pedem provas de que os controlos funcionam na produção atual, e a equipa só tem um teste anual contra um staging desatualizado."
benefit: "Um exercício semanal numa cópia nova da produção, com registos datados que um auditor pode voltar a verificar, conduzido por um único engenheiro."
proofSource:
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/portal-runs.md
  - packages/www/src/content/docs/en/incident-reports.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
sourceHash: "7a9927b472b8694a"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
translatedFrom: en
---

> **Resumo.** A maioria das equipas de segurança testa a recuperação uma vez por ano, contra uma cópia de staging que deixou de se parecer com a produção há meses, e o Artigo 21(2)(f) da NIS2 pede agora provas de que as medidas são eficazes. Um exercício numa cópia nova da produção todas as semanas substitui esse único teste desatualizado por um ano de resultados datados.
>
> - **Para quem é:** responsáveis de SRE, gestores de operações e os engenheiros que conduzem os exercícios numa entidade essencial ou importante.
> - **O problema:** um "teste de intrusão anual contra staging" não mostra que um controlo funciona no sistema que está realmente em execução.
> - **O resultado:** uma rotina semanal que um único engenheiro consegue fazer: copiar a produção, testar a alteração, provar o restauro, registar o resultado, apagar a cópia.
> - **Um número:** um repositório de produção de 128 GB foi copiado em 7,2 segundos de ponta a ponta no [nosso teste do PocketOS](/pt/blog/i-tested-rediacc-against-the-pocketos-incident).

## O problema

Pergunte a uma equipa de SRE de média dimensão quando foi a última vez que recuperou um sistema inteiro (aplicações, bases de dados e configurações) e verificou que funcionava. A resposta habitual é "no exercício tabletop do ano passado."

O Artigo 21(2)(f) da NIS2 pede "políticas e procedimentos para avaliar a eficácia das medidas de gestão dos riscos de cibersegurança". Não diz "anual". O Artigo 21(2)(e) acrescenta a "segurança na aquisição, desenvolvimento e manutenção dos sistemas de rede e informação, incluindo o tratamento e a divulgação de vulnerabilidades". Lidas em conjunto, as duas medidas esperam que as alterações relevantes para a segurança sejam testadas num ambiente que se pareça com a produção atual, com provas de que o teste produziu um resultado.

O Artigo 21(2)(c) acrescenta a gestão de cópias de segurança e a recuperação de desastres. Uma cópia de segurança que nunca foi restaurada é um controlo que existe, não um controlo que demonstrou funcionar. A diferença entre "temos uma cópia de segurança" e "restaurámo-la na terça-feira passada e o sistema restaurado passou num smoke test" é precisamente a diferença sobre a qual um auditor pergunta agora.

### Porque é que o staging falha o teste

Há três coisas que separam o staging da produção quando a equipa chega a testar contra ele.

**A forma dos dados.** A produção tem a cauda longa: o campo de notas com 8.000 caracteres, a linha antiga com um NULL, o cliente que importou o histórico inteiro de um CRM. Uma amostra de 1% não a traz.

**A escala.** Uma consulta que responde em 50 ms com 10.000 linhas pode demorar 8 segundos com 12 milhões. As falhas por esgotamento de recursos dependem do volume de dados.

**A deriva de configuração.** A produção acumula variáveis de ambiente, segredos rodados, certificados renovados e feature flags que deviam estar desligadas. O staging tem a configuração do verão passado. As falhas de segurança vivem exatamente nessas diferenças.

Por isso, uma correção que passa em staging, um relatório de teste de intrusão limpo contra staging e um restauro bem-sucedido do staging dizem todos menos do que parecem.

### Porque é que as equipas se contentam com o staging

As ferramentas que testam contra dados reais são cobradas por teste. As funcionalidades de recuperação instantânea dos fornecedores de cópias de segurança montam uma cópia para um teste, mas cada teste continua a ser planeado e conduzido por um engenheiro, por isso a maioria das equipas fá-lo uma vez por trimestre. A virtualização de bases de dados dá cópias realistas das bases de dados mas deixa de fora os serviços das aplicações, as configurações e o estado dos contentores. As ferramentas de mascaramento resolvem o lado da privacidade dos dados de teste, não o lado da configuração. Um "restauro para um ambiente paralelo" feito à mão demora dias por exercício. Quando cada exercício custa mais à medida que o ambiente cresce, os exercícios tornam-se raros, e raro não é contínuo.

## O que muda

Quando uma cópia da produção demora segundos e ocupa pouco disco até divergir, um exercício deixa de ser um projeto. A cópia (o Rediacc chama-lhe fork) leva os dados, os contentores, a configuração e os hooks de ciclo de vida do repositório, corre isolada do original e é apagada quando o exercício termina. O funcionamento dos forks está explicado em [Tutorial: Forking](/pt/docs/tutorial-forking).

Para um programa NIS2, daqui resultam três coisas:

- **O sistema em teste é a produção atual**, copiada minutos antes do teste, e não uma cópia de staging do verão passado.
- **Os exercícios podem ser semanais** sem janela de manutenção, porque o original continua a servir enquanto a cópia existe.
- **As credenciais de serviços externos ficam fora da cópia** quando são guardadas como segredos do repositório, por isso um exercício não chama um fornecedor de pagamentos ou um relay de email com chaves reais ([Segredos do repositório](/pt/docs/repositories-secrets)).

## Como funciona na prática

Uma rotina semanal para um repositório de produção, conduzida por um único engenheiro. Aqui o repositório chama-se `orders`.

**1. Copiar a produção.** A tag leva a semana ISO, para que o registo se explique sozinho.

```bash
rdc repo fork orders --tag drill-2026w19
rdc repo up orders:drill-2026w19
```

**2. Aplicar na cópia a alteração em teste.**

```bash
rdc term connect orders:drill-2026w19 -c "apt-get install -y openssl=3.5.5-1"
```

A sessão corre apenas dentro da cópia. O isolamento entre repositórios está descrito em [Arquitetura](/pt/docs/architecture).

**3. Executar o smoke test da equipa contra o URL da própria cópia.** Este passo pertence à equipa: endpoint de saúde, login, uma transação real.

**4. Provar o restauro.** Restaurar um snapshot com um nome descartável e compará-lo mostra que a cópia de segurança abre e corresponde:

```bash
rdc backup verify orders --restore-test
rdc backup check orders
```

O `--restore-test` restaura o snapshot com um nome temporário, compara-o e apaga a cópia. O `rdc backup check orders` abre um snapshot recente com a frase-passe e restaura um ficheiro. Um snapshot que passa fica marcado como `proven` ([Verificar e reparar cópias de segurança](/pt/docs/backup-restore-verify)).

**5. Registar e limpar.**

```bash
rdc repo delete orders:drill-2026w19 -y
```

Quando o exercício corre através da consola web ou com `rdc --proxy`, cada passo aparece no [histórico de Runs](/pt/docs/portal-runs) da organização com o seu resultado, por isso o fork, a sessão de teste, a verificação e a eliminação formam um único rasto datado. À parte, as alterações de configuração, as recusas e as revelações feitas através do `rdc` são escritas num ficheiro de log local, encadeado linha a linha, que o `rdc config audit verify` verifica ([Log de auditoria](/pt/docs/ai-agents-safety-audit)).

Um engenheiro que faça isto todas as semanas termina o ano com 52 registos de exercícios datados em vez de um.

### Quando acontece um incidente

O Artigo 23 da NIS2 define três prazos: um alerta precoce em 24 horas, uma notificação em 72 horas e um relatório final no prazo de um mês após essa notificação. O relógio corre enquanto a equipa ainda está a restabelecer o serviço.

O dilema habitual é restaurar para servir os clientes ou congelar para preservar provas. Uma cópia elimina o dilema: faça o fork do repositório comprometido para guardar o seu estado para análise, e reponha o serviço a partir da última cópia de segurança limpa ao lado dele.

```bash
rdc repo fork orders --tag forensic-2026-05-09
rdc repo pull orders:serving-2026-05-09 --from offsite
rdc repo up orders:serving-2026-05-09
```

Nos planos pagos, um incidente declarado inicia os relógios de 24 horas e 72 horas, e o mês para o relatório final conta a partir da notificação. Os três relatórios faseados em JSON assinado, STIX 2.1 ou PDF estão planeados e ainda não estão disponíveis nas contas alojadas pela Rediacc ([Relatórios de incidentes](/pt/docs/incident-reports)). Os registos de fluxos de rede estão planeados e ainda não estão disponíveis nas contas alojadas pela Rediacc. Mostram volume e destino, não conteúdo ([Análise forense](/pt/docs/forensics)).

## Provas

- **Velocidade da cópia:** um repositório de produção de 128 GB fez o fork em 7,2 segundos de ponta a ponta, numa máquina de produção com o disco quase cheio ([teste do PocketOS](/pt/blog/i-tested-rediacc-against-the-pocketos-incident)). Outro hardware e outras organizações de repositório dão outros números; a rotina do exercício deve ser cronometrada no maior repositório da própria equipa.
- **Provas de restauro:** um snapshot só fica `proven` depois de o `rdc backup check orders` ou o `--restore-test` ter aberto conteúdo real com a frase-passe ([Verificar e reparar cópias de segurança](/pt/docs/backup-restore-verify)).
- **Provas de adulteração:** o log de auditoria local encadeia cada linha à anterior, por isso uma linha editada ou apagada quebra a cadeia a partir desse ponto ([Log de auditoria](/pt/docs/ai-agents-safety-audit)).

## Limites

| O que o Rediacc oferece | O que fica com a equipa |
|---|---|
| Uma cópia nova e isolada da produção para cada exercício | O próprio teste de intrusão: uma red team ou uma empresa de testes continua a fazer os testes |
| Testes de restauro que marcam um snapshot como `proven` | Os smoke tests e o que "a funcionar" significa para cada aplicação |
| Um histórico datado de cada comando executado através da consola web ou de `--proxy` | Os runbooks: quando fazer fork, quando fazer failover, quando avisar os clientes, quando chamar as autoridades policiais |
| Relógios de incidente e rascunhos assinados dos relatórios faseados (planos pagos) | Decidir se um incidente é notificável e submetê-lo à autoridade |
| Planeados para os planos pagos: registos de fluxos e avisos de anomalias nos repositórios com captura ativa | Um SIEM e um SOC 24x7: hoje não existe conector para Splunk, Datadog ou Sentinel |

Mais dois limites. Um fork partilha o kernel do host, por isso as atualizações do kernel e do sistema operativo não são testadas desta forma. E uma cópia feita com a aplicação em execução é crash-consistent, o mesmo estado que depois de um corte de energia, por isso a recuperação da base de dados no arranque faz parte do que o exercício testa.

Se a resposta a "quem gere o SIEM, o SOC e a notificação do Artigo 23" for "ninguém, por enquanto", essa conversa vem antes de qualquer ferramenta de exercícios.

## Próximo passo

Leia o mapa por artigo em [NIS2 e DORA](/pt/docs/legal-nis2-dora) e depois execute o passo 1 da rotina num repositório com o [Tutorial: Forking](/pt/docs/tutorial-forking). A perspetiva de procurement está no [artigo sobre a cadeia de abastecimento](/pt/blog/nis2-supply-chain-self-hosted), e a perspetiva de orçamento está em [a fatura real](/pt/blog/nis2-the-real-bill).
