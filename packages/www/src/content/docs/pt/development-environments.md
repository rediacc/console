---
title: Ambientes de Desenvolvimento Que Arrancam em Segundos
description: Faça fork de um repositório de produção para um ambiente de desenvolvimento isolado e descartável em segundos, com os mesmos dados e serviços.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: pt
sourceHash: "18f994c9e44e7db7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Ambientes de desenvolvimento que arrancam em segundos

Os ambientes de staging afastam-se da produção por alterações manuais, versões desencontradas e dados desatualizados. Um [fork](/pt/docs/repositories) evita isso: é uma cópia de um repositório que partilha com a origem os dados não alterados, pelo que o ambiente arranca em segundos a partir dos dados reais e das definições de serviços reais, e quase não ocupa disco extra até divergir.

> Esta página descreve um caso de utilização, não um estudo de caso de um cliente.

## O que um fork dá a um programador

- **Paridade com a produção.** O fork tem os ficheiros, as bases de dados e as definições compose do original no momento do fork.
- **Velocidade.** O fork demora aproximadamente o mesmo para um repositório de 1 GB e para um de 100 GB. O `--up` monta e inicia os serviços no mesmo passo.
- **Isolamento.** O fork tem o seu próprio daemon Docker, endereços de loopback e ID de rede. O trabalho nele não pode tocar no original.
- **Custo baixo.** Os blocos partilhados são guardados uma só vez, pelo que só as alterações ocupam espaço.
- **Credenciais seguras.** Os [segredos do repositório](/pt/docs/repositories-secrets) não são copiados para os forks, pelo que uma cópia de desenvolvimento não pode atuar como o principal de produção perante serviços externos.

As credenciais escritas em ficheiros dentro do repositório são copiadas com os dados. Consulte [O que o Rediacc não isola](/pt/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Criar e descartar um ambiente

1. Faça fork do repositório e inicie-o:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Leia as rotas do proxy na saída, ou execute `rdc machine status server-1 --containers`. As rotas do fork ficam sob o subdomínio do original, por exemplo `api-fork-feature-x.my-app.server-1.example.com`.
3. Trabalhe no fork. O `rdc repo diff my-app:feature-x` mostra os ficheiros que mudaram.
4. Remova-o quando terminar:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Os mesmos comandos correm a partir de um script ou de uma tarefa de CI, já que o `rdc` é uma ferramenta de linha de comandos. Acrescente `--no-wait` ao `--up` quando o passo seguinte não precisar dos serviços prontos.

## Guardar um estado que vale a pena guardar

Um fork que se revele útil pode ser congelado num commit com nome e obtido de novo mais tarde. Consulte [Ramificação ao estilo Git](/pt/docs/repo-branching).

## Relacionado

- [Repositórios](/pt/docs/repositories)
- [Ramificação ao estilo Git](/pt/docs/repo-branching)
- [rdc repo diff](/pt/docs/repo-diff)
- [Recuperação com viagem no tempo](/pt/docs/time-travel-recovery)
- [Atualizações sem risco](/pt/docs/risk-free-upgrades)
