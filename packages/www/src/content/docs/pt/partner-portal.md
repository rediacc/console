---
title: Portal de Parceiros
description: As páginas dos parceiros revendedores, o programa de indicação, a área dos agentes comerciais, os ganhos e a classificação.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: pt
sourceHash: "4b54a5a125460a9c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portal de Parceiros

O portal de parceiros é a parte do portal web destinada aos membros do programa de parceiros do Rediacc, em **/account/partner**. Abrange a adesão ao programa, a certificação, a gestão de clientes e licenças de teste, e o registo de negócios e a criação de ofertas. Uma pessoa que pertença ao programa e a uma conta normal escolhe uma no início de sessão e pode alternar a partir da barra lateral. Uma conta fora do programa vê um aviso de que é necessário acesso de parceiro. Os clientes, os negócios e as ofertas estão descritos em [Clientes, negócios e ofertas do parceiro](/pt/docs/partner-portal-customers).

O programa de indicação e a função de agente comercial têm páginas próprias em **/account/partner-program**, descritas a partir de [Aderir ao programa de indicação](#join-the-referral-program). Estas páginas aparecem quando o programa está aberto.

## Aderir ao programa

1. Abra a ligação no e-mail de convite. Leva a **/account/partner/invite/accept**.
2. A ligação junta-o à organização do parceiro e continua para o portal.

Uma ligação sem o seu token, uma que tenha expirado ou uma já utilizada mostra uma explicação. Um administrador do parceiro pode enviar um novo convite. Este convite pertence ao programa de revendedores. A adesão ao programa de indicação faz-se no próprio portal.

## Painel, equipa e perfil

| Página | Caminho | Utilização |
|---|---|---|
| Painel | `/account/partner` | Progresso do nível com os requisitos do nível seguinte, um aviso quando os certificados expiram em 30 dias, negócios recentes, conquistas e a sequência de exercícios |
| Equipa | `/account/partner/team` | Membros e convites pendentes. Os administradores do parceiro podem **Convidar membro** por e-mail profissional, **Remover** um membro e **Cancelar** um convite. Os outros membros só veem a lista |
| Perfil público | `/account/partner/profile` | A entrada no diretório público Find a partner. A inclusão é opcional. Os campos são o nome de apresentação, a descrição, o URL do logótipo, os países, os idiomas e os serviços. **Guardar ficha** guarda-os |
| Acordo | `/account/partner/agreement` | O acordo de revendedor em inglês e alemão, para ler, assinar e transferir. A página aparece quando a Rediacc a abre. Só o proprietário ou um administrador da organização pode assinar, e nada para sem assinatura |

Um administrador aprova cada entrada, e alterar qualquer campo público envia-a de novo para aprovação. Só um administrador do parceiro pode editar.

## Obter a certificação

1. Abra **/account/partner/study**. Três percursos (vendas, técnico e clustering) são sequências de módulos.
2. Abra um módulo. A sua lição contém atividades interativas, e **Marcar como concluído** é desbloqueado depois de todas as atividades terem sido tentadas.
3. Quando os módulos de um percurso estão concluídos, **Realizar o exame** passa a ser o passo seguinte.
4. Abra **/account/partner/exam/:track** e selecione **Iniciar exame**. O exame tem 20 perguntas em 30 minutos. **Submeter exame** classifica-o.
5. Uma pontuação de 10 ou mais aprova e emite um certificado standard. Uma pontuação de 17 ou mais emite o certificado Pro. Após uma falha, a vista de resultado recomenda módulos a rever.

O exercício diário em **/account/partner/drill** são cinco perguntas por dia, sem temporizador. Uma resposta errada não custa nada, cada resposta mostra uma explicação e o resumo mostra as sequências atual e mais longa.

## Certificados

A página em **/account/partner/certificates** lista os certificados com número, titular, percurso, datas e estado. **Transferir PDF** guarda um, e **Copiar ligação de verificação** dá uma ligação que qualquer pessoa pode abrir. As datas de renovação determinam os avisos do painel.

A página pública em **/account/verify** verifica o número de um certificado, e **/account/verify/:certificateNumber** abre diretamente o resultado. Não é preciso iniciar sessão. Mostra o titular, o percurso, o programa, o estado e as datas, ou indica que o número não foi encontrado.

## Apoio às vendas

O índice em **/account/partner/enablement** reúne argumentos e guias: o que é o Rediacc, um elevator pitch, capacidades principais, um guia da primeira reunião, tratamento de objeções, posicionamento competitivo, um seletor de soluções, produto versus serviços e uma explicação dos preços. Cada tópico abre em **/account/partner/enablement/:slug**.

## Aderir ao programa de indicação

Quando o programa está aberto, uma organização pode tornar-se parceiro de indicação em **/account/partner-program/join**. Só um proprietário ou administrador da organização pode candidatar-se. A página percorre cinco passos:

1. **País**: onde a empresa está registada e a partir de que país é feito principalmente o trabalho como parceiro, e o tipo de atividade, trabalhador independente ou empresa. Os dois países têm de estar abertos. A página avisa quando um não está, e nesse caso nada é guardado. Alguns países pedem uma confirmação ou um número de registo. A página mostra o que se aplica lá, e as respostas passam a fazer parte do acordo.
2. **Empresa**: nome, sítio web e número de IVA ou de registo.
3. `O que ganha`: a tabela de comissões, o bónus, o limite e as regras numa página, com os valores em vigor.
4. **Regras**: cinco perguntas curtas, que se podem repetir as vezes necessárias.
5. **Acordo**: nome, cargo e confirmação do poder de assinar. O portal pode pedir antes uma verificação de identidade.

O acordo tem um texto em inglês e outro em alemão, e um seletor mostra um ou outro. Os dois são assinados em conjunto e estão num só PDF. Vale o texto em inglês. Onde o texto alemão for melhor para o parceiro, este pode invocá-lo. Ao lado da assinatura há uma pergunta que não faz parte do acordo: se a [classificação](#leaderboard-and-leaving-it) pode mostrar um nome. Nada está escolhido à partida, e é possível assinar com Sim e com Não.

Um pedido pode ficar à espera, por exemplo da análise de uma pessoa, de uma vaga ou da verificação do IVA. A página indica o motivo e o passo seguinte. Um pedido recusado mostra o que escreveu quem o analisou e quando é possível voltar a candidatar-se. Depois da assinatura, uma página de boas-vindas mostra a ligação e o código pessoais e disponibiliza o acordo assinado. Um parceiro cujo acordo terminou pode voltar a aderir a partir da página inicial. As verificações repetem-se e, quando a Rediacc terminou o acordo anterior ou o historial pede uma análise, decide primeiro uma pessoa.

## Página de indicação e ligação

A página **/account/partner-program** é o início de um parceiro de indicação. Mostra a ligação e o código pessoais com botões para copiar, e uma mensagem pronta que diz abertamente que quem a envia é pago. O parceiro diz isso onde quer que partilhe a ligação ou o código, e não envia e-mails a frio nem faz chamadas a frio. Só um proprietário ou administrador da organização vê esta página. As comissões, o aviso prévio e as regras de pagamento vêm da versão assinada do acordo, pelo que os novos valores só se aplicam a um parceiro após uma nova assinatura. Um aviso pede essa assinatura, e as cópias assinadas podem ser descarregadas aqui.

Uma empresa conta quando se regista pela ligação ou introduz o código na página da subscrição. O código é aceite dentro do prazo aí indicado, contado desde o primeiro registo dessa empresa, e só antes do seu primeiro pagamento. Uma empresa conta como um só cliente, mesmo com várias contas, por exemplo com o mesmo proprietário, o mesmo domínio de e-mail empresarial ou o mesmo número de IVA. Quando dois parceiros apresentam a mesma empresa, conta a apresentação anterior. O cliente vê um aviso com o nome do parceiro. A lista de apresentações mostra um estado e a comissão acumulada, sem dados privados do cliente.

| Estado | Significado |
|---|---|
| Registado | O cliente tem uma conta. Ainda nada foi ganho |
| Comprou | Existe uma encomenda. A comissão acompanha o pagamento |
| A pagar | O cliente paga em prestações e a comissão cresce a cada pagamento |
| Pago | O cliente pagou |
| Não conta | Sem comissão. A linha indica o motivo, por exemplo que outro parceiro chegou primeiro |

Uma conta de parceiro suspensa ou terminada mantém a lista, e a página explica o que isso significa para a ligação.

Algumas apresentações não podem dar comissão, porque o parceiro também tem um dever para com o cliente. Por isso, antes do primeiro pagamento a página faz algumas perguntas, por exemplo se o parceiro decide sobre a compra num cliente ou o aconselha mediante pagamento. Um sim não é uma acusação. Uma pessoa analisa e fala com o parceiro. Se algo mudar, é possível responder de novo. Uma vez por ano a página pergunta também se a maior parte do rendimento do negócio vem da Rediacc. Nenhuma comissão se perde por causa dessa resposta.

## Ganhos e extratos

A página **/account/partner-program/earnings** mostra o que foi ganho, o que entra no próximo extrato, o que transita e o que foi pago, com a data do próximo extrato. Há um extrato por mês, e o dinheiro chega o mais tardar no último dia do mês seguinte. Cada extrato pode ser visto ou descarregado em PDF, e uma correção aparece com o motivo.

As comissões são calculadas em dólares americanos e pagas em euros. O extrato usa a última taxa do Banco Central Europeu antes da sua data. Depois disso, o valor em euros já não muda.

Para um parceiro de indicação, um valor abaixo do pagamento mínimo indicado na página transita e não se perde. É pago pelo menos uma vez por ano, com o extrato de dezembro, ou com o próximo extrato se o parceiro o pedir na página. Um agente comercial não tem valor mínimo.

Quando um cliente recebe dinheiro de volta, a comissão de um parceiro de indicação pode baixar. Por um cliente nunca é mais do que uma parte fixa do dinheiro que a Rediacc conserva. O acordo indica essa parte, e um reembolso pequeno muitas vezes não muda nada. O extrato mostra o que foi recebido, devolvido e conservado, e o máximo que a comissão pode então atingir. A comissão de um agente comercial só baixa quando o motivo do reembolso não foi da Rediacc.

Cada extrato é também a fatura, salvo se o parceiro escolher **Quero enviar as minhas próprias faturas**. A partir do extrato seguinte, o parceiro envia então uma fatura em PDF para contact@rediacc.com e introduz o número na página do extrato. O pagamento espera por esse número.

**Há um erro** num extrato envia uma mensagem curta a uma pessoa, até à data aí indicada, também depois do pagamento. Não trava o pagamento do valor do extrato. Só a parte em questão aguarda a resposta.

**Opor-me à fatura** é outra coisa, e não é preciso para um valor errado. A lei permite que o parceiro se oponha ao extrato enquanto fatura. O documento deixa então de imediato de ser uma fatura, e na página não é possível voltar atrás. O valor é pago na mesma. O parceiro emite uma fatura própria e introduz o número na página do extrato.

## Dados fiscais e de pagamento

Um cartão na página de ganhos guarda o nome legal, a morada e o país, o número de IVA ou fiscal, se é cobrado IVA, o titular da conta, o IBAN e um BIC opcional. Um pagamento exige estes dados completos. Guardar pede uma verificação de identidade. Depois só se mostram os quatro últimos caracteres do número fiscal e do IBAN, e um campo vazio mantém o valor guardado. Cada alteração da conta bancária ou do seu titular envia também um e-mail aos proprietários e administradores da organização.

A conta bancária tem de estar em nome do parceiro ou da sua empresa. Uma conta em outro nome é vista primeiro por uma pessoa da Rediacc, e o parceiro recebe um e-mail. O dinheiro continua a ser do parceiro. O primeiro pagamento para uma conta nova espera no mínimo dois e no máximo sete dias, e antes disso a Rediacc telefona ao parceiro. Isto protege o dinheiro do parceiro.

## Calculadora

A página **/account/partner-program/calculator** mostra o que uma encomenda rende. Recebe o plano, o número de licenças, a faturação mensal ou anual e um desconto opcional. O resultado dá o preço do primeiro ano, a comissão e o máximo que a encomenda pode render. O parceiro de indicação vê também os escalões do bónus. Quem tem as duas funções escolhe qual ver. Os revendedores calculam as suas propostas no construtor de propostas. Um parceiro que assinou vê os valores da versão assinada. Uma encomenda grande de um cliente apresentado é vendida diretamente pela Rediacc e rende a comissão mais alta, salvo se um revendedor tiver registado esse cliente antes.

## Agentes comerciais

Os agentes comerciais entram por convite. A página **/account/partner-program/agent** mostra o passo atual:

1. **Candidatura** com o número de trabalhadores e onde se pode ver, a via de entrada (parceiro de indicação cujos clientes pagaram, ou empresa estabelecida), os dois países com as suas perguntas, os dados da empresa, algumas perguntas sobre experiência e referências. Os agentes são empresas com pelo menos 3 trabalhadores. Um negócio mais pequeno vê o caminho para o programa de indicação, e nada é guardado. Uma pessoa lê cada candidatura.
2. Fazer a [entrevista](#agent-interview).
3. Aceitar o convite antes da data indicada, lendo e assinando o contrato. Depois assina a Rediacc e o PDF pode ser descarregado. As duas línguas e a pergunta sobre o nome funcionam como no [programa de indicação](#join-the-referral-program).

Um agente ativo encontra um cartão com a ligação e o código pessoais, os ganhos, ligações para os extratos e a calculadora, os clientes, o material a ler antes de falar com clientes e o contrato. As cópias assinadas podem ser descarregadas. Uma vez por ano, uma breve declaração confirma que o trabalho continua independente. Uma nova versão do contrato é apresentada para leitura e assinatura.

Por vezes um cliente chega graças ao trabalho de um agente, mas sem a ligação nem o código, ou outros também participaram. O agente pode comunicar esse cliente na mesma página, também depois do fim do contrato. São pedidos o nome, o e-mail da conta, o dia do primeiro contacto e o que o agente fez. Antes de enviar a comunicação, o agente avisa o contacto no cliente. Uma pessoa decide e indica o motivo. Se outro parceiro tiver o cliente, o agente pode receber uma parte.

## Entrevista de agente

A página **/account/partner-program/interview** destina-se a um candidato convidado, e a página de agente liga para ela. Uma página de boas-vindas explica o que acontece, e antes de qualquer pergunta surge um texto de consentimento. As respostas podem ser faladas ou escritas. As duas vias usam as mesmas perguntas e contam o mesmo.

Na conversa fala uma IA, não uma pessoa. Primeiro testa-se o microfone, e a conversa pode parar a qualquer momento e continuar por escrito. O rascunho escrito é guardado enquanto se escreve, e as respostas enviadas não podem ser alteradas.

Uma pessoa lê as respostas e decide. Não há pontuação. As respostas são guardadas como texto até à data indicada na página, e o som não é guardado. Na mesma página podem ser descarregadas ou eliminadas. Se a candidatura ainda não estiver decidida, volta a uma pessoa, que pode convidar o candidato para uma nova entrevista. Depois de uma conversa, o candidato pode ler o texto transcrito e indicar o que está errado, até à decisão.

## Aviso de cessação

Qualquer das partes pode terminar um acordo assinado. Um proprietário ou administrador dá o aviso no portal com **Dar aviso de cessação**, na página de indicação ou na página de agente. O portal mostra primeiro a data de fim e pode pedir uma verificação de identidade. O aviso por carta ou e-mail também conta, e uma pessoa da Rediacc regista-o. Até à data de fim tudo continua como antes. O prazo de aviso e as regras posteriores constam do acordo, que continua disponível em PDF. Um agente comercial que dá o aviso pode perder um pagamento no fim do contrato, por isso vale a pena ler antes essa secção.

Depois do fim, a ligação e o código deixam de contar novos clientes, a lista de apresentações continua visível e as comissões ganhas mantêm-se. É possível voltar mais tarde, e por vezes decide primeiro uma pessoa.

Uma conta não pode ser fechada enquanto tiver um acordo em vigor, lhe for devido dinheiro ou um cliente apresentado ainda puder gerar uma comissão. Terminado um acordo de indicação, o proprietário pode esperar por essas comissões, ou desistir delas e fechar a conta de imediato. A desistência não pode ser anulada. Não é possível desistir da comissão de um agente comercial, por isso essa conta fica aberta enquanto ainda puder surgir uma comissão.

## Classificação e como sair

A página **/account/partner-program/leaderboard** mostra o progresso pessoal e os distintivos. Quando participam parceiros suficientes, junta uma comparação, depois metas comuns e mais tarde os dez primeiros parceiros, cada um com um intervalo de clientes. Um nome só aparece se o parceiro disse que sim. Os outros aparecem como "Parceiro". Esta lista só começa após aviso prévio com pré-visualização. A página nunca mostra dinheiro nem quem são os clientes.

A pergunta sobre o nome surge na assinatura. O parceiro escolhe o nome a mostrar, que pode ser diferente do nome da empresa. A resposta pode ser alterada nesta página a qualquer momento com um clique, e não muda nada no acordo nem no pagamento. Uma pessoa da Rediacc pode retirar um nome, por exemplo se pertencer a outra empresa. A página mostra então o motivo, e o parceiro pode escolher outro nome.

**Sair da classificação** retira um parceiro do que os outros veem, de imediato e a qualquer momento. O contrato e as comissões não mudam, e **Voltar** permite regressar.

## Chat de parceiros

Na página **/account/partner-program/chat**, uma IA responde a perguntas sobre o produto e o programa de parceiros com base na documentação pública e nos guias de vendas, com ligações às fontes. Pode errar, por isso vale a pena verificar as páginas ligadas. As perguntas funcionam melhor em inglês. Nomes de clientes e segredos não devem ir para o chat, e a página explica como o texto é tratado. O chat é para parceiros ativos.

## Indique e ganhe

A página **/account/refer** é para clientes empresariais. Um parceiro ativo partilha antes a sua ligação de parceiro. Está descrita em [Subscrição e licenciamento](/pt/docs/subscription-licensing#refer-and-earn).

## Relacionado

- [Clientes, negócios e ofertas do parceiro](/pt/docs/partner-portal-customers)
- [Administração de parceiros](/pt/docs/admin-portal-partners)
- [Subscrição e Licenciamento](/pt/docs/subscription-licensing)
