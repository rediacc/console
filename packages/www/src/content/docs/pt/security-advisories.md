---
title: Avisos de segurança
description: Como os avisos de segurança da Rediacc chegam a uma equipa, como a exposição é verificada, como as correções são escolhidas e aprovadas e como controlar o que se recebe.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: pt
sourceHash: "8117b50e44767293"
sourceCommit: "aa931698b82ad88411d3961713e3e40129811a40"
---

# Avisos de segurança

A Rediacc acompanha fontes públicas de vulnerabilidades, seleciona as entradas relevantes e entrega-as a cada equipa como um caso. Um caso regista se os contentores da equipa estão afetados, quem está a tratar dele e que correção foi escolhida e aprovada.

## Fontes e o feed selecionado

Duas camadas alimentam o portal:

- **Registos de origem.** A base de dados OSV e a lista CISA de vulnerabilidades exploradas conhecidas, obtidas por cada instalação. Uma fonte inacessível é mostrada como não obtida desde uma hora, nunca como limpa.
- **Avisos selecionados.** As entradas publicadas pela Rediacc: componentes afetados e intervalos de versões, uma sonda de exposição, o prompt principal de correção, uma gravidade, o indicador de exploração conhecida e um indicador de difusão. São obtidas como um feed assinado, e a assinatura de cada entrada é verificada antes de ser usada. Uma instalação que não consiga chegar ao feed continua a mostrar registos de origem com o prompt de correção base.

Uma instalação isolada da rede importa um ficheiro de feed a partir da CLI com `rdc advisory import <file>`.

## Preferências

O cartão **Avisos de segurança** nas definições controla o que um utilizador recebe:

- Uma gravidade mínima.
- Componentes a ignorar.
- Se recebe difusões.

Uma difusão é um aviso que a Rediacc envia a todas as equipas porque o impacto só é conhecido depois de verificado. Os destinatários predefinidos são o proprietário e os administradores da equipa, e cada utilizador pode optar por não receber. As equipas com etiquetas de stack recebem também os avisos que correspondem às suas etiquetas. Consulte [Operações agênticas](/pt/docs/agentic-operations#stack-labels).

Os alertas do navegador entregam o aviso. O navegador mostra uma notificação do sistema mesmo com o separador fechado, por exemplo «Aprovação necessária», e o alerta não contém nada dos dados do repositório. Consulte [Aplicação móvel](/pt/docs/mobile-app).

## O quadro de casos

**/account/advisories** lista os casos de uma equipa com gravidade, indicador de exploração conhecida, estado, os repositórios afetados com os seus veredictos, quem detém a reclamação, a conversa partilhada e as perguntas e aprovações pendentes.

O estado de um caso é novo, em verificação, não afetado, afetado, em curso, a aguardar aprovação, corrigido, ignorado, adiado ou falhado.

Ações:

- **Verificar agora** executa a verificação de exposição.
- **Corrigir com IA** é o clique de consentimento que inicia o modelo no fornecedor do membro.
- **Reclamar** marca o membro que está a trabalhar nele. A reclamação dura 2 horas e renova-se a cada turno. Um segundo membro vê quem a detém e junta-se à conversa partilhada.
- **Ignorar com motivo** e **Adiar** por 1, 7 ou 30 dias.

## Verificação de exposição

`rdc advisory check <advisory-id> [<repo-ref>...]` executa a sonda do aviso nos contentores, sem chamar nenhum modelo. Uma sonda lê a versão de um binário, a versão de um pacote, um valor de ambiente da imagem, uma correspondência de configuração ou a exposição de um contentor através das suas labels e portas publicadas. Uma sonda não leva nenhum comando livre, apenas binários e argumentos de uma lista permitida, e a sua assinatura é verificada antes de ser executada.

Cada contentor recebe um veredicto:

- **Exposto**: afetado e acessível.
- **Vulnerável, inacessível**: afetado mas não acessível.
- **Não afetado.**
- **Desconhecido**: mostrado como desconhecido, nunca como seguro.

## Estratégias de correção

O agente oferece as estratégias adequadas, com a recomendada primeiro, num único cartão de pergunta com um campo para resposta própria. A perda de dados é indicada em cada uma.

| Estratégia | O que acontece | Perda de dados |
|---|---|---|
| Ensaiar num fork e depois aplicar no local | A correção corre primeiro num fork e depois no repositório, após um snapshot. Recomendada. | Nenhuma em caso de sucesso. Uma reversão para o snapshot perde as escritas posteriores. |
| No local com snapshot | Snapshot, aplicar, verificar. Para atualizações ao nível de patch. | Uma reversão perde as escritas posteriores. |
| Corrigir num fork e depois promover | O fork é promovido e os dados antigos ficam guardados como fork de cópia de segurança. | Perdem-se as escritas entre o fork e a promoção. O cartão indica o intervalo em minutos. |
| Promover com congelamento de escrita | As escritas são congeladas, um último fork é corrigido e promovido, e depois as escritas retomam. | Nenhuma. A indisponibilidade equivale ao congelamento. |
| Promover com recuperação | As alterações desde o fork são fundidas antes da promoção. | Possível, porque a fusão trabalha sobre ficheiros. Desativada para repositórios com volumes de base de dados. |
| Blue-green por troca de rota | O tráfego passa para o fork corrigido e pode voltar de imediato. | Escritas que o fork não viu. |
| Canary | Uma parte ponderada do tráfego vai primeiro para a imagem corrigida. Apenas repositórios de cluster. | Nenhuma. |
| Primeiro a cópia de segurança | Cópia de segurança, aplicar no local, restaurar em caso de falha. | Uma restauração perde as escritas posteriores. |
| Mitigar sem atualizar | Uma alteração de configuração remove o gatilho. | Disponibilidade, não dados. |
| Ignorar, adiar ou aceitar o risco | O estado do caso muda com um motivo. | Nenhuma. |

Antes de um fork de ensaio arrancar, o agente pergunta pela saída de rede: apenas o registo, o registo mais anfitriões listados, internet aberta ou nenhuma. Pergunta também se os dados do fork devem ser montados só de leitura. A escolha mais restrita é a recomendada.

O agente mostra o prompt principal só de leitura na conversa como «Prompt da Rediacc, revisão N».

## Aprovações

A estratégia, o âmbito da aprovação, cada escolha com perda de dados e cada omissão são respondidos por um administrador da equipa. Os outros membros veem «A aguardar um administrador da equipa», e cada administrador da equipa recebe um aviso e um alerta. Vale a primeira resposta, guardada com o nome de quem respondeu. Uma terceira pessoa vê «Respondido por» e não pode responder de novo.

O que uma aprovação cobre é uma segunda pergunta: este passo, todos os passos da estratégia escolhida neste repositório que não podem perder dados, a mesma estratégia em todos os repositórios afetados da equipa, ou uma autorização permanente para os passos seguros do aviso em repositórios indicados. Uma aprovação fica ligada a um hash do plano, pelo que um plano diferente precisa da sua própria aprovação, e expira após 24 horas.

Um passo que pode perder dados nunca é coberto antecipadamente. Cada um faz a sua própria pergunta quando é executado, indica o intervalo, e nenhuma autorização, concessão ou janela sem supervisão o dispensa.

### Aprovar a partir de um alerta

Um alerta abre **/account/approve/** com o pedido. A página mostra o plano antes de perguntar o que quer que seja. Um administrador da equipa aprova com uma passkey cujo desafio fica ligado a esse pedido e a esse plano. Sem passkey, a página recorre à sessão iniciada e a uma verificação adicional.

A mesma página aprova um comando gerado pela CLI, por um chat de IA ou por uma concessão MCP. Mostra o grand repo, a máquina, o repo, quem pediu, o dispositivo, há quanto tempo foi criado e um código de correspondência. Aprove apenas se o código for igual ao mostrado onde o comando foi executado. Um pedido fica Pendente, Aprovado, Recusado, Expirado ou Aprovado e já usado, e um expirado não pode mais ser aprovado.

## Curadoria (raiz)

**/account/admin/advisories** é a página raiz da instalação de autoria. Lista os registos de origem, cria e edita avisos selecionados, pré-visualiza-os com fixtures de sonda e publica-os ou retira-os. Cada publicação sobe a revisão, e uma conversa regista a revisão de que partiu.

**Rascunhar com IA** usa o fornecedor da Rediacc e créditos da Rediacc. Ativar o indicador de difusão de um aviso abre um caso para cada equipa.
