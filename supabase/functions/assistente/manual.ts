// =====================================================================
// PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
// =====================================================================
// Este arquivo é o "livro de consulta" da Ajuda com IA. Ele não tem lógica
// nenhuma: é só um TEXTO grande, guardado numa constante chamada MANUAL.
//
// QUEM USA: a função assistente/index.ts (na mesma pasta). Quando a
// profissional pergunta, na aba "Tirar dúvida" do Assistente IA, algo como
// "como eu cadastro um pacote?", a função manda para a IA este manual
// inteiro + a pergunta. A IA então responde com base no manual, e não
// "inventando" de cabeça. (Isso tem nome: dar CONTEXTO para a IA.)
//
// POR QUE FICA NO SERVIDOR: o texto em si não é segredo, mas ele precisa
// estar junto da função que fala com a IA (que usa a chave secreta). Assim o
// navegador manda só a pergunta, que é curtinha.
//
// COMO ATUALIZAR: a cada versão nova do sistema, edite o texto entre as
// crases (o acento grave, aquele risquinho inclinado) abaixo: o que mudou de tela, nome de botão, regra de plano...
// Escreva como se explicasse para a profissional. Depois é preciso publicar
// de novo a função "assistente" no Supabase para a IA "ler" a versão nova.
// Dica: quanto mais claro e organizado (títulos "== ... ==" e listas "- "),
// melhor a IA encontra a resposta certa.
//
// CUIDADO: não use crase nem a sequência ${ dentro do texto, porque
// elas têm significado especial em JavaScript e quebrariam o arquivo.
// =====================================================================
//
// Manual do painel usado pela Ajuda com IA (aba "Tirar dúvida" do Assistente IA).
// Atualize este texto a cada versão nova do sistema.
// "export const MANUAL = (crase)...(crase)": cria a constante MANUAL e a "exporta",
// ou seja, deixa outros arquivos a importarem. O assistente faz:
//   import { MANUAL } from './manual.ts';
// As crases (o acento grave, aquele risquinho inclinado) abrem e fecham um texto de várias linhas. Tudo daqui até a
// crase final é o manual, palavra por palavra, do jeito que a IA vai ler.
export const MANUAL = `
MANUAL DO USUÁRIO · DuoTech Beauty (painel da profissional) · versão 1.36

== Como navegar ==
- Celular: barra de baixo com Início (#inicio), Agenda (#agenda), Clientes (#clientes), Caixa (#financeiro) e Mais (#mais).
- Mais (#mais) tem: botão "Conta" (Minha conta) e os grupos:
  - Gestão: Serviços e horários, Cabelo (só para studios da área cabelo), Clube fidelidade, Relatórios, WhatsApp, Assistente IA, Estoque.
  - Vender mais: Pacotes, Avaliações, Vitrine do link, Vendas online.
  - Studio: Personalizar, Avisos no celular, Configurações, Minha assinatura.
  - Suporte DuoTech (abre o WhatsApp) e Sair.
- Computador: menu lateral com os mesmos itens (Caixa = "Financeiro").
- Topo: botão de link (copia/compartilha seu link) e avatar (Minha conta, Personalizar, Minha assinatura, Suporte DuoTech, Sair).
- Cadeado = plano maior; a tela mostra "Conhecer o Pro"/"Conhecer o Diamante".

== Planos ==
- Essencial: link de agendamento, Agenda, Clientes, Avisos no celular, WhatsApp de 1 toque (aba "Para enviar hoje" e "Modelos"), Serviços/Horários/Folgas, Configurações, Google Agenda, Importar clientes, Calculadora de pacotes.
- Pro (tudo do Essencial +): Sinal e Pix, Pacotes, Cupons, Lista de espera, Hora de voltar, Vale-presente e Parabéns + vale, Anamnese, Clube fidelidade, Financeiro/Caixa, Relatórios, Estoque, Vitrine do link (galeria, avaliações, relâmpago, Pedir avaliação), Vendas online (vale-presente e clube de assinatura), Personalizar, Painel Cabelo.
- Diamante (tudo do Pro +): Assistente IA (#assistente), WhatsApp automático e Assistente IA no WhatsApp. Enquanto a DuoTech não lança, essas abas mostram "em breve".

== Início (#inicio) == Essencial
- Cartões do dia/mês; faixas de teste grátis ("Ver planos"), "Mensalidade vencida" ("Pagar com Pix") e "Pagamento em análise".
- "Primeiros passos · X de 7" (botão "Esconder") e "Novidades no sistema" ("Já vi").
- Meta do mês: "Definir meta" (valor em R$); mostra quanto falta e quanto por dia. Lápis para mudar.
- "Próximos atendimentos", "Precisa da sua atenção" (vales/clube para conferir, clientes que pediram atendimento humano, produtos para repor), "Sinais para conferir" ("Recebi"), "Aniversariantes do dia" ("Parabéns + vale"), "Últimos 7 dias" e "Seu link de agendamento" (olho = ver como a cliente vê; "Enviar").

== Serviços e horários (#servicos) == Mais → Serviços e horários
Abas: "Serviços", "Horários", "Folgas e bloqueios", "Sinal e Pix" (Pro), "Pacotes" (Pro), "Cupons" (Pro). Endereço direto: #servicos?aba=horarios (folgas, sinal, pacotes, cupons).

Aba "Serviços":
- Cadastrar serviço: "Novo serviço" → "Foto do serviço" (enquadrar; depois "Ajustar enquadramento"/"Remover foto") → "Nome *", "Categoria", "Preço (R$)", "Duração" (5 min a 12h), "Descrição", "Lembrar de voltar em" X dias, "Sinal no link" (Padrão do studio / Valor fixo / Sem sinal) → "Aparece no link de agendamento", "Serviço ativo" → "Salvar".
- Serviço com "Aparece no link" desligado mostra o selo "Só no balcão". Para tirar do ar sem apagar o histórico, desligue "Serviço ativo". "Excluir" apaga.
- Promoção em destaque: abra o serviço → ligue "Promoção em destaque no link" → "Nome da promoção" (ex.: Outubro Rosa), "Preço "de"" (opcional), "Vale até". O preço da promoção é o Preço do serviço. Aparece no topo do link e sai sozinha depois da data.
- Área cabelo: "A cliente precisa voltar depois" (horas, duração e nome do retorno, cuidados no WhatsApp).
- Área cílios (categoria Cílios): "Cuidados pós-aplicação" enviados ao concluir.
- "Calcular pacotes" (todos os planos): "Preço avulso (R$)", "Estilo do desconto" → preços de 3 a 10 sessões → "Copiar tabela".

Aba "Horários":
- "Dias e horários que você atende": ligue cada dia, horário de início "às" fim, "Pausa para almoço" (cria 2º turno) / "Tirar pausa", "Copiar segunda para todos" (terça a sábado).
- Card "Link de agendamento": "Oferecer horários de", "Antecedência mínima para agendar", "Tolerância de atraso" (Não uso tolerância, 5–30 min), "Aceitar agendamentos até", "Link de agendamento ligado" (desligue em férias).
- "Salvar horários".

Aba "Folgas e bloqueios" (bloquear horário/folga):
- "Dia(s) inteiro(s)" (De / Até) ou "Só um horário" (Dia, Das, Às). "Motivo" (Folga, Feriado, Férias, Curso, Compromisso). "Bloquear na agenda".
- Se já houver clientes marcadas no período, o sistema avisa; elas continuam na agenda (remarque ou avise).
- "Próximos bloqueios": lixeira para remover (horários voltam a ficar livres).

Aba "Sinal e Pix" (Pro):
- Modo: "Sem sinal", "Sinal opcional" (cliente escolhe pagar agora ou tudo no dia), "Sinal obrigatório" (se não pagar no prazo, o horário volta a ficar livre).
- "Valor do sinal" (% do serviço; valor fixo vai no serviço), "Prazo para pagar" (só obrigatório: 15 min a 24h), "Regras que a cliente lê antes de confirmar".
- "Seu Pix": "Tipo de chave" (CPF, CNPJ, Celular, E-mail, Chave aleatória), "Chave Pix", "Nome do recebedor", "Cidade". "Gerar QR de teste (R$ 1,00)". "Salvar sinal e Pix".
- A chave Pix também serve para sinal no balcão, vale-presente e clube.

Aba "Pacotes" (Pro) – modelos de pacote:
- "Novo pacote" (ou "Começar pelo exemplo"): "Nome do pacote", "Serviço de cada sessão" (ou Qualquer serviço), "Sessões" (2–60), "Duração de cada", "Frequência", "Quando você recebe" (No início / No fim do pacote / A cada sessão), "Valores por tipo / tamanho" ("Adicionar tipo/tamanho") → "Salvar". "Pausar/Ativar", "Editar".

Aba "Cupons" (Pro):
- "Novo cupom": "Código" (3 a 20 letras/números), "Desconto" (Porcentagem/Valor), "Quanto", "Vale para", "Válido até", "Limite de usos", "Só no primeiro atendimento (clientes novas)". "Criar cupom".
- Megafone = copiar divulgação; pausar/ativar. A cliente usa em "Tem cupom de desconto?" no link.

== Agenda (#agenda) == Essencial
- Vistas: "Dia", "Semana", "Mês", "Lista"; setas e "Hoje"; no celular, deslize para o lado.
- "Mostrar cancelados e faltas". Botão "Lista de espera" (Pro).
- Ícones: link = veio pelo link; escudo = sinal pago; ampulheta = sinal a conferir; ⤵ = encaixe; alarme = atrasada.
- Arrastar um horário agendado/confirmado remarca (depois aparece "Avisar" no WhatsApp).

Agendar cliente no balcão:
1. Toque no "+" (Novo agendamento) ou em um horário vazio (no celular, segure).
2. Aba "Cliente": busque por "Nome ou WhatsApp", ou "Nova cliente"/"Cadastrar "nome"" (nome, WhatsApp, aniversário opcional). "Trocar" muda a cliente.
3. "Serviço" (ou "Outro (digitar)"), "Dia", "Horário", "Duração", "Valor (R$)", "Observação".
4. Deixe ligado "Enviar confirmação no WhatsApp da cliente" e toque em "Agendar". O WhatsApp abre com a mensagem pronta.
- Vários serviços no mesmo atendimento: "Adicionar outro serviço para a mesma cliente" (ficam um depois do outro; mostra total e hora de término). Na conclusão, "Concluir junto" fecha todos.
- Encaixe: se choca com outra cliente, ligue "Encaixe" (ex.: mãe e filha). Fora do horário de trabalho o sistema só avisa.
- Horário fixo: em "Horário fixo" escolha Toda semana, A cada 2/3/4 semanas ou Todo mês (mesmo dia) e quantas vezes (2 a 12). Dias ocupados ficam de fora e são listados. Não combina com vários serviços.
- Reservar para mim: aba "Reservar para mim", "Motivo (só você vê)" (Pessoal, Almoço, Curso, Compromisso, Encaixe guardado) → "Reservar". Ninguém agenda ali, nem pelo link. Para liberar, toque no bloqueio na agenda.

Abrir um atendimento (toque nele):
- Ações: "Confirmar", "Iniciar", "Concluir". Concluído: "Recibo", "Ficha técnica" (áreas cabelo, cílios, sobrancelha, unhas), "Retorno" (cabelo), "Pedir avaliação" (Pro), "Desfazer conclusão". Cancelado/faltou: "Reativar".
- "Mensagem para [nome]": "Confirmação do horário", "Lembrete", "Aviso de remarcação", "Agradecimento (pós)", "⭐ Pedir avaliação", "Conversa em branco".
- Rodapé: "Remarcar/editar", "Ficha", "Senha do link", "Cancelar fixo", "Faltou", "Cancelar", lixeira.
- Remarcar: "Remarcar/editar" → mude dia/horário → ligue "Avisar a cliente no WhatsApp" → "Salvar". Ou arraste na agenda.
- Cancelar: "Cancelar" → confirma → pergunta se quer avisar no WhatsApp. "Cancelar fixo" cancela este e os próximos do horário fixo.
- Faltou: "Faltou" (conta nas faltas e relatórios).
- Lixeira: só para horário marcado errado (some sem avisar). Se a cliente desmarcou, use "Cancelar".
- Cancelar por atraso: com "Tolerância de atraso" ligada, depois do prazo aparece "[nome] está X min atrasada" e o botão "Cancelar por atraso". Cancela (todos os serviços do atendimento) e abre o WhatsApp com mensagem para reagendar pelo link. A regra aparece no link e na confirmação.
- Ao abrir vaga, se houver lista de espera no dia (Pro), o sistema oferece abri-la.

Concluir atendimento e receber:
1. "Concluir" → "Como a cliente pagou?": Pix, Dinheiro, Crédito, Débito, Cortesia.
2. Ajuste "Valor do serviço" e "Desconto". Se tiver: vale da cliente (toque para usar), "📦 Usar sessão do pacote", "💎 Usar crédito do clube", "Código de vale-presente" + "Aplicar". Sinal já pago é descontado do que falta cobrar.
3. "Já recebi" (desligue se ela vai pagar depois: vai para Caixa → A receber). "Concluir".
4. Em seguida o sistema pode: avisar estoque baixo, cobrar pacote "no fim", oferecer retorno de cabelo/manutenção de cílios, "Pedir avaliação" e "Quer enviar o recibo?" (Recibo: "Baixar", "Mandar como texto", "Enviar imagem").
- Pontos de fidelidade entram ao concluir e receber; saem se desfizer.

Cobrar sinal Pix (Pro, precisa da chave Pix):
- No balcão: ligue "Cobrar sinal pelo Pix", confira "Valor do sinal" e "Prazo para pagar" (Sem prazo, 30 min a 24h). Com vários serviços ou horário fixo não há prazo automático. Ao agendar abre "Sinal de R$ X": QR na tela, "1. Enviar mensagem do sinal", "2. Enviar o código Pix", "Copiar código Pix".
- Em horário já marcado: "Cobrar sinal" (ou "Enviar Pix" para reenviar).
- Quando cair: "Recebi" no atendimento ou em Início → Sinais para conferir (o horário fica Confirmado). "Desfazer" desmarca.
- Sem pagamento no prazo, o horário é cancelado e liberado sozinho.

Lista de espera (Pro): botão "Lista de espera" na Agenda. As clientes entram pelo link quando o dia lota. Para cada uma: WhatsApp (chamar, marca "já chamada"), calendário (agendar) e X (tirar da lista). "Ver todos os dias".

== Clientes (#clientes) == Essencial
- "Buscar por nome ou WhatsApp"; ordem A–Z, Mais visitas, Mais gastou, Visita mais recente, Mais pontos.
- Filtros: "Todas", "Hora de voltar" (Pro), "Aniversário no mês", "Mais fiéis" (3+ visitas), "Com vale", "Sumidas".
- "Nova cliente": Nome, WhatsApp, Aniversário, E-mail, Alergias / cuidados, Observações. Não aceita WhatsApp repetido.
- Hora de voltar (Pro): quem passou do "Lembrar de voltar em" do serviço. Botão WhatsApp com mensagem pronta (marca "chamada").
- Importar clientes: "Importar" → "Planilha" (CSV salvo do Excel/Google Planilhas), "Contatos do celular" (.vcf) ou "Ou cole uma lista" → "Ler lista". "DDD para números sem DDD". Confira a prévia → "Importar X cliente(s)". Até 3.000 por vez, 5 MB.

Ficha da cliente (toque na cliente):
- Botões: "WhatsApp", "Agendar" (abre novo agendamento já com ela), "Parabéns + vale" (Pro), "Dar vale-presente" (Pro).
- Abas: "Histórico" (com "Anotar/Editar ficha técnica" por área), "Pontos" (Pro: "Resgatar", "Ajustar"), "Vales" (Pro: "Usar", WhatsApp), "Pacotes" (Pro: "Vender pacote", "Receber", "Encerrar pacote"), "Anamnese" (Pro: "Nova ficha"), "Dados" ("Editar dados", "Senha do link", "Excluir").

Vale-presente para a cliente (Pro): "Dar vale-presente" → tipo Desconto %, Desconto R$, Serviço grátis, Mimo → "O que ela ganha", valor, "Vale por" (15–90 dias ou Sem validade) → "Criar e enviar". Gera código. Usar: na conclusão do atendimento ou "Usar" na aba Vales.
Parabéns: "Parabéns + vale" → edite a mensagem, "Incluir vale-presente 🎁" → "Enviar parabéns".

Pacotes de sessões (Pro):
1. Cadastre modelos em Serviços → Pacotes (opcional).
2. Ficha da cliente → "Pacotes" → "Vender pacote": "Qual pacote?", "Tipo / tamanho", "Sessões", "Valor do pacote", "Quando você recebe", "Vale por", "Frequência das sessões", "Já marcar todas as sessões na agenda" → "Vender pacote".
3. Ao concluir cada sessão na Agenda: "Usar sessão do pacote". No fim, o sistema pergunta se ela pagou ("Recebi agora" / "Ainda não pagou").

Anamnese/ficha (Pro): ficha → "Anamnese" → "Nova ficha" → procedimento (Cílios, Sobrancelhas, Lábios, Geral) → responda Sim/Não → termo de consentimento → a cliente assina com o dedo ("Limpar" refaz) → "Salvar ficha". Alergia marcada vai para o aviso da cliente. Abrir a ficha → "Imprimir / PDF".

Ficha técnica (áreas cabelo, cílios, sobrancelha, unhas; não depende do plano): no atendimento concluído → "Ficha técnica": técnica, efeito/curvatura/espessura (cílios), formato/tamanho, fórmula/mapping/cor, "Produtos usados" (não mexe no estoque), tempo, observações, "Repetir a última ficha" → "Salvar ficha".

== Caixa / Financeiro (#financeiro) == Pro · barra: Caixa
- Mês com setas; Entradas, Saídas, Lucro do mês, A receber.
- Abas: "Lançamentos" (filtro Todos/Entradas/Saídas), "Contas a pagar", "A receber".
- Lançar despesa: "Lançamento" → "Saída / despesa" (ou "Entrada") → "Categoria", "Valor (R$)", "Descrição", "Forma", "Data", "Já paguei" → "Salvar". "Repetir": Só este mês, 2, 3, 6 ou 12 meses.
- Conta a pagar: desligue "Já paguei" e preencha "Vence em". Ela aparece em "Contas a pagar" (vencida em vermelho); toque em "Paguei" quando pagar.
- Atendimentos concluídos e recebidos entram sozinhos (para mudar, abra na Agenda). Em "A receber": atendimentos concluídos sem pagamento (escolha a forma e "Recebi"), futuros como "Agendado", e pacotes "no fim".

== Relatórios (#relatorios) == Pro · Mais → Relatórios
- Período: "Hoje", "Semana", "Mês", "Mês passado", "Datas" (De/Até → "Ver"). Compara com o período anterior.
- Faturamento, lucro, atendimentos, ticket médio, clientes novas, faltas, serviços e clientes top, despesas e a receber.
- "Resumo" (WhatsApp), "Planilha" (CSV), "PDF" (imprimir).

== Clube fidelidade (#fidelidade) == Pro
- Abas "Ranking" (Este mês/Este ano/Sempre: Mais fiéis, Que mais investiram, Mais pontos, com WhatsApp), "Prêmios" ("Novo prêmio": Prêmio, Pontos, Detalhe, "Disponível para troca"; "Sugestões rápidas" → "Adicionar"), "Regras".
- Regras: "Clube fidelidade ligado", "A cada R$ 1,00 gasto, a cliente ganha" X ponto(s); "Presente de aniversário" ("Mandar vale-presente junto com os parabéns", Presente, Tipo, Valor, Dias). "Salvar regras".
- Resgatar: ficha → Pontos → "Resgatar" → prêmio (vira vale com código).

== Estoque (#estoque) == Pro
- Filtros "Todos", "Para repor", "Desativados"; "Buscar produto".
- "Novo produto": "Nome *", "Marca / linha", "Variação", "Categoria", "Como você compra" (embalagem: ex. pote "de" 1000 + g; atalhos "1 kg = 1000 g", "1 litro = 1000 ml"; por unidade: tamanho vazio + unidade), "Quanto você tem hoje", "Avisar quando chegar em", "Custo", "Preço de venda".
- Variações (tom, cor): "Variação" no grupo ou "Cadastrar outra variação deste produto". Ficam agrupadas por nome + marca.
- Baixa automática: no produto, "Serviço que usa este produto" + quanto gasta cada atendimento. Ao Concluir na Agenda, desconta sozinho e avisa "Estoque acabando".
- "Movimentar": Entrada (compra), Atendimentos (N × gasto, para quem não passou pela Agenda), Venda, Saída/perda, Contagem. Compra e venda vão para o Financeiro. Histórico com "Desfazer".
- Aviso de reposição: selo "repor", Início → "produto(s) para repor".

== Vitrine do link (#vitrine) == Pro
Abas "Galeria", "Avaliações", "Relâmpago" (#vitrine?aba=avaliacoes / relampago).
- Galeria: "Foto" → "Depois (resultado) *", "Antes (opcional)", "Legenda", "Serviço" (mostra botão Agendar). Aparece em "Nossos trabalhos". Botões: primeira da lista, editar, apagar.
- Avaliações: olho = mostrar/ocultar no link; "Seu link de avaliação do Google"; "Mostrar nota e comentários no meu link" → "Salvar".
- Pedir avaliação: ao concluir aceite o convite, ou no atendimento concluído "Pedir avaliação". A cliente avalia pelo link do WhatsApp, sem login.
- Horário relâmpago: escolha o dia (até 7 dias), "Serviço", "Desconto" ("Sem desconto" = só avisa que vagou, ou 10–50%), toque nos "Horários livres" → "Criar relâmpago" → "Divulgar" ("Copiar texto", "Enviar no WhatsApp", "Compartilhar"). Aparece no topo do link até alguém pegar. X tira do ar.

== Vendas online (#vendas) == Pro · precisa da chave Pix
- Aba "Vale-presente": "Mostrar "Vale-presente" no meu link", "Valores" (vírgula), "Validade" (3 meses, 6 meses, 1 ano), "Salvar". Vendidos: "Recebi o Pix" (confirma e abre WhatsApp com o vale), "Mandar o vale", "Chamar", "Cancelar". Para usar: na conclusão, digite o código.
- Aba "Clube de assinatura": "Mostrar o clube no meu link"; "Plano" → "Nome *", "Descrição", "O que ela ganha por mês" (qtd + serviço, "Outro serviço"), "Preço por mês *", "Plano aberto para novas assinantes". Assinantes: "Recebi a mensalidade" (+1 mês), "Cobrar" (perto do vencimento), "Cancelar". Na conclusão: "Usar crédito do clube".

== Cabelo (#cabelo) == Pro + área cabelo (liberada pela DuoTech)
- "Precisa marcar o retorno": química concluída sem retorno ("Marcar", WhatsApp com cuidados, X = não precisa). "Retornos marcados" ("Lembrar"). "Fórmulas e histórico" (buscar cliente, anotar ficha técnica).
- Ao concluir uma química com retorno, abre o retorno: Dia, Horário, "Mandar os cuidados e a data no WhatsApp" → "Marcar retorno".

== Personalizar (#aparencia) == Pro · Mais → Personalizar
- "Logo do studio" e "Sua foto" ("Enviar"/"Trocar", lixeira). Sua foto abre "Enquadrar sua foto".
- Enquadrar foto (serviço e sua foto): arraste para posicionar, pinça/barra para zoom, girar, voltar ao início → "Usar esta foto".
- "Cores": paletas, "Usar as cores da logo", "Cor principal", "Cor de detalhe" → "Salvar cores".
- "Estilo do link" (tema Clássico, Luxo ou Rosa delicado), "Sobre mim" e "Destaques" (até 3) → "Salvar estilo". Prévia "Como a cliente vê".

== Avisos no celular (#avisos) == Essencial
- "Ligar avisos": o aparelho toca a cada agendamento, remarcação ou cancelamento pelo link, mesmo com o app fechado. Depois: "Mandar aviso de teste", "Desligar".
- Ligue em cada aparelho/navegador que usar. iPhone: Compartilhar → "Adicionar à Tela de Início" e abrir pelo ícone (iOS 16.4+).
- "Não está tocando?" → "Verificar" confere cada passo. "Sons com o painel aberto": testar Novo agendamento, Remarcação, Cancelamento.

== WhatsApp (#whatsapp) == Mais → WhatsApp
Abas: "Para enviar hoje", "Modelos", "Automático" (Diamante), "Assistente IA" (Diamante).
- 1 toque (Essencial): "Para enviar hoje" lista confirmação, lembrete de véspera, pós-atendimento, aniversário (com vale, se ligado), hora de voltar. Edite o texto no balão → "Enviar" (abre o WhatsApp, aperte a setinha) ou "Pular".
- "Modelos": edite os textos (variáveis como {nome}, {servico}, {hora}, {link}). "Voltar ao padrão", "Salvar modelos".
- Automático (Diamante): "Conectar meu WhatsApp" → no celular: Aparelhos conectados → Conectar aparelho → leia o QR. Depois "Envio automático ligado", "Mandar teste", "Desconectar". Envia entre 8h e 20h. "Últimos envios automáticos".
- Assistente IA no WhatsApp (Diamante): "Assistente ligada", "Quando responder", "O que ela precisa saber" → "Salvar". Responde e manda o link; não marca sozinha; fica 3h quieta se você responder. "Testar como cliente".

== Assistente IA (#assistente) == Diamante
- Abas "Resumo do mês", "Legenda para post" ("Criar legenda"), "Responder cliente" ("Sugerir resposta"), "Ideia de promoção" ("Pedir ideias"). "Copiar", "Gerar outra"; limite diário.

== Minha assinatura (#assinatura) ==
- Mostra plano, situação e "Pago até".
- Mudar plano: "Mensal" ou "Anual · 2 meses grátis" → "Mudar para o [plano]". Para plano mais caro, a mudança começa quando o pagamento é confirmado.
- Pagar Pix: "Copiar código Pix" → pague no banco → "Já paguei" (fica "Pagamento em análise", acesso liberado) → mande o comprovante. Se houver "Gerar Pix de R$", confirma na hora (pode pedir CPF/CNPJ).
- Indique e ganhe (quando ativa): "Copiar link" ou "Mandar para uma amiga". Quando ela assinar e pagar a 1ª mensalidade, você ganha 1 mês.

== Minha conta (#perfil) == Mais → Conta, ou avatar
- Trocar senha: "Nova senha" e "Repita a nova senha" (mín. 8) → "Trocar senha".
- Instalar como app: Android (Chrome) menu ⋮ → "Instalar aplicativo"/"Adicionar à tela inicial"; iPhone (Safari) compartilhar → "Adicionar à Tela de Início".

== Configurações (#config) == Mais → Configurações
- "Dados do studio": Nome do studio, Seu nome (aparece para as clientes), WhatsApp do studio, Instagram, Cidade, Endereço, E-mail → "Salvar dados".
- "Link de agendamento": copiar/compartilhar. Para trocar o endereço do link, fale com a DuoTech.
- Pix: fica em Serviços e horários → Sinal e Pix.
- "Ver a agenda no Google Agenda": "Gerar meu link do Google Agenda" → copie → no computador, calendar.google.com → Outras agendas + → Do URL → Adicionar agenda. Só leitura. "Gerar um link novo" invalida o antigo.
- "Seus dados": "Baixar clientes" e "Baixar atendimentos" (planilha).

== O que a cliente vê no link (seusite/nome-do-studio) ==
- Escolhe serviço → dia ("Horários livres"; dia lotado: "Entrar na lista de espera"/"Pedir encaixe") → entra ou cria conta ("Primeira vez"/"Já tenho conta", WhatsApp + senha) → cupom, sinal, tolerância → "Confirmar agendamento".
- No fim: Pix do sinal ("Já paguei o sinal") e "Google Agenda"/"iPhone / outros" para salvar o horário.
- "Minha conta": "Remarcar", "Cancelar", histórico, pontos, clube, avaliar, "Trocar minha senha".

== Problemas comuns ==
- Link mostra "Agenda online pausada": "Link de agendamento ligado" está desligado (Serviços → Horários) ou a assinatura está pausada.
- Tela "Assinatura pendente": o teste grátis acabou ou a mensalidade venceu há mais de 5 dias. Só Minha assinatura e Minha conta abrem. Pague o Pix e toque em "Já paguei". Os dados ficam guardados.
- Horário/serviço não aparece no link: fora do horário de trabalho, antecedência mínima, limite de dias, bloqueio, ocupado, ou serviço com "Aparece no link" desligado/inativo.
- "Esse horário já está ocupado": ligue "Encaixe". Arrastar só funciona em horários Agendado/Confirmado.
- Lembrete não sai sozinho: o envio automático é do Diamante (ainda "em breve") e precisa do WhatsApp "Conectado" e de "Envio automático ligado" (8h–20h). Nos outros planos, envie pela aba "Para enviar hoje".
- Não consigo cobrar sinal: falta a chave Pix (Serviços → Sinal e Pix, plano Pro). Sinal obrigatório sem pagamento no prazo cancela e libera o horário.
- Celular não toca: os avisos valem por aparelho e navegador. Se passar a abrir o sistema por outro endereço/navegador ou limpar os dados do site, toque em "Ligar avisos" de novo. Use o Chrome sem economia de bateria; no iPhone, abra pela Tela de Início. Use "Verificar".
- Cliente não consegue remarcar/cancelar pelo link: está perto demais do horário. Ela precisa falar com você.
- Cliente esqueceu a senha do link: atendimento ou ficha → "Senha do link".
- Botão "Pedir avaliação" não aparece: precisa do Pro, atendimento concluído e cliente com WhatsApp.
- Vale-presente/clube não liga no link: cadastre o Pix antes. Para o clube, crie um plano.
- Menu "Cabelo" não aparece: a área cabelo é liberada pela DuoTech.
- Estoque não baixou: a baixa é só ao Concluir na Agenda, com o serviço ligado ao produto. Ficha técnica não mexe no estoque.
- Atendimento não entrou no Caixa: entra quando concluído com "Já recebi". Senão, fica em A receber.
- Importação: use CSV (não .xlsx); WhatsApp repetido é ignorado.
- Plano novo não mudou: plano mais caro só vale após o pagamento confirmado.
`;

// Fim do manual. A crase acima fecha o texto e o ";" fecha o comando.
// Daqui em diante não há mais nada: a função assistente/index.ts é quem
// decide como usar este texto (veja o "prompt de sistema" lá).
