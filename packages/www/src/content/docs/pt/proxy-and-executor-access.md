---
title: Acesso do Executor e Passes de Máquina
description: Como as pessoas e o serviço de comandos chegam às máquinas, e como restringir os endereços a partir dos quais as chaves SSH se podem ligar
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: pt
sourceHash: "2db6e84fc71217bb"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Acesso do executor e passes de máquina

As pessoas e o serviço de comandos chegam às máquinas com passes de curta duração, e uma organização pode restringir os endereços de rede a partir dos quais cada chave SSH se pode ligar. Para o modelo de execução, consulte [Proxy e Executor](/pt/docs/proxy-and-executor).

## Passes de máquina

Um passe de máquina é um certificado SSH válido durante cerca de 8 horas, assinado por uma autoridade que os administradores da organização detêm. As máquinas confiam na autoridade, não em chaves individuais. Um membro removido perde o acesso às máquinas quando o passe expira, ou de imediato através do corte de emergência.

## Registar a identidade de um anfitrião

O serviço de comandos só se liga a máquinas com uma chave de anfitrião registada. Uma chave de anfitrião alterada é recusada até um administrador confirmar a nova.

```bash
rdc machine scan-keys <machine>
```

O `--dry-run` mostra a verificação sem a registar. A consola web oferece o mesmo passo e mostra a impressão digital para confirmação.

## Restringir os endereços de origem

A secção `access` da configuração contém os intervalos IPv4 e IPv6 permitidos para as chaves SSH, definidos para toda a configuração, por chave ou por máquina. Uma máquina só aceita então uma chave a partir dos endereços de onde o seu executor se liga.

1. Registe uma chave com os intervalos do executor alojado:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Os dois intervalos são intervalos de saída observados do executor alojado, não uma lista publicada, pelo que podem mudar.

2. Atribua a chave a uma máquina:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   O `--ipv4`, o `--ipv6` e o `--clear-ranges` ajustam os intervalos dessa máquina.

3. Pré-visualize e escreva depois as linhas de acesso na máquina:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Leia as linhas em vigor com `rdc machine access show <machine>`.

O `machine setup` reaplica as linhas de acesso, pelo que uma máquina reconstruída recupera as suas restrições.

## Pushes recusados

| Erro | Significado | Ação |
|---|---|---|
| `ACCESS_LOCKOUT` | O push bloquearia a sessão SSH atual, porque o seu endereço está fora dos intervalos da chave em uso. Nada é escrito. | Acrescente o endereço atual aos intervalos, ou faça push a partir de um endereço permitido |
| `ACCESS_FILE_CHANGED` | O ficheiro mudou na máquina entretanto. Nada foi aplicado. | Repita o push |

## Relacionado

- [Proxy e Executor](/pt/docs/proxy-and-executor)
- [Modelo de Segurança](/pt/docs/security-model)
- [Consola Web](/pt/docs/web-console)
