---
title: "Backup e Restauro"
description: "Faça snapshot de repositórios encriptados para um armazenamento em chunks endereçado por conteúdo, onde só as células alteradas são enviadas e cada snapshot restaura diretamente. Ou mantenha uma cópia noutra máquina. Restaure em qualquer lugar, e automatize com estratégias nomeadas e temporizadores systemd."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: pt
sourceHash: "298273c0b2b06ffe"
sourceCommit: "f234573499da7213e9e04b6629ec748a7a593753"
---

# Backup e Restauro

O Rediacc faz backup de repositórios encriptados e restaura-os na mesma máquina ou numa diferente. Os backups são encriptados porque o repositório também o é: o que sai da máquina é o texto cifrado, e a sua credencial LUKS do repositório é necessária para restaurar.

Existem duas formas de fazer backup, e respondem a perguntas diferentes.

- **Snapshots para armazenamento em chunks** (`rdc backup snapshot`) mantêm um histórico pelo qual pode retroceder. Este é o caminho principal.
- **Uma cópia noutra máquina** (`rdc repo push`, `rdc repo pull`) mantém o repositório tal como está agora, em hardware que controla. Nenhuma conta na nuvem está envolvida.

São independentes. Um repositório com backup feito de uma forma não tem backup feito da outra.

## Como funcionam os snapshots

A imagem do repositório é cortada em células de tamanho fixo, sobre uma grelha fixa. Cada célula é ou um buraco, o que significa que nunca ali foi escrito nada, ou está guardada sob uma chave que **é** o SHA-256 do texto cifrado dessa célula.

É dessa única decisão que vêm todas as propriedades.

**Só as alterações reais custam alguma coisa.** O primeiro snapshot envia todas as células escritas. Cada execução seguinte pergunta ao sistema de ficheiros quais os extents que foram tocados, lê e faz hash apenas desses, e envia apenas as células que o armazenamento ainda não tem. Um repositório cujos dados mal se mexeram envia quase nada, e a execução demora minutos em vez de tanto tempo quanto a imagem for grande.

**Dados idênticos são guardados uma única vez.** Como a chave é o hash do conteúdo, dois snapshots que partilham uma célula partilham o objeto, e o mesmo acontece com um repositório e os seus [forks](/pt/docs/tutorial-forking): uma família de forks faz backup contra uma única linhagem em vez de duplicar o seu pai.

**Restaurar um snapshot antigo não é mais lento do que restaurar um recente.** Não há uma cadeia de incrementos a reproduzir. Restaurar resolve o snapshot numa lista completa de células e vai buscar essas células diretamente, pelo que o tempo de restauro acompanha o tamanho da imagem e a sua largura de banda, não há quanto tempo anda a fazer backups. Os buracos permanecem buracos, pelo que uma imagem esparsa restaura esparsa, e uma célula que aparece em vários lugares da imagem é descarregada uma única vez.

**Cada snapshot sustenta-se por si só.** Não há um "backup completo" que não pode perder, nem uma janela em que um incremento partido invalida os seguintes. Qualquer snapshot na lista é diretamente restaurável.

**A verificação é re-hashing, não confiança.** Uma vez que a chave é o hash do conteúdo, verificar um backup significa ir buscar células e fazer hash delas. `rdc backup verify` faz amostragem; `rdc backup verify --deep` refaz o hash de todas as células registadas.

**Uma execução interrompida não é desperdiçada.** O envio retoma sem reenviar células que já chegaram, e reiniciar um restauro parcial refaz o hash do que já está em disco e reutiliza-o em vez de o descarregar de novo.

### O que lhe custa

A quota é contada em **bytes físicos únicos armazenados**: o que está efetivamente retido após a deduplicação, não a soma do que os seus snapshots representam logicamente. Trinta snapshots de um repositório que muda lentamente custam próximo de um.
`rdc backup usage` mostra os bytes armazenados face à sua quota, que é um número por subscrição, começando em 10 GB num plano Community.

Uma máquina com licença gratuita não tem cópia de segurança alojada, e os verbos de backup recusam-na com uma mensagem de atualização. Registe uma conta (o plano Community é gratuito), inicie sessão nela com a máquina e as respetivas cópias passam a contar para os 10 GB de armazenamento alojado.

### O que os snapshots precisam

O envio de snapshots passa pelo servidor de conta, que autoriza cada execução contra a licença instalada do repositório e entrega à máquina uma autorização de curta duração para escrever. Portanto, este caminho precisa de um servidor de conta que a máquina consiga alcançar e de um repositório licenciado. Sem eles, o snapshot é recusado em vez de silenciosamente ignorado, e `rdc backup manifests`, `rdc backup usage` e `rdc backup retention` não têm nada para ler.

Isso inclui o `--dry-run`. A licença é lida antes de a execução decidir se está a planear ou a enviar, pelo que um dry run é uma pré-visualização do trabalho, não uma forma de experimentar o comando sem credenciais.

O envio e receção máquina a máquina não precisam de nenhum dos dois. São uma transferência direta entre duas máquinas já presentes na sua configuração.

### O que um snapshot não promete

- **Um snapshot cobre um repositório, não a sua máquina inteira de uma vez.** Cada repositório é capturado no seu próprio instante. Se dois repositórios dependerem um do outro, os seus snapshots não são um par coordenado.
- **Não é replicação contínua.** Um snapshot é um ponto que capturou, e pode perder tudo o que foi escrito desde o último. Quanto isso representa depende da frequência com que executa.
- **Os objetos armazenados são write-once, não WORM certificado.** As células são escritas com uma condição apenas de criação, a autorização que uma máquina recebe não pode apagar nada, e as eliminações acontecem do lado do servidor, sob política de retenção. Isso é uma barreira real contra uma máquina comprometida destruir os seus próprios backups. Não é uma certificação de conformidade, nem é auditado como tal.

### Destinos

Uma estratégia pode escrever no armazém `home`, numa segunda região alojada ou num bucket de cliente registado, e cada destino é um ponto de recuperação próprio. Os armazéns, a indicação do armazém de um destino, o restauro com `--from` e o estado por destino estão na página [Destinos de backup](/pt/docs/backup-destinations). `--to` e `--from` em `repo push` e `repo pull` continuam a indicar apenas uma máquina.

### Comandos de armazenamento em chunks

```bash
# Enviar um snapshot. A primeira execução semeia, as seguintes enviam só as células alteradas.
rdc backup snapshot my-app

# Planear sem enviar: reporta o que seria movido.
rdc backup snapshot my-app --dry-run

# Parar os contentores, congelar, reiniciar, depois enviar.
rdc backup snapshot my-app --cold

# Desconfiar da âncora local e reenviar o inventário completo.
# Isto reenvia tudo e volta a debitar a quota; use apenas quando
# a âncora é conhecidamente má.
rdc backup snapshot my-app --reseed

# Verificar o inventário armazenado e a sua quota.
rdc backup verify my-app
rdc backup manifests my-app
rdc backup usage
```

| Opção | Descrição |
|--------|-------------|
| `<repo-ref>` (posicional) | Repositório a fazer snapshot |
| `--dry-run` | Apenas planeamento: sem envio. Reporta o que seria movido |
| `--cold` | Parar os contentores, congelar, reiniciar, depois enviar. Não pode ser combinado com `--dry-run` |
| `--reseed` | Desconfiar da âncora local e enviar um inventário completo. Reenvia tudo e volta a debitar a quota |
| `--accept-identity-change` | Assume a imagem como a nova base quando a sua identidade LUKS mudou ou ela encolheu. Envia um snapshot completo, e uma execução agendada nunca o leva consigo |
| `--read-bwlimit <limit>` | Limite da velocidade com que o snapshot lê a imagem do disco, nas mesmas unidades de `--bwlimit` (padrão `50M`, `0` = sem limite) |
| `--hash-parallelism <n>` | Número de workers de hash (padrão `1`, `0` = um por CPU, até `16`) |
| `--debug` | Ativar saída detalhada |

O limite de envio e o limite de leitura são separados. `--bwlimit` limita o que é enviado e, por padrão, não tem limite; `--read-bwlimit` limita a velocidade com que a imagem é lida e processada por hash a partir do disco. O `ionice` afeta apenas o escalonador de E/S BFQ, portanto, com `mq-deadline` ou `none`, é o limite de leitura que restringe a carga do disco.

## Snapshots a Frio (`--cold`)

Um snapshot a frio para um repositório antes de o congelar, pelo que a imagem armazenada é consistente com a aplicação em vez de apenas consistente com uma falha. Corre na própria máquina:

```bash
# Todos os repositórios no datastore predefinido.
sudo renet backup snapshot --cold

# Apenas os repositórios que indicar. --repo recebe um GUID de repositório e repete-se.
sudo renet backup snapshot --cold --repo <guid> --repo <guid>
```

`--cold` não pode ser combinado com `--dry-run`. Um dry run que para contentores não é dry, e um que não para não é cold, pelo que o renet recusa a combinação em vez de escolher um significado por si.

### O que uma execução a frio faz

Para cada repositório selecionado, por esta ordem:

1. Parar os seus contentores.
2. Sincronizar com o disco o ponto de montagem do repositório e o datastore.
3. Confirmar que os contentores realmente pararam.
4. Fazer um reflink copy-on-write da imagem do repositório.
5. Reiniciar os contentores.

Só depois é que o envio começa, com todos os repositórios já novamente ativos.

A interrupção é o congelamento, não a transferência. Um reflink é apenas metadados, pelo que demora o mesmo tempo quer o repositório tenha 1 GB ou 100 GB. Um envio não funciona assim: cresce com os bytes que mudaram, e um primeiro snapshot envia todo o inventário não vazio. Manter os contentores parados até o envio terminar prenderia a interrupção ao tamanho dos dados, o que, numa primeira semente, significa horas em vez de milissegundos.

Cada repositório selecionado é parado dentro de uma única janela, em vez de um de cada vez. Isso custa uma interrupção ligeiramente mais longa por repositório, e compra um único ponto de consistência para todo o conjunto.

Um repositório sem contentores em execução já está silencioso. É capturado sem qualquer interrupção, e isso é um resultado normal, não uma falha.

### O que a interrupção custa

Medido numa máquina real, a interrupção total foi de **222 ms**:

| Fase | Medido | O que acontece |
|-------|----------|--------------|
| `cold_down` | 64 ms | Os contentores param |
| `cold_sync` | 26 ms | Os pontos de montagem do repositório e o datastore são sincronizados com o disco |
| `cold_verify` | 31 ms | Confirma-se que os contentores pararam |
| `cold_stage` | 0 ms | Reflink da imagem do repositório |
| `cold_up` | 99 ms | Os contentores voltam a arrancar |

Reiniciar os contentores domina, e o staging é efetivamente grátis: o reflink não regista à resolução do milissegundo. Leia esse zero junto com os registos por repositório, e não isoladamente. Uma execução que recusou todos os repositórios também reporta `cold_stage=0ms`, e só os registos dizem qual dos dois casos está a ver.

A decomposição é a prova, não decoração. Nenhuma destas cinco fases lê ou envia dados do repositório, pelo que nenhuma delas cresce à medida que o backup cresce. A única parte que cresce, o envio, corre depois de a interrupção já ter terminado.

O renet imprime os mesmos valores quando a execução termina, para que possa medir as suas próprias máquinas em vez de confiar nas nossas:

```text
Cold backup: <n> repositories quiesced, outage 222ms (cold_down=64ms cold_sync=26ms cold_verify=31ms cold_stage=0ms cold_up=99ms)
```

O registo JSON de cada repositório guarda a mesma interrupção e fases, pelo que um leitor posterior consegue distinguir um snapshot a frio de um a quente sem adivinhar pela cronologia.

### Quando escolher frio

Quente é a predefinição e a escolha certa para a maioria dos repositórios. Um snapshot quente é consistente com uma falha, o que é o estado em que um repositório ficaria depois de um corte de energia, e não custa qualquer tempo de inatividade. A maioria das bases de dados e filas recupera desse estado por si própria.

Escolha frio para dados que não podem ser capturados em segurança enquanto estão a ser escritos. Uma base de dados com o seu próprio write-ahead log e estado em memória é o caso óbvio. Está a trocar uma interrupção curta e medida por um snapshot que a aplicação consegue abrir sem ter de recuperar primeiro.

### O que uma execução a frio recusa

Recusar é a funcionalidade. Um backup rotulado como frio que nunca aquietou nada é uma mentira que só descobriria na altura de restaurar, pelo que o renet nunca despromove silenciosamente uma execução fria para quente:

- **Contentores que não pararam.** Depois da paragem, o renet pergunta ao socket Docker do próprio repositório se ainda há algo em execução. Se houver, esse repositório é recusado em vez de capturado. A verificação falha em segurança: se o socket não puder ser alcançado ou a lista de contentores não puder ser lida, o aquietamento conta como não verificado, e não verificado é recusado.
- **Uma licença que não pode ser lida.** As licenças são verificadas antes da interrupção, não depois, porque um repositório cuja licença não pode ser lida nunca poderia ter enviado nada. Esse repositório é ignorado sem ser parado. Se nenhum dos repositórios selecionados tiver uma licença legível, toda a execução é recusada antes de qualquer contentor ser derrubado.
- **Uma segunda execução a frio no mesmo datastore.** O bloqueio cobre o datastore, e um bloqueio ocupado é recusado de imediato, sem nada ter sido parado. Duas execuções sobrepostas iriam cada uma parar contentores que a outra acredita possuir, e a segunda reiniciaria repositórios que a primeira ainda estava a congelar. Saltar a execução e esperar pela próxima é melhor do que isso.

Se uma execução for interrompida enquanto os contentores estão parados, por um `systemctl stop` ou um reinício, o renet volta a arrancá-los antes de terminar. A recuperação na máquina é o último recurso: deteta um backup a frio cujo dono desapareceu e volta a levantar esses repositórios.

## Enviar um Backup para Outra Máquina

Copiar um repositório para uma segunda máquina via SSH:

```bash
rdc repo push my-app --to server-1
```

`--to <machine>` resolve o destino a partir da sua configuração, e `--to-machine <machine>` diz o mesmo explicitamente. Um nome de armazenamento é recusado: esse caminho está retirado.

A imagem encriptada é copiada com o **MESMO GUID**, pelo que isto é um backup ou uma migração, não um fork. Para obter uma cópia independente, faça primeiro `rdc repo fork` e envie o fork.

O primeiro envio transporta a imagem inteira. Cada envio seguinte envia apenas os blocos alterados contra uma imagem base imutável mantida em ambas as máquinas, sem flags a definir. `--delta-base <guid>` nomeia essa base você mesmo, se precisar.

A cópia enviada fica no destino como um artefacto de backup, e não como um repositório em execução. Transforme-a num com `rdc backup restore`:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

Para um backup pontual, use o armazenamento em chunks: `rdc backup snapshot my-app`
envia apenas as células que mudaram, e `rdc backup restore my-app --at <snapshot>`
traz qualquer uma delas de volta.

| Opção | Descrição |
|--------|-------------|
| `<ref>` (posicional) | Referência do repositório a enviar |
| `--to <remote>` | Máquina ou cluster de destino |
| `--to-machine <machine>` | Máquina de destino, indicada explicitamente |
| `--provision <provider>` | Provisiona a máquina de destino através deste fornecedor na nuvem, se não existir |
| `--checkpoint` | Cria um checkpoint CRIU antes de enviar (para contentores com a etiqueta `rediacc.checkpoint=true`). O destino restaura automaticamente em `repo up` |
| `--force` | Substitui um backup existente |
| `--bwlimit <limit>` | Limite de largura de banda para a transferência rsync (ex.: `10M`, `500K`) |
| `--delta-base <guid>` | Transfere apenas os blocos alterados contra este GUID de base imutável. Omita para uma base automática, sem intervenção |
| `--strategy <strategy>` | Estratégia de delta de blocos ao usar uma base delta: `auto`, `physical`, ou `shared` |
| `--debug` | Ativar saída detalhada |
| `--skip-router-restart` | Ignorar o reinício do servidor de rotas após a operação |

## Receber um Backup de Outra Máquina

Trazer de volta um repositório da máquina que o guarda:

```bash
rdc repo pull my-app --from server-1
```

Adicione `--up` para montar e implementar no mesmo comando. Para restaurar a partir do armazenamento em chunks, use `rdc backup restore my-app --at <snapshot-id>`.

O pull recusa-se a substituir um repositório que esteja atualmente **montado**. Desmonte-o primeiro, faça o pull, e depois volte a levantá-lo com `rdc repo up`. Repositórios baseados em diretório são a exceção: sincronizam no lugar enquanto montados.

| Opção | Descrição |
|--------|-------------|
| `<ref>` (posicional) | Referência do repositório a receber |
| `--from <remote>` | Máquina ou cluster de origem |
| `--from-machine <machine>` | Máquina de origem, indicada explicitamente |
| `--force` | Substitui um backup local existente |
| `--up` | Monta e implementa o repositório após o pull |
| `--bwlimit <limit>` | Limite de largura de banda para a transferência rsync (ex.: `10M`, `500K`) |
| `--delta-base <guid>` | Recebe apenas os blocos alterados contra este GUID de base imutável |
| `--strategy <strategy>` | Estratégia de delta de blocos ao usar uma base delta: `auto`, `physical`, ou `shared` |
| `--debug` | Ativar saída detalhada |
| `--skip-router-restart` | Ignorar o reinício do servidor de rotas após a operação |

## Listar Backups

Listar os snapshots no armazenamento em chunks:

```bash
rdc backup manifests my-app
```

Cada linha é um ponto no tempo armazenado:

| Coluna | Significado |
|---|---|
| `Repo` | Nome do repositório resolvido a partir da sua configuração local (recorre ao GUID para repositórios que não estejam na configuração) |
| `Snapshot` | O id do snapshot. É o que `rdc backup restore --at` recebe |
| `Created` | Hora UTC em que o snapshot foi feito |
| `Total` | Tamanho da imagem do repositório que este snapshot representa |
| `Added` | Bytes que este snapshot efetivamente enviou para além dos anteriores |
| `Chunks` | Quantas células adicionou |

Para ver o que um `rdc repo push --to <machine>` deixou no destino, pergunte a essa máquina o que ela tem:

```bash
rdc repo list --machine server-1
```

A cópia enviada aparece com o seu próprio nome. Uma segunda linha com um GUID em bruto ao lado dela é a base delta retida, que é o que torna o próximo envio para essa máquina incremental em vez de uma transferência completa.

`rdc backup list --machine <machine>` lê as pastas `hot/` e `cold/` nas quais as execuções agendadas escrevem, pelo que é a ferramenta errada para uma cópia que um push ali colocou, e não lhe mostrará nada.

| Coluna | Significado |
|---|---|
| `Mode` | `hot` ou `cold`. Em que pasta de backup agendado esta entrada vive |
| `Name` | Nome do repositório resolvido a partir da sua configuração local (recorre ao GUID para repositórios que não estejam na configuração) |
| `GUID` | O GUID do repositório em disco |
| `Size` | Tamanho legível por humanos do ficheiro de backup |
| `Modified` | Timestamp UTC do ficheiro na máquina |

## Retenção

O servidor impõe uma política de retenção sobre o armazenamento em chunks, pelo que os snapshots antigos são podados sem que seja preciso apagar nada à mão. Uma política pertence à linhagem de um repositório: um repositório e os seus forks partilham um único histórico, e uma política definida sobre o nome do repositório cobre toda a família. Dentro de uma linhagem, cada fluxo de backup (um repositório numa máquina) está também protegido por si, pelo que a retenção nunca deixa um fluxo sem os seus snapshots mais recentes nem a sua âncora atual, diga o que disser a política. Uma segunda máquina ou um fork que pode o seu próprio histórico não consegue consumir o mínimo de outro fluxo.

Sem política declarada, aplica-se um valor por omissão do servidor (o do plano, quando o plano define um) e os snapshots mais recentes de cada fluxo são mantidos.

```bash
# O que está a ser aplicado agora e de onde vem.
rdc backup retention my-app

# O que a próxima passagem apagaria e o espaço que liberta. Nada é apagado.
rdc backup retention preview my-app

# Manter uma janela deslizante: 7 diários, 4 semanais, 6 mensais.
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6

# Aplicar uma política diferente a um único fluxo de backup.
rdc backup retention set my-app --stream <stream-id> --keep-last 3

# Remover a política declarada.
rdc backup retention clear my-app
rdc backup retention clear my-app --stream <stream-id>

# Apagar um snapshot agora. Os dados que só esse snapshot usava são libertados pelo GC seguinte.
rdc backup snapshots delete my-app <snapshot-id>
```

Uma estratégia pode declarar a política dos repositórios que cobre: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6` (`--retention none` remove-a).

| Opção | Descrição |
|--------|-------------|
| `--keep-last <n>` | Manter este número dos snapshots mais recentes |
| `--keep-hourly <n>` | Manter o snapshot mais recente de cada uma destas horas |
| `--keep-daily <n>` | Manter o snapshot mais recente de cada um destes dias |
| `--keep-weekly <n>` | Manter o snapshot mais recente de cada uma destas semanas |
| `--keep-monthly <n>` | Manter o snapshot mais recente de cada um destes meses |
| `--keep-yearly <n>` | Manter o snapshot mais recente de cada um destes anos |
| `--keep-within <duration>` | Manter todos os snapshots dentro deste intervalo a contar do mais recente do fluxo, por exemplo `24h`; é medido a partir do snapshot mais recente e não de agora, pelo que um fluxo parado não apaga nada da sua janela |
| `--stream <id>` | Aplicar a política a um único fluxo de backup em vez do valor por omissão de todo o repositório |

Indique pelo menos uma regra. `set` substitui todos os parâmetros em vez de os combinar, pelo que a política completa é passada de cada vez. `set` sem regras é recusado em vez de ser tratado como "não manter nada", porque limpar uma política é para isso que serve o `clear`. `clear` remove a política declarada, pelo que volta a aplicar-se o valor predefinido do plano ou do servidor; nunca significa "não manter nada" nem "manter tudo".

## Restaurar

`rdc backup restore` transforma um backup num repositório vivo, e é o mesmo verbo para ambos os caminhos. O que muda é o que aponta para ele.

```bash
# Um ponto no tempo a partir do armazenamento em chunks.
rdc backup restore my-app --as my-app-yesterday --at <snapshot-id> --up

# Um artefacto que um push deixou numa máquina.
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

`--at` recebe um id de snapshot de `rdc backup manifests`, ou uma hora RFC 3339 como `2026-08-14T12:00:00Z`, que se resolve para o snapshot mais recente feito nesse momento ou antes dele. Uma hora sem nenhum snapshot nesse momento ou antes é recusada em vez de arredondada para a frente.

Uma hora resolve-se apenas entre os snapshots deste repositório na sua máquina de origem. Os snapshots escritos por outras máquinas ou por forks da mesma linhagem não são considerados, a não ser que `--any-stream` alargue a pesquisa de propósito. Quando o fluxo do próprio repositório não pode ser determinado, o restauro é recusado e pede `--any-stream` em vez de adivinhar.

Quando vários armazéns guardam o repositório, o restauro lê o armazém cujo snapshot mais recente passou na última verificação e passa ao armazém seguinte se um armazém falhar. `--from <storeId>` lê um único armazém indicado e nunca recorre a outro. Consulte [Destinos de backup](/pt/docs/backup-destinations).

Restaurar sob um novo nome com `--as` não substitui nada, pelo que um exercício de restauro é seguro de executar contra uma máquina em produção. Restaurar sobre um nome que já existe é recusado.

| Opção | Descrição |
|--------|-------------|
| `<artifact-ref>` (posicional) | O que restaurar. `repo` para um snapshot do armazenamento em chunks, `repo@place` para um artefacto numa máquina |
| `--as <name>` | Nome para o repositório restaurado (por defeito, o nome do artefacto) |
| `-m, --machine <machine>` | Máquina para onde restaurar |
| `--datastore <name>` | Restaura para este datastore nomeado, cuja máquina associada o aloja |
| `--at <time>` | Restaura um ponto no tempo: um id de snapshot ou uma hora RFC 3339 |
| `--from <storeId>` | Lê o snapshot deste armazém de backup. Sem a opção, lê-se o armazém com o snapshot verificado mais recente e, se um armazém falhar, segue-se o próximo. Com `--from` não há alternativa |
| `--any-stream` | Com `--at`, considera também snapshots de outras máquinas e de forks desta linhagem |
| `--up` | Implementa o repositório restaurado após a transferência |
| `--allow-unopenable` | Coloca a imagem mesmo que a frase-passe do repositório não a abra (um snapshot anterior a uma mudança de frase-passe) |
| `--salvage` | Continua depois de chunks perdidos ou corrompidos e deixa as respetivas células como buracos. Exige `--as` |
| `--health-window <seconds>` | Quanto tempo observar o repositório implementado quanto à sua saúde |
| `--health-timeout <seconds>` | Quanto tempo esperar até ficar saudável |
| `-y, --yes` | Salta a confirmação |
| `--debug` | Ativar saída detalhada |

Restaurar um repositório precisa da sua credencial LUKS, que vive na sua configuração. Se tiver o config storage ativado, essa credencial volta com a sua configuração numa máquina nova. Se não tiver, guarde uma cópia da configuração nalgum lugar que a falha da máquina não leve consigo.

Um restauro comprova a frase-passe antes de colocar o que quer que seja. Depois de a imagem estar montada e de o tamanho e o cabeçalho LUKS baterem certo, a frase-passe da configuração tenta abri-la como teste. Se abrir, o restauro dá-se por concluído. Se não abrir, o restauro falha e não coloca nada, e a imagem montada fica em espera para que uma nova tentativa com a frase-passe certa não a volte a descarregar. Um snapshot feito antes de uma mudança de frase-passe só abre com a frase-passe antiga; `--allow-unopenable` coloca essa imagem na mesma e avisa que ela não foi aberta.

### Prove o restauro em cada máquina

Uma máquina que nunca fez a ida e volta completa não tem backup, por muito saudáveis que os seus envios pareçam. Envios e restauros falham por razões diferentes, e o segundo tipo só aparece quando o experimenta.

Faça isto uma vez por máquina, antes de confiar nos backups:

1. Faça um snapshot: `rdc backup snapshot my-app`.
2. Confirme que ficou registado: `rdc backup manifests my-app`.
3. Restaure-o sob um nome descartável: `rdc backup restore my-app --as my-app-drill --at <snapshot-id>`.
4. Compare o repositório restaurado com a origem, depois apague a cópia de exercício com `rdc repo delete my-app-drill --yes`.

Nada nesta sequência toca no repositório em produção, pelo que é seguro fazê-la numa máquina que está a servir tráfego. Se está a migrar de um esquema de backup mais antigo, mantenha-o em funcionamento até isto ter passado nessa máquina pelo menos uma vez. Dois caminhos de backup custam armazenamento; um caminho não comprovado custa os dados.

## Sincronizar Um Repositório de Cada Vez

O push e o pull atuam sobre um único repositório, referenciado por ref (`name`, `name:tag`, ou `name@machine`). Não existe uma forma de "todos os repositórios de uma vez": execute o comando uma vez por repositório.

Uma ref que nomeia um fork e uma máquina funciona da mesma forma que um nome simples:

```bash
rdc repo push shop:nightly@server-1 --to server-2
rdc repo pull shop:nightly@server-1 --from server-2
```

As listas completas de opções estão em [Enviar um Backup para Outra
Máquina](#push-a-backup-to-another-machine) e [Receber um Backup de Outra
Máquina](#pull-a-backup-from-another-machine).

## Verificar e Reparar Backups

Um snapshot que foi enviado ainda não é um snapshot que se restaura. Cada snapshot tem um estado de verificação, e as verificações abaixo fazem-no avançar.

### A escada de verificação

| Estado | Definido por | Comprova |
|-------|--------|--------|
| `unverified` | Todo o snapshot novo | Ainda nada |
| `verified` | A verificação por amostragem após uma execução, `--deep`, ou uma passagem `--store` limpa | A âncora da máquina ou os chunks guardados coincidem com os seus hashes. O sistema de ficheiros lá dentro não é avaliado |
| `proven` | `rdc backup check`, ou `--restore-test` | A frase-passe abre conteúdo real |
| `failed` | Qualquer verificação que encontrou um problema | Não é de confiar |

Um snapshot `failed` continua falhado até passar uma verificação que tenha lido os mesmos dados. A retenção mantém o `verified` mais recente e o `proven` mais recente de cada fluxo que não esteja `failed`, além da contagem de manter os últimos, para que uma série de noites más não expulse todas as versões boas. Apagar um desses dois snapshots é recusado.

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
```

`--deep` volta a calcular o hash de todas as células na máquina. `--store` faz o servidor recalcular o hash de cada chunk guardado e indicar os que faltam ou estão corrompidos. `--restore-test` restaura o snapshot da âncora com um nome descartável diretamente a partir do armazenamento, compara-o, regista o resultado e apaga a cópia. Os três não podem ser combinados.

### Agenda de verificação

`rdc backup schedule` acrescenta verificação às unidades que gera. O serviço de snapshot termina com uma verificação por amostragem de células aleatórias, e um snapshot falhado nunca é marcado como verificado. Um temporizador diário, a uma hora escalonada, executa uma verificação completa de um repositório por execução com `CPUQuota=100%`, percorrendo os repositórios em rotação: o ciclo é o maior entre 7 e o número de repositórios, em noites. O bloco opcional `verify` de uma estratégia ajusta isto com `spotAfterRun`, `deepSchedule` (uma expressão cron) e `off`, que não gera nem a verificação por amostragem nem o temporizador.

As unidades agendadas não guardam nenhuma frase-passe, de propósito, pelo que as duas verificações que a exigem, `rdc backup check` e `--restore-test`, correm a partir da CLI, onde está a configuração. Uma vez por mês para a primeira e uma vez por trimestre para a segunda é uma cadência razoável.

### Comprovar a frase-passe

```bash
rdc backup check my-app
```

`rdc backup check` abre com a frase-passe a listagem guardada de um snapshot recente, restaura um ficheiro para uma pasta temporária, compara-o com o tamanho listado e regista `proven` ou `failed`. Só a pasta temporária é apagada. `--path <file>` escolhe o ficheiro; por defeito é o menor ficheiro não vazio. Um snapshot sem listagem guardada é indicado como tal e não fica `proven`.

### Reparar e recuperar

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app --at <snapshot-id> --as my-app-salvage --salvage
```

A chave de um chunk é o hash dos seus bytes, por isso um objeto guardado cujo hash não corresponde à chave nunca poderá satisfazer um restauro. `rdc backup repair` faz o servidor reler cada objeto danificado, apagá-lo só se continuar errado e reenviar a célula a partir da âncora desta máquina depois de recalcular o hash. Recusa-se a correr enquanto um backup detiver a linhagem, indica os snapshots que usaram os chunks danificados e marca-os como `failed`. Um chunk que a âncora da máquina não tenha não pode ser reparado, e o comando termina com código diferente de zero. `--dry-run` não altera nada.

`--salvage` serve para um snapshot que não pode ser reparado. Restaura apenas com um novo nome através de `--as`, nunca por cima de um repositório existente, escreve cada célula má como um buraco, lista os buracos por intervalo de bytes e termina com código diferente de zero e o estado `restored-damaged`. Um buraco dentro do cabeçalho LUKS torna a imagem impossível de abrir, e o relatório di-lo. Um único ficheiro longe de uma célula má continua a restaurar-se sem problemas com `--path`.

### Chaves de listagem

A listagem de navegação de um snapshot é selada com uma chave pública, para que a máquina a possa escrever sem ter a frase-passe. A CLI deriva essa chave da credencial do repositório e instala a metade pública quando a agenda é implementada. Uma máquina que já tenha uma chave diferente é avisada pelo nome do repositório e não é sobrescrita.

```bash
rdc backup toc-key sync my-app --dry-run
rdc backup toc-key sync my-app --replace
```

`--replace` instala a chave derivada por cima de uma diferente e envia a frase-passe para o comprovar. Um repositório que tenha uma chave mas não tenha nem ficheiro de chave nem montagem fica sem listagem, e o diário da unidade di-lo. Esse snapshot continua a restaurar-se por inteiro; só a navegação e o `rdc backup check` precisam da listagem.

### Alertas de falha

Um snapshot ou uma verificação falhados chegam à conta através de um relatório de falha, e um fluxo que deixa de reportar depois do seu período de tolerância também é sinalizado. A conta envia um e-mail de resumo por subscrição e por dia, de acordo com a preferência de saúde dos backups na página Notificações do portal, ativada por defeito. `rdc machine health` mostra uma verificação falhada como aviso e termina com código diferente de zero. Um fluxo com um objetivo declarado que não reportou à hora prevista da sua próxima execução, ou cujas três últimas execuções falharam o objetivo, envia o seu próprio alerta, no máximo um por fluxo a cada 6 horas, com o objetivo, o valor alcançado e o motivo. A latência de deteção é a do ciclo de manutenção, que é de uma hora, pelo que um alerta pode chegar até uma hora depois da falha. Um fluxo sem objetivo continua no resumo diário.

## Backups de Nível Crítico

Um repositório que só pode perder minutos, e não um dia, declara um objetivo de proteção. Os snapshots passam então a correr com uma cadência curta, as células alteradas são enviadas de cada vez e a conta vigia o objetivo.

### Declarar um objetivo

```bash
# Meça quanto muda entre as execuções e depois leia a projeção e a recomendação de tamanho de célula.
rdc backup churn mail --samples 12 --interval 5m

# Declare uma meta de 15 minutos para um repositório em uma estratégia.
rdc backup strategy set nightly-hot --repo-rpo mail=15m

# Ou uma única meta para cada repositório coberto pela estratégia (no mínimo 5m; none a remove).
rdc backup strategy set nightly-hot --rpo 15m
```

O objetivo é uma janela de perda: o tempo entre a última alteração que um restauro consegue recuperar e uma falha, o que inclui o tempo que o envio demora. Uma execução que termina depois do objetivo conta como falhada, mesmo que o snapshot em si tenha sucesso. `rdc machine health` mostra o valor alcançado ao lado do objetivo. Ao definir um objetivo, é apresentada uma estimativa de custo mensal calculada a partir da medição de alterações; um repositório sem medição é recusado até que `rdc backup churn <repo>` tenha sido executado, ou até que se passe `--no-estimate`. `--dry-run` mostra a alteração sem a gravar.

Cada execução pergunta ao armazenamento apenas pelas células alteradas desde o snapshot anterior, mais uma amostra rotativa de 16 células inalteradas que o armazenamento tem de continuar a ter. Se uma célula da amostra faltar, essa execução pergunta por todas e envia o que se perdeu. Um repositório sem alterações regista uma execução `unchanged` em vez de um novo snapshot. Toda a execução tem um prazo limite, pelo que uma execução bloqueada é terminada e conta como falhada, em vez de parar o temporizador em silêncio.

Os repositórios de uma mesma máquina partilham uma única vaga de execução, pelo que dois objetivos nunca disparam dois envios ao mesmo tempo.

### Hook de pré-backup

Um repositório pode pôr a sua própria aplicação em estado quiescente em torno do congelamento. Duas funções opcionais no seu Rediaccfile tratam disso.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Numa execução a quente, `backup_prepare` corre, o sistema de ficheiros é sincronizado e clonado por reflink, e `backup_finish` corre sempre a seguir, mesmo depois de um prepare falhado. O cálculo de hashes e o envio só começam depois de `backup_finish` terminar, pelo que a aplicação nunca fica retida durante o envio. Cada função tem um limite de 30 segundos por omissão e de 300 no máximo, e uma função que o exceda é terminada com todo o seu grupo de processos. As escritas retidas por um hook terminam quando `backup_finish` termina. Se o próprio renet for terminado, um temporizador armado antes do hook executa `backup_finish` dentro de duas vezes o limite mais 30 segundos. Um snapshot que passou pelo hook fica registado como `app-quiesced`; um que não passou fica como `crash-consistent`. Uma execução a frio nunca usa o hook, pois é ela própria que pára os serviços.

Nota de segurança: o hook é código do repositório. Corre com um ambiente construído de raiz, e não com o da unidade de backup, pelo que as credenciais de backup não lhe são visíveis. O Docker só é acessível através do proxy de políticas do repositório, com as suas restrições em vigor. Um hook que falha ou excede o limite fica registado com o seu resultado (`failed`, `timeout`) e é reportado, e um finish que excedeu o limite gera alerta imediato, porque a aplicação pode continuar quiescente.

### Tamanho da célula

Por omissão, a imagem é cortada em células de 4 MiB. Um repositório de escritas pequenas e dispersas, como um armazenamento de correio, envia muito menos bytes com 1 MiB, ao passo que escritas grandes e agrupadas nada ganham com uma célula menor e apenas multiplicam os pedidos. `rdc backup churn` recomenda um tamanho a partir do padrão de escrita medido, e `--repo-cell-size mail=1M` aplica-o. Mudar o tamanho da célula reinicia o repositório: todas as células são enviadas de novo e contam como ativas até que a retenção elimine a cadeia antiga, e os forks na grelha antiga deixam de deduplicar. Uma execução agendada nunca muda a grelha por si. Um tamanho que cortaria a imagem em mais de 262 144 células é recusado, já que a remoção fica diferida acima desse valor (256 GiB com 1 MiB).

### Destruição diferida

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Com uma janela de `D` dias (0 a 30), a eliminação de um snapshot, a purga de um repositório e uma alteração de retenção que mantém menos esperam `D` dias antes de produzir efeito, e cada uma pode ser desfeita até lá (`rdc backup undelete`, `purge --cancel`). Um snapshot eliminado continua a poder ser restaurado enquanto espera. Uma alteração que mantém mais aplica-se de imediato, e encurtar ou desativar a própria janela espera pelo fim da janela antiga. Cada uma destas ações notifica de imediato o proprietário e os administradores. Os bytes desaparecem depois da janela e do período de espera de 7 dias, ou seja, `D + 7` dias após o pedido.

Os limites são declarados sem rodeios. Isto é imposto pelo servidor da conta, não pelo armazenamento de objetos: não é armazenamento WORM e não se usa qualquer bloqueio de bucket ou de objeto. Não protege contra um proprietário ou administrador que espere pelo fim da janela, nem contra a perda do próprio armazenamento, já que não existe um segundo destino. A reparação elimina de imediato um objeto corrompido, porque o objeto é comprovadamente mau por um novo cálculo de hash, e cada reparação fica registada e gera alerta. Colapsar uma cadeia de manifestos reescreve o histórico sem remover nenhum estado restaurável. Uma subscrição cancelada com retain-on-cancel segue a sua própria varredura de 60 dias.

### Armazenamento ativo e em espera

`rdc backup usage` apresenta dois valores. **Live** é o que os snapshots mantidos conseguem restaurar, e só esse conta para a quota do plano. **Waiting** é o armazenamento que nenhum snapshot mantido refere e que aguarda 7 dias de tolerância antes de ser eliminado; não é cobrado, e o resumo de utilização mostra-o como a aguardar eliminação.

O armazenamento em espera não é ilimitado. O limite de rotatividade é o dobro da quota do plano. Acima dele, um fluxo que fez commit há menos de 60 minutos vê recusado um novo envio até o armazenamento em espera escoar, a máquina regista a execução como `throttled`, e conta como objetivo falhado com o limite indicado como motivo. Um fluxo que corre de hora a hora ou mais devagar nunca é recusado.

### Alertas de objetivo falhado

Um fluxo com objetivo envia o seu próprio alerta quando passou da próxima execução esperada ou falhou três execuções seguidas, no máximo um por fluxo a cada 6 horas, em vez de esperar pelo resumo diário. O alerta indica o objetivo, o valor alcançado e o motivo. A latência de deteção é a do ciclo de manutenção, que é de uma hora, pelo que um alerta pode chegar até uma hora depois da falha. Um pedido destrutivo sob destruição diferida notifica de imediato.

## Backups Agendados

O Rediacc usa estratégias de backup nomeadas. Cada estratégia define um horário, modo de backup, limite de largura de banda opcional, filtros de repositórios e retenção de snapshots. Vincula nomes de estratégias a máquinas para controlar quais backups correm onde.

### Modos de Backup

| Modo | Comportamento | Interrupção |
|------|----------|--------------|
| `hot` | Imagem do repositório congelada enquanto os serviços continuam a correr (consistente com uma falha) | Nenhuma |
| `cold` | Serviços parados, snapshot feito, serviços reiniciados, snapshot enviado (consistente com a aplicação) | Janela de paragem+arranque por repositório, paralelizada entre repositórios. Veja "Estimar a Interrupção de Backups a Frio" abaixo. |

Use `hot` para serviços que toleram snapshots consistentes com uma falha. Use `cold` quando precisar de consistência garantida e puder aceitar um breve reinício.

### Semântica do Backup a Frio

Um backup a frio corre em três fases por repositório incluído: **parar → snapshot → arrancar**. Saiba onde terminam as garantias e apanhará falhas parciais cedo.

**O que o backup a frio garante:**

- Antes do snapshot, todo contentor em execução em cada repositório incluído é parado de forma graciosa através do hook `down()` do seu Rediaccfile, e o daemon Docker por repositório é aquietado. O snapshot é, portanto, consistente com a aplicação, não apenas consistente com uma falha.
- O conjunto de IDs de contentores que estavam em execução antes do snapshot é persistido num sidecar em `/var/run/rediacc/cold-backup-<guid>.running.json`. Esta é a fonte de verdade sobre "o que deve estar de novo em execução quando terminarmos."
- Depois do snapshot, o hook `up()` do Rediaccfile do repositório é invocado para restaurar toda a stack compose.
- Um sidecar de estado por execução em `/var/run/rediacc/cold-backup-<guid>.status.json` regista a fase, o resultado, e qualquer erro de cada tentativa.

**O que o backup a frio NÃO garante:**

- O `up()` é feito com o melhor esforço. Pode falhar por razões fora do controlo do backup a frio (uma condição `depends_on: service_healthy` ainda em espera, um erro de sintaxe no ficheiro compose, uma falha de rede transitória ao obter uma imagem). Quando falha, o backup a frio regista o erro a nível de erro, escreve o sidecar de estado, e passa ao próximo repositório.
- Quando o `up()` falha, entra em ação um **reinício direto de recurso**: o sidecar em execução é lido e cada ID de contentor registado é reiniciado via API direta do Docker (sem compose). Isto volta a pôr os serviços de pé mesmo que o fluxo compose tenha um problema, embora sem voltar a correr nenhum hook do Rediaccfile.
- Se mesmo o recurso falhar para alguns IDs de contentor (por exemplo, o próprio daemon Docker está em baixo), o sidecar é **deixado no lugar** para que o watchdog do router possa continuar a tentar em cada tick.

**Recuperação pelo watchdog:** em cada tick, o watchdog verifica se existe um sidecar em execução. Qualquer ID de contentor ali listado que esteja atualmente parado é reiniciado, *independentemente da `restart_policy` guardada do contentor*. Isto significa que serviços com `restart: on-failure` (que o Docker NÃO reiniciaria depois de uma paragem limpa) voltam mesmo assim depois de um backup a frio. Assim que todo contentor listado está em execução, o sidecar é apagado.

**Como deteta falhas:**

- `rdc machine status <machine> --containers` mostra o estado em execução. Compare com o conjunto esperado.
- `/var/run/rediacc/cold-backup-<guid>.status.json` na máquina. Inspecione via `rdc term connect <repo> -c "cat /var/run/rediacc/cold-backup-$GUID.status.json"`. `success: false` com um `startedAt` desatualizado significa que o último backup não terminou de forma limpa.
- Os logs da execução de backup do renet (`journalctl -u renet-*` ou a invocação direta de `rdc backup schedule`) emitem uma linha de resumo final da forma `Cold backup: post-snapshot restart summary total=N compose_ok=N fallback_ok=N failed=N failed_repos=[...]`. Um `failed_repos` não vazio é o alvo para grep.

### Estimar a Interrupção de Backups a Frio

Cada repositório fica em baixo apenas durante a sua própria janela `down()` + `up()`. Numa máquina aquecida, tipicamente:

| Forma do repositório | Paragem+arranque típico |
|------------|--------------------|
| Pequeno (1-2 contentores, sem BD) | 5-15 s |
| Médio (app web + cache) | 20-45 s |
| Pesado (BD + filas + email) | 60-120 s |

O passo de congelamento é um reflink copy-on-write da imagem do repositório. É apenas metadados, pelo que demora o mesmo tempo quer o repositório tenha 1 GB ou 100 GB, e numa execução medida não registou à resolução do milissegundo. Um repositório não fica parado por causa do congelamento de outros repositórios. O envio corre então contra a cópia congelada, enquanto todo repositório já está de volta ao ar.

**O tempo total de relógio de parede para toda a execução** é governado por quantos repositórios reiniciam em simultâneo. O renet deriva isto a partir da máquina anfitriã:

```text
concurrency = min(repoCount, max(2, NumCPU/2), 8)
```

Exemplos:

| Anfitrião | Repositórios | Concorrência | Reinício em relógio de parede |
|------|-------|-------------|--------------------|
| VM de 4 CPU | 5 repositórios, média de 30 s cada | 2 | ~75 s |
| Servidor de 16 CPU | 10 repositórios, média de 40 s cada | 8 | ~80 s |
| Nó de frota de 64 CPU | 50 repositórios, média de 40 s cada | 8 | ~4 min |

**Substituir via variável de ambiente:** defina `REDIACC_COLD_BACKUP_CONCURRENCY=N` no ambiente do serviço de backup (um drop-in do systemd é a via habitual) para fixar um valor específico. `=1` força reinícios estritamente sequenciais, útil ao depurar um crashloop no hook `up()` de um repositório.

Se correr um repositório sensível à latência (app web pública, email), a sua interrupção é limitada pela sua própria paragem+arranque (tipicamente 30-90 s), não pela duração de toda a execução. Os repositórios são agendados em slots de concorrência pela ordem em que foram descobertos; não há fila de prioridade. Dê aos repositórios pesados a sua própria estratégia com âmbito em `--include` se precisar de agendamento mais fino.

### Backups de Longa Duração e Horários Sobrepostos

Um backup a frio que demore mais do que o seu próprio intervalo de agendamento (por exemplo, uma primeira semente de um repositório de 500 GB numa ligação modesta pode legitimamente precisar de mais de 24 h, período durante o qual o temporizador noturno dispara de novo) não coloca em fila nem lança uma segunda execução. A unidade `Type=oneshot` do systemd é uma instância única: quando o temporizador dispara e o serviço já está `activating`, o systemd funde o arranque no trabalho existente. Nenhum processo novo arranca, nenhuma execução fica em fila para depois.

Concretamente, uma execução que começa segunda-feira às 03:00 UTC e termina quinta-feira ao meio-dia:

| Dia | Disparo às 03:00 UTC | Resultado |
|------|---------------|--------|
| Segunda | Primeiro disparo | Execução começa |
| Terça | Segundo disparo | Descartado silenciosamente (execução anterior ainda ativa) |
| Quarta | Terceiro disparo | Descartado silenciosamente (execução anterior ainda ativa) |
| Quinta | Execução termina ao meio-dia | Sem recuperação; a próxima execução é sexta às 03:00 UTC |

A diretiva `Persistent=true` do temporizador **não** resgata estes disparos. `Persistent=true` reproduz disparos que foram perdidos porque o próprio temporizador estava inativo (sistema desligado, temporizador desativado). Disparos descartados porque o serviço estava ocupado desaparecem.

Esta predefinição é deliberada. Correr dois backups a frio em paralelo contra o mesmo datastore entraria em conflito no caminho de congelamento, no envio, e nos sidecars por repositório em `/var/run/rediacc/cold-backup-<guid>.status.json`. Esperar atrás de uma instância em execução é melhor do que atacar os mesmos dados a partir de duas direções. O bloqueio do datastore impõe isto: uma segunda execução a frio encontra o bloqueio ocupado e é recusada de imediato, sem nada ter sido parado.

**Implicação para a monitorização.** Um backup pendurado (por exemplo, um envio encravado num buraco negro de rede) descarta silenciosamente todos os disparos seguintes do temporizador. O agendador não emite qualquer alarme. Observe `systemctl show <unit> -p ActiveEnterTimestamp`: se o serviço estiver `activating` há mais tempo do que a duração esperada da sua execução (por exemplo, mais de 48 h num temporizador noturno), investigue.

**Se precisar que todo disparo agendado corra**, mude o temporizador de `OnCalendar=<cron>` para `OnUnitInactiveSec=<intervalo>`. Isso dispara N horas depois de a execução anterior terminar, em vez de num horário fixo de relógio de parede, pelo que execuções longas não causam quebras. Apenas empurram a próxima execução mais tarde. O compromisso é a deriva do horário: o seu noturno das 03:00 passa a ser "24 h depois de o último ter terminado."

### Snapshots, Interrupções, e Espaço na Pool

Cada push trabalha a partir de um snapshot momentâneo do datastore, pelo que os dados enviados são consistentes mesmo enquanto os repositórios continuam a escrever. Enquanto o backup corre, esse snapshot continua a referenciar todo bloco que partilha com repositórios em produção: eliminações e [trims](/pt/docs/repositories#reclaim-space-trim) libertam menos espaço na pool até o ciclo terminar e o snapshot ser apagado. O [relatório de saúde do armazenamento](/pt/docs/monitoring#storage-health) mostra quanto espaço os snapshots de backup estão atualmente a reter.

Interrupções são seguras. Parar o serviço (ou reiniciar a máquina) faz o backup abortar a sua transferência e apagar o seu snapshot antes de terminar; a próxima execução agendada retoma de onde ficou, porque as células já armazenadas não são reenviadas. Se o processo for morto de forma demasiado brusca para limpar (perda de energia), o snapshot órfão é detetado e removido automaticamente pelo mantenedor de armazenamento em minutos.

### Definir uma Estratégia

A configuração predefinida é uma divisão em duas estratégias: um fluxo quente rápido e horário que captura todo repositório, e um fluxo frio semanal mais lento que aquieta os contentores para snapshots consistentes com a aplicação. Ambos escrevem no mesmo armazenamento em chunks, e blocos partilhados são armazenados uma vez, não por fluxo.

```bash
rdc backup strategy set hourly-hot \
  --destination hosted \
  --cron "0 * * * *" \
  --mode hot \
  --bwlimit 20M \
  --enable
```

```bash
rdc backup strategy set weekly-cold \
  --destination hosted \
  --cron "15 3 * * 0" \
  --mode cold \
  --include shop,mail \
  --enable
```

`--destination <name>` nomeia o destino dentro da estratégia; é uma etiqueta escolhida por estratégia, e o destino é sempre o armazenamento em chunks alojado no serviço. `--include` recebe uma lista de repositórios a copiar separados por vírgulas (`--include shop,mail`). Omita-o e a estratégia cobre todos os repositórios no datastore. Um nome simples cobre o repositório e todos os seus forks; `name:tag` cobre um fork. Nomes desconhecidos são recusados quando a estratégia é guardada, pelo que um erro de escrita não pode agendar um backup de nada.

`--exclude` tem a mesma forma separada por vírgulas e ignora os repositórios indicados. `--include` e `--exclude` são mutuamente exclusivos: definir um limpa o outro, e o valor `none` limpa um filtro.

| Opção | Descrição |
|--------|-------------|
| `<strategy>` (posicional) | Nome da estratégia (usado para vincular a máquinas) |
| `--destination <name>` | Nome do destino dentro da estratégia. Sempre um armazenamento em chunks alojado no serviço |
| `--cron <expression>` | Expressão cron (ex.: `"0 2 * * *"` para diariamente às 2h) |
| `--mode <hot\|cold>` | Modo de backup |
| `--bwlimit <limit>` | Limite de largura de banda para envios (ex.: `10M`) |
| `--read-bwlimit <limit>` | Limite da velocidade com que os snapshots leem a imagem do disco (ex.: `50M`, `0` = sem limite). `none` remove o limite |
| `--include <repos>` | Repositórios cobertos por esta estratégia (separados por vírgulas) |
| `--exclude <repos>` | Repositórios a ignorar (separados por vírgulas) |
| `--retention <spec>` | Retenção de snapshots, por exemplo `last=7,daily=7,weekly=4,monthly=6`. `none` remove-a |
| `--enable` / `--disable` | Ativa ou desativa a estratégia |

### Ver Estratégias

```bash
rdc backup strategy list
rdc backup strategy show weekly-cold
```

### Remover uma Estratégia

```bash
rdc backup strategy remove weekly-cold
```

### Vincular Estratégias a uma Máquina

Uma estratégia sem vínculo a nenhuma máquina nunca é implementada. Vincule uma ou mais a uma máquina:

```bash
rdc backup strategy bind hourly-hot --machine hostinger
rdc backup strategy bind weekly-cold --machine hostinger
rdc backup strategy unbind weekly-cold --machine hostinger
```

O vínculo é registado na sua configuração como uma lista na máquina, que é o que `rdc backup schedule` lê para decidir quais unidades implementar:

```json
{
  "machines": {
    "hostinger": {
      "backupStrategies": ["hourly-hot", "weekly-cold"]
    }
  }
}
```

> **O vínculo é apenas na configuração local.** Definir uma estratégia e vinculá-la a uma máquina não toca na máquina. Execute `rdc backup schedule -m <machine>` (veja [Implementar Agendamento numa Máquina](#deploy-schedule-to-machine)) para implementar os temporizadores systemd, e volte a executá-lo depois de qualquer alteração de estratégia ou vínculo.

## Escolher Entre Quente e Frio, e Filtragem por Repositório

### Quente vs frio de relance

| | Quente | Frio |
|---|-----|------|
| **Consistência** | Consistente com falha (imagem congelada em execução) | Consistente com a aplicação (parar → congelar → arrancar) |
| **Interrupção** | Nenhuma | Janela de paragem+arranque por repositório (tipicamente 5-120 s) |
| **Frequência adequada** | Alta (ex.: horária) | Baixa (ex.: diária ou semanal) |
| **Uso típico** | Rede de segurança frequente | Backup agendado com consistência garantida |

**Quente** é a predefinição certa para execuções de alta frequência. Os serviços continuam a correr enquanto o snapshot é feito, pelo que não há interrupção para as suas apps. O snapshot é consistente com falha: equivalente ao que obteria depois de um desligamento abrupto. Para a maioria das bases de dados modernas e filas de mensagens, isso está bem.

**Frio** é adequado quando precisa de um snapshot garantidamente consistente com a aplicação e pode aceitar um breve reinício por repositório. Os serviços são parados antes do snapshot e reiniciados antes de o envio começar, pelo que um envio lento ou falhado nunca prolonga a janela de interrupção. Veja [Semântica do Backup a Frio](#cold-backup-semantics) para o modelo completo de garantias.

Ambos os modos escrevem no mesmo armazenamento em chunks, e o modo diz respeito a como o repositório é tratado enquanto a imagem está congelada, não a onde os dados ficam. Um repositório coberto tanto por um agendamento quente horário como por um frio semanal armazena os blocos que partilham uma vez, não duas.

### Definir o Âmbito de Repositórios por Estratégia

Uma estratégia sem `--include` cobre todos os repositórios no datastore. `--include` restringe-a aos repositórios indicados, separados por vírgulas, comparados com o nome do repositório na configuração local.

```bash
# Estratégia quente: fazer backup de tudo a cada hora
rdc backup strategy set hourly-hot \
  --destination hosted \
  --cron "0 * * * *" \
  --mode hot \
  --bwlimit 6M \
  --enable

# Estratégia fria: semanal, e apenas os repositórios que precisam de ser aquietados
rdc backup strategy set weekly-cold \
  --destination hosted \
  --cron "15 3 * * 0" \
  --mode cold \
  --include shop,mail \
  --enable
```

### Quando Manter um Repositório Fora da Estratégia Quente Frequente

Nomeie os repositórios que quer na execução de alta frequência, em vez de a deixar levar tudo, quando:

- Um repositório é grande e **totalmente regenerável** a partir de dados de origem já presentes no volume, pelo que todo backup horário gasta largura de banda sem acrescentar valor de recuperação.
- A execução de backup ultrapassaria o seu próprio intervalo de agendamento à velocidade de envio disponível.

**Exemplo.** Um repositório `analytics-demo` guarda aproximadamente 114 GB de tabelas Postgres derivadas que podem ser reconstruídas a partir de dumps CSV em bruto guardados dentro do mesmo volume. Com um limite de envio de 6 MB/s, um primeiro snapshot desse repositório demora mais de 5 horas. Correr isso a cada hora significa que cada execução ainda está em curso quando a seguinte dispara, pelo que todo disparo subsequente é descartado silenciosamente (veja [Backups de Longa Duração e Horários Sobrepostos](#long-running-backups-and-overlapping-schedules)). Listar os outros repositórios em `hourly-hot` e deixar `analytics-demo` para `weekly-cold` significa que tem backup uma vez por semana em vez de nunca.

> **Se os dados forem puramente regeneráveis**, considere se sequer precisa de fazer backup deles. Uma alternativa é fazer backup apenas dos inputs de origem em bruto (os dumps CSV, neste exemplo) e saltar completamente a cópia derivada. Um backup a frio semanal dos inputs de origem é muito mais pequeno e totalmente suficiente para recuperação.

Um repositório que ambas as estratégias cobrem obtém snapshots horários consistentes com falha e um semanal consistente com a aplicação. `rdc backup manifests <repo>` mostra-os juntos, e os blocos que partilham são armazenados uma vez.

## Operações de Backup

### Implementar Agendamento numa Máquina

Envia as estratégias vinculadas para uma máquina como temporizadores systemd:

```bash
rdc backup schedule -m server-1
rdc backup schedule -m server-1 --dry-run
```

A implementação é um reconciliador de estado. Lê os ficheiros de unidade atuais e o estado do systemd na máquina, compara com o que a configuração produziria (SHA-256 por ficheiro), e só toca nas unidades cujo conteúdo realmente mudou. Voltar a executar sem alterações de configuração é um no-op: sem escritas, sem `daemon-reload`, sem agitação de temporizadores.

`--dry-run` imprime o plano para cada estratégia (`created`, `updated (service, timer, env)`, `unchanged`, `removed`) sem tocar na máquina. Combine com `--debug` para também imprimir os corpos das unidades geradas, com credenciais ocultadas. Uma unidade de armazenamento em chunks não carrega nenhuma à partida: a máquina autentica-se com a sua própria licença de repositório assinada e o servidor devolve uma autorização de curta duração, pelo que nada sensível é escrito no ficheiro de unidade.

Se um backup estiver atualmente em execução para uma estratégia que está prestes a atualizar ou remover, a implementação falha rapidamente com uma sugestão para o cancelar ou passar `--force`. Com `--force`, a invocação em execução mantém a sua unidade em memória e a nova configuração aplica-se no próximo tick do temporizador, pelo que o backup em execução nunca é morto.

`--reset-failed` é opt-in. Quando passado, limpa o estado failed do systemd nos serviços tocados após uma implementação bem-sucedida. Desligado por defeito, para que sinais de falha anteriores continuem visíveis para alertas.

### Executar um Backup Agora

Dispara um backup imediatamente sem esperar pelo temporizador. Funciona mesmo que nenhum temporizador tenha sido implementado, usando `systemd-run` para execução ad-hoc:

```bash
rdc backup run -m server-1
rdc backup run weekly-cold -m server-1
```

### Ver Estado do Backup

Mostra o estado atual dos temporizadores de backup e os resultados dos trabalhos recentes:

```bash
rdc backup status -m server-1
rdc backup status hourly-hot -m server-1
```

### Cancelar um Backup em Execução

```bash
rdc backup cancel -m server-1
rdc backup cancel weekly-cold -m server-1
```

## Migração de Repositório

Mover um repositório de uma máquina para outra:

```bash
rdc repo migrate my-app@server-1 --to server-2
```

| Opção | Descrição |
|--------|-------------|
| `<ref>` (posicional) | Referência do repositório a migrar; o seu `@machine` nomeia a origem |
| `--to <place>` | Máquina ou cluster de destino |
| `--provision <provider>` | Auto-provisiona a máquina de destino através deste fornecedor na nuvem (ex.: `hetzner`, `linode`) |
| `--checkpoint` | Cria um checkpoint CRIU antes de migrar, para que a memória do processo também se mova |
| `--delta-base <guid>` | GUID de base imutável para o delta de cutover. Por defeito, a base da primeira fase |
| `--strategy <strategy>` | Estratégia de delta de blocos para o cutover: `auto`, `physical`, ou `shared` |
| `--skip-dns` | Ignora a atualização de registos DNS após a migração |
| `--keep-source` | Mantém as imagens de origem após uma mudança bem-sucedida |
| `--bwlimit <limit>` | Limite de largura de banda para a transferência (ex.: `50M`) |

A migração transfere os dados encriptados do repositório via rsync em duas fases: uma transferência em massa enquanto o repositório continua em execução, depois uma breve paragem para o delta. A migração **move** o repositório, pelo que as imagens de origem são apagadas assim que a mudança tem sucesso. Passe `--keep-source` para as reter. Esta é a diferença entre `repo migrate` e `repo push`: o push deixa a origem em execução e intacta.

## Boas Práticas

- Agende snapshots frios diários para cópias consistentes com a aplicação de dados críticos
- Use snapshots quentes para execuções de alta frequência onde é exigida inatividade zero
- Teste restauros periodicamente. `rdc backup restore --as <new-name>` não substitui nada, pelo que um exercício é seguro numa máquina em produção
- Defina uma política de retenção em vez de podar à mão, para que a janela que mantém fique escrita
- Mantenha uma cópia máquina a máquina além dos snapshots se quiser uma cópia em hardware que controla
- Mantenha as credenciais seguras; os backups são encriptados mas a credencial LUKS é necessária para restaurar

## Armazenamento de Backup Alojado

A página Armazenamento em **/account/backup-storage** mostra quanto da quota de backup alojado do plano está em uso e quais repositórios a consomem. As máquinas com licença gratuita não têm backup alojado. Ao iniciar sessão numa máquina na conta, os respetivos backups passam a contar para a quota.

Ações principais:

- **Ler a utilização.** A página mostra os bytes físicos guardados após a deduplicação face à quota e divide-os em versões mantidas, que contam para a quota, e dados à espera de remoção, que não contam e são removidos após um período de tolerância.
- **Encontrar os repositórios que mais consomem.** A tabela lista cada repositório com o tamanho guardado, o tamanho protegido antes da deduplicação, o número de chunks e o último backup. Os forks partilham o armazenamento, por isso uma família aparece uma só vez. Os nomes dos repositórios vêm do armazenamento de configuração e surgem como IDs enquanto este estiver bloqueado.
- **Reduzir a utilização.** Aparar ou encurtar a retenção nos repositórios com maior tamanho guardado ([Retenção](#retention)). Acima da quota, os backups existentes são mantidos e os novos envios ficam bloqueados até a utilização baixar ou o plano crescer. Um repositório que faz commit mais de uma vez por hora é recusado enquanto os dados à espera de remoção estiverem acima do respetivo limite.
