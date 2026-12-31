---
title: "nginx2root e as RCEs do PHP: Corrigir um Servidor de Produção numa Noite, Primeiro num Fork"
description: "Duas versões de segurança críticas em dois dias. Dos 43 contentores, 6 estavam realmente expostos. A atualização arriscada foi ensaiada numa cópia com dados reais, e a produção foi corrigida na mesma noite."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - nginx
  - php
  - case-study
featured: true
language: pt
audience: "Equipas que gerem as suas próprias aplicações web e têm de corrigir depressa quando sai um CVE crítico"
readerProblem: "Um aviso crítico transforma cada contentor numa emergência, e a atualização mais arriscada tem de ser testada em dados que ninguém se pode dar ao luxo de estragar."
benefit: "Corrija primeiro os contentores realmente expostos e ensaie a atualização arriscada numa cópia completa da produção antes de a produção mudar."
proofSource:
  - packages/www/src/content/blog/en/patching-nginx2root-and-php-fork-first.md
  - packages/www/src/content/docs/en/repositories-storage.md
  - packages/www/src/content/docs/en/tutorial-forking.mdx
sourceHash: "36e9d58066f15650"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Resumo.** Quando o nginx e o PHP lançaram correções críticas na mesma semana, uma equipa que gere as suas próprias aplicações web ficou com uma lista de 43 contentores e uma noite. Separar o vulnerável do exposto reduziu a emergência a 6 contentores, a atualização mais arriscada foi ensaiada primeiro numa cópia completa da produção e tudo ficou corrigido na mesma noite, sem perda de dados.
>
> - **43 contentores** verificados em minutos, perguntando a cada um o que executa.
> - **13** tinham uma versão antiga. Só **6** estavam ao alcance de um atacante.
> - A atualização mais arriscada, oito versões de migrações de base de dados, correu primeiro numa **cópia com dados reais**.
> - Um disco que encheu a meio de uma transferência foi aumentado em funcionamento em **3,9 segundos**, com a aplicação sempre a servir.

## O problema

A 18 de novembro, o nginx lançou correções para o **nginx2root** (CVE-2026-123007 e quatro falhas irmãs de execução remota de código). A falha principal está no controlo de fluxo do HTTP/2, tem pontuação 9,2 em CVSS 4.0 e afeta o nginx da 1.9.5 à 1.31.8 com o HTTP/2 ativo. As outras precisam de HTTP/3 atrás de um proxy, do proxy de email ou do resolver usado com `mirror`. Uma prova de conceito pública apareceu no mesmo dia.

A 19 de novembro, o PHP lançou as versões 8.5.13, 8.4.28, 8.3.37 e 8.2.36. As piores falhas, na gestão de sessões e na cache de fusos horários, podem acabar em execução de código. Um segundo grupo afeta apenas o PHP-FPM.

Dois avisos em dois dias num servidor com muitas aplicações é uma armadilha conhecida. Cada contentor com nginx ou PHP parece uma emergência, e a atualização com mais risco é a que tem menos tempo para testes.

## O que muda

- **Triagem pela exposição, não pela versão.** Vulnerável significa que o código tem a falha. Exposto significa que um atacante lhe consegue chegar. Só os contentores expostos são o trabalho desta noite.
- **Um ensaio com dados reais.** Um fork é uma cópia completa de uma aplicação com os seus dados, feita em segundos e isolada da produção. Uma atualização arriscada corre lá primeiro; a produção só vê passos que já funcionaram.
- **Um ponto de reversão antes de cada alteração.** Um fork feito mesmo antes da atualização é o caminho de volta se a atualização correr mal.

## Como funciona na prática

### 1. Perguntar a cada contentor o que executa

As tags das imagens não dizem que PHP está lá dentro, e um pacote da distribuição pode reportar a mesma versão do nginx antes e depois de uma correção de segurança. Por isso, perguntou-se diretamente a cada contentor em execução, um repositório de cada vez:

```bash
rdc term connect orders -c 'for c in $(docker ps --format "{{.Names}}"); do
  echo "$c: $(docker exec "$c" sh -c "nginx -v 2>&1; php -v 2>/dev/null | head -1")"
done'
```

![Funil de triagem: 43 contentores, 13 com nginx ou PHP, 13 numa versão antiga, 6 expostos](/img/blog-cve-triage-funnel.svg)

13 contentores tinham nginx ou PHP, e os 13 eram anteriores à correção. Pareciam 13 emergências.

### 2. Separar o vulnerável do exposto

![Caminho do tráfego: os visitantes usam HTTPS e HTTP/2 até ao proxy reverso, que reencaminha HTTP/1.1 simples para cada aplicação](/img/blog-cve-traffic-path.svg)

O proxy reverso à frente das aplicações termina o TLS e o HTTP/2 e fala com cada aplicação em HTTP/1.1 simples. As configurações do nginx dentro das aplicações não tinham HTTP/2, nem HTTP/3, nem `mirror`, nem proxy de email, por isso o nginx2root não tinha por onde entrar. Esses contentores passaram para "corrigir esta semana".

As falhas do PHP viajam dentro de pedidos web normais. Três aplicações web públicas executavam o PHP como módulo do Apache, estavam viradas para a internet e estavam uma versão de correção atrás. Os seus 6 contentores foram os primeiros. Como nenhuma usava PHP-FPM, as falhas exclusivas do FPM não se aplicavam.

### 3. Encontrar a correção oficial

Os artigos na web não concordavam sobre que imagens estavam corrigidas. O registo resolve a questão: as imagens oficiais baseadas em PHP registam o `PHP_VERSION` na configuração da imagem, que pode ser lida sem descarregar a imagem. Para uma correção distribuída como pacote da distribuição, a build do pacote dentro da imagem é a única resposta fiável (`dpkg-query -W nginx`), porque a string da versão não muda.

### 4. Ensaiar a atualização arriscada num fork

As pequenas versões de correção tinham pouco risco. Uma aplicação, o sistema de `accounting`, precisava de um salto de oito versões com migrações de base de dados sobre dados financeiros reais. Essa teve direito a ensaio:

![Implementação com fork primeiro: ponto de reversão, fork de teste, atualização e verificação, depois a produção](/img/blog-cve-fork-first-rollout.svg)

```bash
rdc repo fork accounting --tag cve-test
rdc repo up accounting:cve-test --no-start   # mount only, start nothing yet
```

Antes de arrancar o fork, o agendador e as filas de tarefas foram desligados no ficheiro compose, para que uma cópia de dados reais não pudesse enviar emails reais a clientes reais. Depois, o fork executou a atualização completa: as migrações terminaram sem erros, o endpoint de saúde respondeu e a página de login carregou no URL do próprio fork. A nova imagem também trazia o pacote do nginx corrigido, a única pergunta a que as notas de versão não conseguiam responder.

Se a imagem ainda trouxesse o pacote antigo, o plano era apagar o fork e esperar pela build seguinte, sem nunca reiniciar a produção por causa de uma atualização que não corrigia nada.

### 5. A produção, uma aplicação de cada vez

Cada aplicação seguiu a mesma rotina: fazer o fork de um ponto de reversão, fixar a tag exata corrigida, fazer pull, fazer o deploy com `rdc repo up <app> -y`, executar o passo de atualização da própria aplicação e depois verificar por dentro (versões, migrações) e por fora (o URL público).

Quando a transferência de uma imagem falhou com `no space left on device`, o repositório foi aumentado com a aplicação sempre a servir:

```bash
rdc repo expand website --size 12G
# Repository expanded (3.9s)
```

## Provas

Medido no nosso próprio servidor de produção a 20 de novembro:

| Medida | Resultado |
|---|---|
| Contentores verificados | 43 |
| Com nginx ou PHP numa versão antiga | 13 |
| Realmente expostos | 6 |
| Aplicações corrigidas nessa noite | 4 |
| Tempo até os contentores de cada aplicação voltarem a estar ativos | 6 a 66 s |
| Aumento do repositório em funcionamento, de 8 GB para 12 GB | 3,9 s |
| Contentores em execução sem nenhuma verificação de saúde a falhar no fim | 43 de 43 |

Todo o trabalho, da leitura dos avisos à última verificação, foi conduzido por um agente de IA (Claude Code) a trabalhar através do `rdc`, com acesso à produção concedido pelo operador antes de a sessão começar. O agente fez as experiências em cópias; a produção só viu passos que já tinham funcionado.

## Limites

- **Os pontos de reversão nunca foram testados.** Todas as atualizações funcionaram, por isso os forks feitos antes de cada alteração nunca foram restaurados. Uma reversão que nunca foi ensaiada é um plano, não uma garantia.
- **As cópias de aplicações em execução são crash-consistent.** Um fork feito com a aplicação a correr guarda o mesmo estado que ficaria depois de um corte de energia. As bases de dados recuperam disso, mas um encerramento limpo antes dá uma cópia mais limpa.
- **Um fork ensaia o software, não o kernel.** Os forks partilham o kernel do host, por isso uma atualização do kernel ou do sistema operativo não pode ser testada desta forma.
- **A triagem depende do caminho de rede.** O veredicto "não exposto" manteve-se porque o HTTP/2 parava no proxy. Uma configuração diferente precisa da sua própria verificação.
- **As tags flutuantes escondem imagens desatualizadas.** O `docker compose up -d` não faz pull de uma imagem que já tem, por isso uma tag flutuante pode apontar para a correção enquanto o servidor mantém a antiga. Fixar tags exatas torna visível a versão em execução.

## Próximo passo

A rotina do fork primeiro começa com o [tutorial de forking](/pt/docs/tutorial-forking): um fork, uma atualização, uma comparação.
