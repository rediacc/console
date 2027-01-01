---
title: "Regras de Rede"
description: "Endereços dos serviços, nomes de serviços, rotas, reencaminhamento de portas e armazenamento dentro de um repositório do Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: pt
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Regras de Rede

Cada repositório tem o seu próprio daemon Docker e a sua própria gama de endereços privados, e cada serviço recebe um endereço dessa gama. Estas regras descrevem como os serviços se encontram uns aos outros, como o tráfego chega até eles a partir do exterior e onde vivem os seus dados.

## Endereços e isolamento

- **Um endereço por serviço.** Os serviços ligam-se a `0.0.0.0` ou `localhost`, e o kernel redireciona a ligação para o endereço do próprio serviço. Ligar a `${SERVICE_IP}` continua a funcionar, mas não é necessário.
- **As verificações de saúde** podem usar `localhost` ou `${SERVICE_IP}`.
- **Os conflitos de portas entre repositórios não podem ocorrer.**
- **Os repositórios não conseguem alcançar-se uns aos outros.** O kernel bloqueia as ligações a endereços fora do intervalo do próprio repositório. A única exceção é um fork, cujas ligações ao intervalo do original são redirecionadas para os serviços do próprio fork, pelo que lê a sua própria cópia dos dados e nunca a do original.
- **O `docker run` simples não tem rede.** O daemon do repositório desativa a rede em ponte, pelo que um contentor iniciado à mão não tem acesso à rede. Use o `renet compose`, ou passe `--network host` a um contentor pontual.

## Nomes de serviços

Os serviços ligam-se uns aos outros pelo nome do serviço no compose, como `db` ou `redis`. Cada nome resolve-se para o endereço certo dentro do repositório. Os nomes DNS do próprio Docker não funcionam com a rede do anfitrião.

Não guarde `${DB_IP}` nem endereços em bruto em ficheiros ou bases de dados. Um fork redireciona os endereços do original, mas só uma geração: um fork de um fork continua a ter endereços que não levam a lado nenhum. Os nomes resolvem-se sempre corretamente.

## Rotas

O nome do serviço no compose é a primeira parte do URL da rota.

| Repositório | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Com um token da Cloudflare, os forks usam o certificado wildcard do original e não precisam de um novo. Sem token, cada endereço de um fork recebe [um certificado próprio](/pt/docs/networking-tls). Os domínios personalizados usam etiquetas Traefik e pertencem ao repositório original, pelo que não são adequados a forks. A configuração de domínios e de TLS está em [Configuração do Tráfego Público](/pt/docs/setup-infrastructure).

Reencaminhe as portas não HTTP com etiquetas:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Armazenamento

- Tudo o que o Docker guarda, incluindo imagens, volumes com nome e camadas de contentores, fica dentro do repositório encriptado. Tem backup e fork com o repositório.
- Recomendam-se bind mounts sob `${REDIACC_WORKING_DIR}` por clareza. Os volumes com nome também são seguros.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Os snapshots captam o repositório inteiro, incluindo os dados em bind mounts.
- O datastore é um pool de tamanho fixo. O `rdc machine status <machine> --system` mostra o espaço livre. Para o aumentar, consulte [Aumentar um datastore](/pt/docs/setup-datastore#grow-a-datastore).

## Relacionado

- [Regras do Rediacc](/pt/docs/rules-of-rediacc)
- [Rede](/pt/docs/networking)
- [Serviços](/pt/docs/services)
