---
title: "Canais de Lançamento"
description: "Em que diferem o Edge e o Stable, e qual o canal a usar."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: pt
sourceHash: "ae269d80d87b7991"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

O Rediacc distribui as atualizações da CLI por dois canais, **Stable** e **Edge**. Ambos se ligam ao mesmo produto, pelo que uma conta, o seu plano e os seus limites são idênticos em qualquer um. Os canais diferem apenas na rapidez com que uma versão chega a uma instalação.

## Comparar os canais

| | Stable | Edge |
|---|---|---|
| **Cadência de implementação** | Após 7 dias de soak no Edge | Cada merge no main |
| **Ideal para** | Produção e cargas de trabalho pagas | Acesso antecipado e avaliação |
| **Contrapartida** | As funcionalidades mais recentes chegam até 7 dias depois | Código mais recente e menos testado |
| **Planos, limites, conta e dados** | Iguais | Iguais |

O Edge é o predefinido: os scripts de instalação e o `rdc update` usam-no a menos que se escolha um canal ou já exista um guardado na configuração. A produção e as cargas de trabalho pagas escolhem o Stable. As correções críticas podem ser lançadas no Stable sem esperar pelo soak.

## Como funciona a promoção

1. Cada merge no main é lançado de imediato no Edge.
2. Após 7 dias no Edge, a versão é promovida para o Stable.
3. Uma correção crítica pode ir para ambos os canais ao mesmo tempo.

O Stable fica, por isso, atrás do Edge no máximo 7 dias, e o soak apanha as regressões antes de chegarem a ele.

## Um produto, dois canais

Uma conta vive na sua região de dados (`eu.rediacc.cloud`, `us.rediacc.cloud` ou `asia.rediacc.cloud`), qualquer que seja o canal em uso. Mudar de canal nunca toca na conta, nos seus dados nem na subscrição. Consulte [Regiões de Dados](/pt/docs/data-regions).

## Mudar de canal

A CLI usa o canal escolhido na instalação. Os comandos de instalação, a configuração dos gestores de pacotes e as etiquetas Docker por canal estão em [Instalação](/pt/docs/installation). Para mudar uma CLI instalada:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Política de versões

O administrador root de uma implementação define as versões de cliente mais antigas que o serviço aceita em **/account/admin/version-policy**, para que uma versão possa ser retirada sem esperar que todas as instalações se atualizem. Cada tipo de cliente (CLI, desktop e web) tem a sua própria linha.

1. **Adicionar** com o nome do tipo de cliente, junto a **Adicionar política para:**, abre uma nova linha para um tipo de cliente que não tem nenhuma.
2. **Edit** define a **Min Version**, abaixo da qual o serviço recusa o cliente, e a **Warn Version**, abaixo da qual o cliente é avisado para atualizar.
3. **Guardar**, ou **Adicionar** numa linha nova, regista a alteração com a hora e o administrador que a fez.

## Relacionado

- [Instalação](/pt/docs/installation)
- [Regiões de Dados](/pt/docs/data-regions)
