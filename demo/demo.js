/* =====================================================================
 *  DuoTech Beauty — DEMONSTRAÇÃO  (/demo)
 *
 *  PARA QUE SERVE ESTE ARQUIVO
 *  ---------------------------
 *  O link /demo abre o PAINEL DE VERDADE (os mesmos arquivos de app/), mas
 *  sem banco de dados: este arquivo finge ser o Supabase.
 *
 *  - Ele é carregado ANTES de js/base.js, no lugar da biblioteca do Supabase.
 *    Quando o base.js chama window.supabase.createClient(...), recebe o nosso
 *    "banco de mentirinha" em vez do banco real.
 *  - Os dados de exemplo (studio, clientes, agenda, financeiro...) são
 *    GERADOS aqui, sempre em volta de HOJE: a agenda de hoje sempre tem gente.
 *    Todos os nomes e telefones são fictícios.
 *  - Tudo o que a pessoa faz (agendar, concluir, cadastrar) muda só a memória
 *    do navegador. Ao recarregar a página, volta tudo ao começo.
 *  - Nada vai para o banco real, nada manda WhatsApp, nada gasta IA.
 *
 *  Se uma tela nova usar uma função do banco (rpc) que este arquivo não
 *  conhece, ela recebe { ok: true } e a tela não quebra.
 * ===================================================================== */
(function () {
  'use strict';

  // ---------------------------------------------------------------
  // 1. Ferramentas
  // ---------------------------------------------------------------
  // números "aleatórios" sempre iguais (semente fixa): a demo fica igual para todo mundo
  let semente = 20261021;
  const rnd = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
  const sorteia = (l) => l[Math.floor(rnd() * l.length)];
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now());
  const pad = (n) => String(n).padStart(2, '0');
  const isoDia = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const HOJE = new Date(); HOJE.setHours(0, 0, 0, 0);
  const diaRel = (n) => { const d = new Date(HOJE); d.setDate(d.getDate() + n); return d; };
  const quando = (n, h, m) => { const d = diaRel(n); d.setHours(h, m || 0, 0, 0); return d; };
  const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

  const EID = 'demo-empresa-0001';
  const UID = 'demo-usuario-0001';
  const FOTO = (nome) => `https://xntnkgupfmcilqsnjewk.supabase.co/storage/v1/object/public/fotos/fe52aab4-c6fe-4c05-af30-b912594dd573/${nome}.webp`;

  // ---------------------------------------------------------------
  // 2. Os dados de exemplo (o "banco" da demonstração)
  // ---------------------------------------------------------------
  const T = {};   // T.tabela = lista de linhas

  T.planos = [
    { id: 'basico', nome: 'Essencial', ativo: true, ordem: 1, preco: 24.9, preco_anual: 249, recursos: { link: true, agenda: true, avisos: true, clientes: true, whatsapp: true } },
    { id: 'pro', nome: 'Pro', ativo: true, ordem: 2, preco: 49.9, preco_anual: 499, recursos: { link: true, clube: true, sinal: true, vales: true, agenda: true, avisos: true, cabelo: true, cupons: true, espera: true, vendas: true, estoque: true, pacotes: true, retorno: true, vitrine: true, anamnese: true, clientes: true, whatsapp: true, aparencia: true, fidelidade: true, financeiro: true, relatorios: true } },
    { id: 'diamante', nome: 'Diamante', ativo: true, ordem: 3, preco: 69.9, preco_anual: 699, recursos: { ia: true, link: true, clube: true, sinal: true, vales: true, agenda: true, avisos: true, cabelo: true, cupons: true, espera: true, vendas: true, estoque: true, pacotes: true, retorno: true, vitrine: true, anamnese: true, clientes: true, whatsapp: true, aparencia: true, fidelidade: true, financeiro: true, relatorios: true, whatsapp_auto: true, suporte_prioritario: true } },
  ];

  T.plataforma_config = [{ id: 1, whatsapp: '16992908583', pro_liberado: false, indicacao_ativa: false, asaas_ativo: false,
    lanc_ativo: false, lanc_preco: 39.9, lanc_preco_diamante: 49.9, lanc_meses: 3, lanc_vagas: 3, tolerancia_dias: 5, analise_dias: 3,
    pix_tipo: 'email', pix_chave: 'demonstracao@duotech', pix_nome: 'DuoTech Sistemas', pix_cidade: 'Ribeirao Preto', demo_slug: 'studio-fernanda-campos', site_url: location.origin }];

  T.empresas = [{
    id: EID, nome: 'Studio Fernanda Campos', slug: 'studio-fernanda-campos', profissional: 'Fernanda', cidade: 'Ribeirão Preto SP',
    fuso: 'America/Sao_Paulo', areas: ['cilios', 'sobrancelha'], plano_id: 'pro', situacao: 'ativa', pago_ate: isoDia(diaRel(20)),
    teste_ate: isoDia(diaRel(-30)), lancamento: false, link_ativo: true, foto_url: '/img/demo/fernanda-campos.webp', logo_url: null,
    whatsapp: '16999990000', instagram: 'studiofernandacampos', tema_link: 'rosa', cor_principal: '#B76E79', cor_destaque: '#C9A45C',
    horarios: { 1: [['09:00', '18:00']], 2: [['09:00', '18:00']], 3: [['09:00', '18:00']], 4: [['09:00', '18:00']], 5: [['09:00', '18:00']], 6: [['09:00', '13:00']] },
    intervalo_agenda: 15, antecedencia_min: 60, dias_abertos_link: 30, max_agendamentos_cliente: 3, tolerancia_atraso: 10,
    sinal_modo: 'opcional', sinal_percentual: 20, sinal_prazo_min: 60, sinal_regras: 'O sinal é descontado do valor do serviço. Em caso de falta ou cancelamento com menos de 24h, o sinal não é devolvido.', pix_tipo: 'email', pix_chave: 'pix@studiofernanda.com.br', pix_nome: 'Fernanda Campos', pix_cidade: 'Ribeirao Preto',
    meta_mensal: 6000, mensagens: {}, sobre_texto: 'Designer de sobrancelhas e lash designer há 6 anos. Atendimento com hora marcada, café e muito carinho 💖',
    sobre_selos: ['6 anos', 'Certificada'], avaliacoes_no_link: true, google_avaliacao_url: null, clube_ativo: true, pontos_ativo: true,
    pontos_por_real: 1, pontos_aniversario: 50, presente_ativo: true, presente_valores: [50, 100, 150, 200], presente_validade_dias: 180,
    vale_aniversario: { tipo: 'percentual', ativo: true, valor: 10, titulo: '10% de desconto no próximo atendimento', validade: 30 },
    ia_ativo: false, ia_modo: 'sempre', whatsapp_auto: false, criado_em: diaRel(-140).toISOString(), endereco: 'Rua das Flores, 120 · Centro',
  }];

  T.perfis = [{ id: UID, empresa_id: EID, tipo: 'admin', ativo: true, nome: 'Fernanda', email: 'demonstracao@duotech.com.br' }];

  const CUID_LASH = '• Não molhe os cílios nas primeiras 24 horas\n• Evite sauna, vapor e piscina por 48 horas\n• Não use rímel nem demaquilante oleoso\n• Penteie com a escovinha todos os dias\n• Manutenção a cada 15 a 21 dias';
  T.servicos = [
    ['s-design', 'Design de sobrancelha', 'sobrancelha', 50, 40, 25, 'servico-1790659143928', null],
    ['s-henna', 'Design com henna', 'sobrancelha', 65, 50, 25, 'servico-1790659085237', null],
    ['s-brow', 'Brow lamination', 'sobrancelha', 150, 60, 45, 'servico-1790659214084', null],
    ['s-fio', 'Extensão de cílios fio a fio', 'cilios', 150, 120, 20, 'servico-1790659260427', CUID_LASH],
    ['s-volume', 'Volume brasileiro', 'cilios', 130, 120, 20, 'servico-1790659322695', CUID_LASH],
    ['s-manut', 'Manutenção de cílios', 'cilios', 90, 80, 20, null, CUID_LASH],
    ['s-lift', 'Lash lifting', 'cilios', 120, 60, 45, 'servico-1790659370077', null],
    ['s-lip', 'Lip filler', 'sobrancelha', 95, 45, null, 'servico-1790659467581', null],
  ].map(([id, nome, categoria, preco, duracao_min, dias_retorno, foto, cuidados], i) => ({
    id, empresa_id: EID, nome, categoria, preco, duracao_min, dias_retorno, foto_url: foto ? FOTO(foto) : null, cuidados, ordem: i,
    ativo: true, aparece_no_link: true, descricao: null, sinal_valor: null, retorno_horas: null, retorno_min: null, retorno_nome: null,
    promo_ate: id === 's-lift' ? isoDia(diaRel(9)) : null, promo_titulo: id === 's-lift' ? 'Promoção da semana' : null, promo_preco_de: id === 's-lift' ? 150 : null,
    criado_em: diaRel(-140).toISOString(),
  }));
  const SV = Object.fromEntries(T.servicos.map(s => [s.id, s]));

  const NOMES = ['Ana Beatriz Souza', 'Bianca Leal', 'Camila Rocha', 'Carolina Souza', 'Cintia Barros', 'Cristina Andrade', 'Daniela Moura',
    'Débora Fernandes', 'Eduarda Lima', 'Elisa Martins', 'Fernanda Almeida', 'Gabriela Nunes', 'Giovanna Prado', 'Helena Duarte',
    'Isabela Costa', 'Jéssica Ribeiro', 'Juliana Teixeira', 'Karen Melo', 'Larissa Pires', 'Laura Mendes', 'Letícia Araújo',
    'Luana Bastos', 'Mariana Lopes', 'Marina Freitas', 'Michele Xavier', 'Natália Cardoso', 'Nicole Pires', 'Paula Vieira',
    'Priscila Tavares', 'Rafaela Gomes', 'Renata Campos', 'Sabrina Dias', 'Tatiane Moreira', 'Thaís Oliveira', 'Vanessa Rezende',
    'Vitória Lacerda', 'Yasmin Correia', 'Aline Batista', 'Bruna Castro', 'Clara Monteiro', 'Patrícia Sales', 'Raquel Fontes'];
  T.clientes = NOMES.map((nome, i) => {
    const nasc = new Date(1980 + (i * 7) % 22, (i * 5) % 12, 1 + (i * 11) % 27);
    if (i === 3) { nasc.setMonth(HOJE.getMonth()); nasc.setDate(HOJE.getDate()); }   // uma aniversariante hoje 🎂
    return { id: 'c-' + i, empresa_id: EID, nome, whatsapp: '1699' + String(1000000 + i * 7919).slice(-7), email: null,
      nascimento: i % 3 === 2 ? null : isoDia(nasc), observacoes: i % 6 === 0 ? 'Prefere horário de manhã. Gosta de café sem açúcar.' : null,
      alergias: i % 9 === 4 ? 'Sensível a cola de secagem rápida' : null, origem: i % 3 === 0 ? 'link' : 'balcao',
      criado_em: diaRel(-130 + i * 2).toISOString(), retorno_avisado_em: null, senha_hash: null };
  });

  // ---- agenda: ~4 meses para trás e 2 semanas para frente ----
  T.agendamentos = []; T.financeiro = []; T.avaliacoes = [];
  const FORMAS = ['pix', 'pix', 'pix', 'cartao_credito', 'cartao_debito', 'dinheiro'];
  const COMENT = ['Amei o resultado, ficou super natural! 💖', 'Atendimento impecável, voltarei sempre.', 'Melhor design que já fiz.',
    'Os cílios duraram muito, recomendo!', 'Ambiente lindo e muito cheiroso.', 'A Fernanda é super cuidadosa.', 'Pontual e caprichosa.', null, null];
  const MAPS = ['8 · 9 · 10 · 11 · 12 · 11 · 10', '9 · 10 · 11 · 12 · 12 · 11', '8 · 10 · 12 · 12 · 11 · 9'];
  const novoAg = (dia, h, m, sv, cli, extra) => {
    const ini = quando(dia, h, m), fim = new Date(ini.getTime() + sv.duracao_min * 60000);
    const passado = fim < new Date();
    let status = passado ? 'concluido' : (rnd() < 0.55 ? 'confirmado' : 'agendado');
    if (passado && dia < 0) { const r = rnd(); if (r < 0.04) status = 'faltou'; else if (r < 0.09) status = 'cancelado'; }
    const a = Object.assign({ id: uuid(), empresa_id: EID, cliente_id: cli.id, servico_id: sv.id, servico_nome: sv.nome, inicio: ini.toISOString(), fim: fim.toISOString(),
      preco: sv.preco, desconto: 0, status, origem: rnd() < 0.45 ? 'link' : 'balcao', forma_pagamento: status === 'concluido' ? sorteia(FORMAS) : null,
      pago: status === 'concluido', sinal_valor: null, sinal_pago: false, pacote_id: null, observacoes: null, criado_em: new Date(ini.getTime() - 5 * 86400000).toISOString(),
      encaixe: false, grupo_id: null, ficha: null, ficha_tecnica: null, avaliar_token: Math.random().toString(16).slice(2, 20), serie_id: null, retorno_de: null }, extra || {});
    if (a.status === 'concluido' && sv.categoria === 'cilios' && rnd() < 0.7) {
      const mp = sorteia(MAPS);
      a.ficha = { tipo: 'cilios', tecnicas: [sv.id === 's-volume' ? 'Volume brasileiro' : sv.id === 's-lift' ? 'Lash lifting' : 'Fio a fio'], efeitos: [sorteia(['Natural', 'Gatinho', 'Boneca'])],
        curvaturas: [sorteia(['C', 'CC', 'D'])], espessuras: [sorteia(['0.07', '0.10', '0.15'])], produtos: [{ nome: 'Cola Elite Lash', qtd: '2', un: 'gotas' }], formula: mp, pausa: '', obs: '' };
      a.ficha_tecnica = 'Mapping: ' + mp;
    }
    if (a.status === 'concluido' && sv.id === 's-henna' && rnd() < 0.7) {
      a.ficha = { tipo: 'sobrancelha', tecnicas: ['Design com henna'], formatos: ['Natural'], produtos: [{ nome: 'Henna castanho médio', qtd: '1', un: 'g' }],
        formula: 'Henna castanho médio + 1 gota de preto', pausa: '15 min', obs: '' };
      a.ficha_tecnica = 'Cor: Henna castanho médio + 1 gota de preto';
    }
    T.agendamentos.push(a);
    if (a.status === 'concluido') {
      T.financeiro.push({ id: uuid(), empresa_id: EID, tipo: 'entrada', categoria: 'Atendimento', descricao: sv.nome, valor: a.preco - a.desconto, forma: a.forma_pagamento,
        data: isoDia(ini), vencimento: null, pago: true, agendamento_id: a.id, criado_em: fim.toISOString() });
      if (dia > -60 && rnd() < 0.12) {
        const nota = rnd() < 0.85 ? 5 : 4;
        T.avaliacoes.push({ id: uuid(), empresa_id: EID, agendamento_id: a.id, cliente_id: cli.id, nome: cli.nome, servico: sv.nome, nota,
          comentario: sorteia(COMENT), publica: true, criado_em: new Date(fim.getTime() + 3 * 3600000).toISOString() });
      }
    }
    return a;
  };
  // cada dia de trabalho é preenchido em sequência, sem horários encavalados
  for (let d = -120; d <= 14; d++) {
    const dow = diaRel(d).getDay();
    if (dow === 0) continue;                                         // domingo fechado
    const fecha = dow === 6 ? 13 * 60 : 18 * 60;
    let min = d === 0 ? 10 * 60 : 9 * 60;                            // hoje começa 10h (às 9h tem o encaixe)
    const lotacao = d > 7 ? 0.45 : 0.75;                             // semanas futuras ainda com vagas
    while (min < fecha) {
      if (d === 0 && min >= 15 * 60 + 30 && min < 18 * 60) { min = 18 * 60; continue; }   // hoje 16h: cliente com 2 serviços
      if (rnd() > lotacao) { min += 30; continue; }
      const cabem = T.servicos.filter(sv => min + sv.duracao_min <= fecha);
      if (!cabem.length) break;
      const sv = sorteia(cabem);
      novoAg(d, Math.floor(min / 60), min % 60, sv, sorteia(T.clientes));
      min += sv.duracao_min + sorteia([0, 10, 20, 30]);
      min = Math.ceil(min / 10) * 10;
    }
  }
  // hoje: encaixe de mãe e filha e uma cliente com dois serviços seguidos (o mesmo grupo)
  novoAg(0, 9, 0, SV['s-design'], T.clientes[5], { observacoes: 'Vem com a filha', status: quando(0, 9, 40) < new Date() ? 'concluido' : 'confirmado' });
  novoAg(0, 9, 0, SV['s-design'], T.clientes[10], { encaixe: true, observacoes: 'Encaixe: filha da cliente das 9h', status: quando(0, 9, 40) < new Date() ? 'concluido' : 'confirmado' });
  const grupo = uuid();
  novoAg(0, 16, 0, SV['s-henna'], T.clientes[12], { grupo_id: grupo, status: 'confirmado', pago: false, forma_pagamento: null });
  novoAg(0, 16, 50, SV['s-lift'], T.clientes[12], { grupo_id: grupo, status: 'confirmado', pago: false, forma_pagamento: null });
  T.agendamentos.sort((a, b) => a.inicio.localeCompare(b.inicio));

  // despesas de cada mês (pagas no passado, a pagar no futuro)
  for (let k = -4; k <= 0; k++) {
    const m = new Date(HOJE.getFullYear(), HOJE.getMonth() + k, 1);
    [[5, 'Aluguel', 'Aluguel do studio', 900], [8, 'Material', 'Fornecedor: fios, cola e descartáveis', 380], [10, 'Marketing', 'Anúncio no Instagram', 150],
      [12, 'Internet/Telefone', 'Internet fibra', 110], [20, 'Impostos', 'Imposto mensal (DAS)', 75], [22, 'Energia/Água', 'Conta de energia', 185]].forEach(([dia, categoria, descricao, valor]) => {
      const dt = new Date(m.getFullYear(), m.getMonth(), dia);
      T.financeiro.push({ id: uuid(), empresa_id: EID, tipo: 'saida', categoria, descricao, valor, forma: 'pix', data: isoDia(dt), vencimento: isoDia(dt),
        pago: dt <= HOJE, agendamento_id: null, criado_em: dt.toISOString() });
    });
  }
  T.financeiro.push({ id: uuid(), empresa_id: EID, tipo: 'entrada', categoria: 'Venda de produto', descricao: 'Sérum de crescimento de cílios (1)', valor: 79.9,
    forma: 'pix', data: isoDia(diaRel(-2)), pago: true, criado_em: diaRel(-2).toISOString() });

  // ---- estoque ----
  T.produtos = [
    ['p-cola', 'Cola para extensão de cílios', 'Cílios', 'ml', 3.2, 2, 85, null, 5, 'frasco', 'Elite Lash'],
    ['p-henna', 'Henna castanho médio', 'Sobrancelha', 'g', 22, 4, 28, null, 15, 'pote', 'Makiaj'],
    ['p-fios', 'Fios de cílios mix (bandeja)', 'Cílios', 'cx', 6, 3, 38, null, null, null, null],
    ['p-serum', 'Sérum de crescimento de cílios', 'Para vender', 'un', 4, 2, 35, 79.9, null, null, null],
    ['p-shampoo', 'Shampoo para extensão de cílios', 'Para vender', 'un', 2, 3, 22, 49.9, null, null, null],
    ['p-luvas', 'Luvas de procedimento (caixa)', 'Descartáveis', 'cx', 1, 2, 32, null, null, null, null],
    ['p-micro', 'Microbrush (pacote c/100)', 'Descartáveis', 'pct', 5, 2, 14, null, null, null, null],
    ['p-kitlift', 'Kit lash lifting', 'Cílios', 'un', 2, 1, 150, null, null, null, null],
  ].map(([id, nome, categoria, unidade, saldo, minimo, custo, preco_venda, embalagem, embalagem_nome, marca]) => ({
    id, empresa_id: EID, nome, categoria, unidade, saldo, minimo, custo, preco_venda, embalagem, embalagem_nome, marca, variacao: null, codigo: null, ativo: true, criado_em: diaRel(-100).toISOString() }));
  T.servico_produtos = [{ empresa_id: EID, servico_id: 's-fio', produto_id: 'p-cola', qtd: 0.3 }, { empresa_id: EID, servico_id: 's-volume', produto_id: 'p-cola', qtd: 0.3 },
    { empresa_id: EID, servico_id: 's-manut', produto_id: 'p-cola', qtd: 0.2 }, { empresa_id: EID, servico_id: 's-henna', produto_id: 'p-henna', qtd: 1 },
    { empresa_id: EID, servico_id: 's-lift', produto_id: 'p-kitlift', qtd: 0.1 }];
  T.estoque_mov = [{ id: uuid(), empresa_id: EID, produto_id: 'p-henna', tipo: 'entrada', qtd: 30, valor: 56, obs: '2 potes', criado_em: diaRel(-20).toISOString() }];

  // ---- vitrine, vendas, fidelidade, pacotes ----
  T.galeria = T.servicos.filter(s => s.foto_url).map((s, i) => ({ id: 'g-' + i, empresa_id: EID, servico_id: s.id, ordem: i, legenda: 'Resultado de ' + s.nome.toLowerCase(),
    foto_url: s.foto_url, antes_url: null, criado_em: diaRel(-20).toISOString() }));
  T.relampago = [{ id: 'r-1', empresa_id: EID, servico_id: 's-design', inicio: quando(1, 14, 30).toISOString(), desconto_pct: 0, ativo: true, agendamento_id: null, criado_em: new Date().toISOString() }];
  T.cupons = [{ id: 'cp-1', empresa_id: EID, codigo: 'PRIMEIRAVEZ', tipo: 'pct', valor: 10, servico_id: null, validade: null, limite_usos: null, usos: 6, so_primeira: true, ativo: true, criado_em: diaRel(-60).toISOString() }];
  T.recompensas = [{ id: 'rc-1', empresa_id: EID, nome: 'Design de sobrancelha grátis', descricao: null, pontos: 300, ativo: true, ordem: 0, criado_em: diaRel(-90).toISOString() }];
  T.pontos_mov = T.clientes.slice(0, 18).map((c, i) => ({ id: uuid(), empresa_id: EID, cliente_id: c.id, pontos: 60 + i * 17, tipo: 'ganho', descricao: 'Atendimentos', criado_em: diaRel(-i).toISOString() }));
  T.clube_planos = [{ id: 'cl-1', empresa_id: EID, nome: 'Sobrancelha todo mês', descricao: 'Design com henna 1x por mês', preco: 55, ativo: true, ordem: 0, itens: [{ qtd: 1, servico_id: 's-henna' }], criado_em: diaRel(-90).toISOString() }];
  T.clube_assinaturas = [0, 1, 2].map(i => ({ id: 'ca-' + i, empresa_id: EID, cliente_id: T.clientes[i + 20].id, plano_id: 'cl-1', status: 'ativa', valido_ate: isoDia(diaRel(10 + i * 5)), informado_em: null, criado_em: diaRel(-40).toISOString() }));
  T.pacote_modelos = [{ id: 'pm-1', empresa_id: EID, nome: 'Pacote de manutenção', servico_id: 's-manut', sessoes: 4, intervalo_dias: 15, duracao_min: 80, pagamento: 'inicio',
    variacoes: [{ nome: '', valor: 320 }], ativo: true, ordem: 0, criado_em: diaRel(-80).toISOString() }];
  T.pacotes = [{ id: 'pk-1', empresa_id: EID, cliente_id: T.clientes[8].id, servico_id: 's-manut', descricao: '4 sessões de Manutenção de cílios', sessoes_total: 4, sessoes_usadas: 2,
    valor: 320, forma_pagamento: 'pix', validade: isoDia(diaRel(60)), ativo: true, modelo_id: 'pm-1', pagamento: 'inicio', intervalo_dias: 15, criado_em: diaRel(-30).toISOString() }];
  T.vales = [{ id: 'v-1', empresa_id: EID, cliente_id: T.clientes[3].id, codigo: 'NIVER10', titulo: '10% de desconto no próximo atendimento', tipo: 'percentual', valor: 10,
    validade: isoDia(diaRel(30)), status: 'ativo', motivo: 'aniversario', criado_em: new Date().toISOString() }];
  T.presentes = [{ id: 'pr-1', empresa_id: EID, codigo: 'DEMO7K', tipo: 'valor', valor: 100, de_nome: 'Marcos', para_nome: 'Júlia', mensagem: 'Feliz aniversário, meu amor!',
    status: 'pago', validade: isoDia(diaRel(170)), criado_em: diaRel(-5).toISOString(), pago_em: diaRel(-5).toISOString() }];
  T.lista_espera = [{ id: 'le-1', empresa_id: EID, cliente_id: T.clientes[30].id, servico_id: 's-fio', servico_nome: 'Extensão de cílios fio a fio', data_desejada: isoDia(diaRel(1)),
    periodo: 'tarde', status: 'aguardando', criado_em: diaRel(-1).toISOString() }];
  T.bloqueios = [{ id: 'b-1', empresa_id: EID, inicio: quando(2, 12, 0).toISOString(), fim: quando(2, 13, 0).toISOString(), motivo: 'Almoço com a família', criado_em: diaRel(-1).toISOString() }];
  T.anamneses = [{ id: 'an-1', empresa_id: EID, cliente_id: T.clientes[0].id, modelo: 'cilios', respostas: { alergia: 'Não', gestante: 'Não', lentes: 'Não' }, assinado_em: diaRel(-30).toISOString(), criado_em: diaRel(-30).toISOString() }];
  T.faturas = [-1, -2].map(k => ({ id: 'f' + k, empresa_id: EID, valor: 49.9, vencimento: isoDia(diaRel(k * 30 + 20)), forma: 'pix', status: 'paga', pago_em: diaRel(k * 30 + 20).toISOString(), criado_em: diaRel(k * 30 + 18).toISOString(), ciclo: 'mensal', plano_id: 'pro', lancamento: false }));
  ['whatsapp_log', 'ia_pausas', 'ia_conversas', 'fotos', 'push_inscricoes', 'leads'].forEach(t => { T[t] = []; });

  // ---------------------------------------------------------------
  // 3. O banco de mentirinha: imita o jeito de consultar do Supabase
  //    sb.from('tabela').select(...).eq(...).order(...)
  // ---------------------------------------------------------------
  const ehData = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v);
  const comoData = (v) => (v.length === 10 ? new Date(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10)) : new Date(v));
  function compara(a, b) {
    if (a == null || b == null) return NaN;
    if (typeof a === 'number' || typeof b === 'number') return Number(a) - Number(b);
    if (ehData(a) && ehData(b)) return (a.length === 10 && b.length === 10) ? a.localeCompare(b) : comoData(a) - comoData(b);
    if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b) ? 0 : 1;
    return String(a).localeCompare(String(b));
  }
  const igual = (a, v) => (v === null ? a == null : a != null && (compara(a, v) === 0 || String(a) === String(v)));
  const lista = (s) => String(s).replace(/^\(|\)$/g, '').split(',').map(x => x.trim().replace(/^"|"$/g, ''));
  const curinga = (pat, ci) => new RegExp('^' + String(pat).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', ci ? 'i' : '');
  function teste(op, a, v) {
    switch (op) {
      case 'eq': return igual(a, v);
      case 'neq': return !igual(a, v);
      case 'gt': return compara(a, v) > 0;
      case 'gte': return compara(a, v) >= 0;
      case 'lt': return compara(a, v) < 0;
      case 'lte': return compara(a, v) <= 0;
      case 'is': return v === null || v === 'null' ? a == null : String(a) === String(v);
      case 'in': return (Array.isArray(v) ? v : lista(v)).some(x => igual(a, x));
      case 'like': return a != null && curinga(v, false).test(String(a));
      case 'ilike': return a != null && curinga(v, true).test(String(a));
      case 'contains': return Array.isArray(a) && (Array.isArray(v) ? v : lista(v)).every(x => a.includes(x));
      default: return true;
    }
  }
  const valor = (r, col) => (col.includes('.') ? undefined : r[col]);
  // "a.eq.x,b.not.is.null" → função que testa uma linha
  function ou(expr) {
    const partes = []; let prof = 0, atual = '';
    for (const ch of expr) { if (ch === '(') prof++; if (ch === ')') prof--; if (ch === ',' && !prof) { partes.push(atual); atual = ''; } else atual += ch; }
    if (atual) partes.push(atual);
    const conds = partes.map(p => { const m = p.match(/^([^.]+)\.(not\.)?(\w+)\.(.*)$/); return m && { col: m[1], neg: !!m[2], op: m[3], v: m[4] === 'null' ? null : m[4] }; }).filter(Boolean);
    return (r) => conds.some(c => c.neg !== teste(c.op, valor(r, c.col), c.v));
  }

  // select('*, clientes(nome, whatsapp)') → { todas: true, cols: [...], embeds: [{ nome, sub }] }
  function lerSelect(s) {
    const partes = []; let prof = 0, atual = '';
    for (const ch of String(s || '*')) { if (ch === '(') prof++; if (ch === ')') prof--; if (ch === ',' && !prof) { partes.push(atual.trim()); atual = ''; } else atual += ch; }
    if (atual.trim()) partes.push(atual.trim());
    const r = { todas: false, cols: [], embeds: [] };
    partes.forEach(p => {
      const m = p.match(/^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/s);
      if (m) r.embeds.push({ apelido: m[1] || m[2], nome: m[2], sub: m[3] });
      else if (p === '*') r.todas = true;
      else r.cols.push(p.replace(/^\w+:/, ''));
    });
    return r;
  }
  const singular = (t) => (t.endsWith('s') ? t.slice(0, -1) : t);
  function projeta(tabela, linha, sel) {
    const p = typeof sel === 'string' ? lerSelect(sel) : sel;
    const out = p.todas || (!p.cols.length && !p.embeds.length) ? clone(linha) : Object.fromEntries(p.cols.map(c => [c, clone(linha[c])]));
    p.embeds.forEach(e => {
      const filhos = T[e.nome] || [];
      const fk = singular(e.nome) + '_id';
      if (fk in linha) {                                   // muitos-para-um: agendamento → cliente
        const alvo = filhos.find(x => x.id === linha[fk]);
        out[e.apelido] = alvo ? projeta(e.nome, alvo, e.sub) : null;
      } else {                                             // um-para-muitos: pacote → financeiro
        const volta = singular(tabela) + '_id';
        out[e.apelido] = filhos.filter(x => x[volta] === linha.id).map(x => projeta(e.nome, x, e.sub));
      }
    });
    return out;
  }

  // o aviso "nada é salvo" aparece na 1ª mudança feita pela pessoa (não nas leituras do começo)
  let avisou = false;
  const abriuEm = Date.now();
  function avisoDemo() {
    if (avisou || Date.now() - abriuEm < 4000) return; avisou = true;
    setTimeout(() => { try { window.DB && window.DB.toast('Demonstração: funciona na sua tela, mas nada é salvo de verdade 😉', 'info'); } catch (e) {} }, 400);
  }

  // regras que o banco real faz sozinho (gatilhos), copiadas de forma simples
  function gatilhos(tabela, antes, depois) {
    if (tabela === 'agendamentos' && depois && depois.status === 'concluido' && (!antes || antes.status !== 'concluido')) {
      if (depois.pago && !T.financeiro.some(f => f.agendamento_id === depois.id)) {
        T.financeiro.push({ id: uuid(), empresa_id: EID, tipo: 'entrada', categoria: 'Atendimento', descricao: depois.servico_nome, valor: Number(depois.preco || 0) - Number(depois.desconto || 0),
          forma: depois.forma_pagamento, data: isoDia(new Date()), pago: true, agendamento_id: depois.id, criado_em: new Date().toISOString() });
      }
      T.servico_produtos.filter(sp => sp.servico_id === depois.servico_id).forEach(sp => {
        const p = T.produtos.find(x => x.id === sp.produto_id); if (p) p.saldo = Math.round((Number(p.saldo) - Number(sp.qtd)) * 100) / 100;
      });
    }
    if (tabela === 'estoque_mov' && depois && !antes) {
      const p = T.produtos.find(x => x.id === depois.produto_id);
      if (p) {
        const q = Number(depois.qtd || 0), s = Number(p.saldo || 0);
        p.saldo = Math.round((depois.tipo === 'entrada' ? s + q : depois.tipo === 'ajuste' ? q : s - q) * 100) / 100;
      }
    }
  }
  const PADRAO = {
    agendamentos: () => ({ status: 'agendado', origem: 'balcao', desconto: 0, pago: false, sinal_pago: false, encaixe: false, avaliar_token: Math.random().toString(16).slice(2, 20), atualizado_em: new Date().toISOString() }),
    clientes: () => ({ origem: 'balcao', tentativas: 0 }),
    financeiro: () => ({ categoria: 'Atendimento', pago: true, data: isoDia(new Date()) }),
    produtos: () => ({ saldo: 0, minimo: 0, ativo: true, unidade: 'un' }),
    servicos: () => ({ ativo: true, aparece_no_link: true }),
  };

  class Consulta {
    constructor(tabela) { this.t = tabela; this.op = 'select'; this.sel = '*'; this.opts = {}; this.f = []; this.ord = []; this.lim = null; this.rng = null; this.um = null; this.devolve = false; this.dados = null; }
    select(cols, opts) { if (this.op === 'select') { this.sel = cols || '*'; this.opts = opts || {}; } else { this.devolve = true; this.sel = cols || '*'; } return this; }
    insert(d) { this.op = 'insert'; this.dados = d; return this; }
    upsert(d) { this.op = 'upsert'; this.dados = d; return this; }
    update(d) { this.op = 'update'; this.dados = d; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(c, v) { this.f.push(r => teste('eq', valor(r, c), v)); return this; }
    neq(c, v) { this.f.push(r => teste('neq', valor(r, c), v)); return this; }
    gt(c, v) { this.f.push(r => teste('gt', valor(r, c), v)); return this; }
    gte(c, v) { this.f.push(r => teste('gte', valor(r, c), v)); return this; }
    lt(c, v) { this.f.push(r => teste('lt', valor(r, c), v)); return this; }
    lte(c, v) { this.f.push(r => teste('lte', valor(r, c), v)); return this; }
    is(c, v) { this.f.push(r => teste('is', valor(r, c), v)); return this; }
    in(c, v) { this.f.push(r => teste('in', valor(r, c), v)); return this; }
    like(c, v) { this.f.push(r => teste('like', valor(r, c), v)); return this; }
    ilike(c, v) { this.f.push(r => teste('ilike', valor(r, c), v)); return this; }
    contains(c, v) { this.f.push(r => teste('contains', valor(r, c), v)); return this; }
    match(o) { Object.entries(o || {}).forEach(([c, v]) => this.eq(c, v)); return this; }
    not(c, op, v) { this.f.push(r => !teste(op, valor(r, c), v)); return this; }
    filter(c, op, v) { const neg = op.startsWith('not.'); const o = neg ? op.slice(4) : op; this.f.push(r => neg !== teste(o, valor(r, c), v)); return this; }
    or(expr) { this.f.push(ou(expr)); return this; }
    order(c, o) { this.ord.push([c, !(o && o.ascending === false)]); return this; }
    limit(n) { this.lim = n; return this; }
    range(a, b) { this.rng = [a, b]; return this; }
    single() { this.um = 'single'; return this; }
    maybeSingle() { this.um = 'maybe'; return this; }
    abortSignal() { return this; }
    returns() { return this; }
    then(ok, erro) { return Promise.resolve().then(() => this.roda()).then(ok, erro); }
    roda() {
      const tab = T[this.t] || (T[this.t] = []);
      const passa = (r) => this.f.every(fn => fn(r));
      let linhas;
      if (this.op === 'insert' || this.op === 'upsert') {
        avisoDemo();
        const novos = (Array.isArray(this.dados) ? this.dados : [this.dados]).map(d => {
          const existente = this.op === 'upsert' && d.id && tab.find(x => x.id === d.id);
          if (existente) { const antes = clone(existente); Object.assign(existente, clone(d)); gatilhos(this.t, antes, existente); return existente; }
          const r = Object.assign({ id: uuid(), empresa_id: EID, criado_em: new Date().toISOString() }, (PADRAO[this.t] || (() => ({})))(), clone(d));
          tab.push(r); gatilhos(this.t, null, r); return r;
        });
        linhas = novos;
      } else if (this.op === 'update') {
        avisoDemo();
        linhas = tab.filter(passa);
        linhas.forEach(r => { const antes = clone(r); Object.assign(r, clone(this.dados)); gatilhos(this.t, antes, r); });
      } else if (this.op === 'delete') {
        avisoDemo();
        linhas = tab.filter(passa);
        T[this.t] = tab.filter(r => !linhas.includes(r));
      } else {
        linhas = tab.filter(passa);
      }
      if (this.op !== 'select' && !this.devolve) return { data: null, error: null };
      linhas = linhas.slice();
      this.ord.slice().reverse().forEach(([c, asc]) => {
        linhas.sort((a, b) => { const x = a[c], y = b[c]; if (x == null && y == null) return 0; if (x == null) return asc ? 1 : -1; if (y == null) return asc ? -1 : 1; const d = compara(x, y); return asc ? d : -d; });
      });
      const total = linhas.length;
      if (this.rng) linhas = linhas.slice(this.rng[0], this.rng[1] + 1);
      if (this.lim != null) linhas = linhas.slice(0, this.lim);
      const out = linhas.map(r => projeta(this.t, r, this.sel));
      if (this.opts.head) return { data: null, count: total, error: null };
      if (this.um === 'single') return out.length === 1 ? { data: out[0], error: null } : { data: null, error: { message: 'Registro não encontrado', code: 'PGRST116' } };
      if (this.um === 'maybe') return { data: out[0] || null, error: null };
      return { data: out, count: this.opts.count ? total : null, error: null };
    }
  }

  // ---------------------------------------------------------------
  // 4. Funções do banco (rpc) que as telas usam, refeitas em JavaScript
  // ---------------------------------------------------------------
  const ag = () => T.agendamentos;
  const diaDe = (iso) => isoDia(new Date(iso));
  const somaFin = (f) => T.financeiro.filter(f).reduce((t, x) => t + Number(x.valor || 0), 0);
  const cli = (id) => T.clientes.find(c => c.id === id);
  function numeros(de, ate) {
    const noPer = (a) => diaDe(a.inicio) >= de && diaDe(a.inicio) <= ate;
    return {
      faturamento: somaFin(f => f.tipo === 'entrada' && f.pago && f.data >= de && f.data <= ate),
      despesas: somaFin(f => f.tipo === 'saida' && f.pago && f.data >= de && f.data <= ate),
      atendimentos: ag().filter(a => a.status === 'concluido' && noPer(a)).length,
      faltas: ag().filter(a => a.status === 'faltou' && noPer(a)).length,
      cancelados: ag().filter(a => a.status === 'cancelado' && noPer(a)).length,
      novas: T.clientes.filter(c => diaDe(c.criado_em) >= de && diaDe(c.criado_em) <= ate).length,
      atendidas: new Set(ag().filter(a => a.status === 'concluido' && noPer(a)).map(a => a.cliente_id)).size,
    };
  }
  const agrupa = (l, chave, val) => { const m = {}; l.forEach(x => { const k = chave(x); m[k] = m[k] || { n: 0, v: 0, x }; m[k].n++; m[k].v += val(x); }); return Object.entries(m); };
  const RPC = {
    resumo_inicio() {
      const hoje = isoDia(new Date()), mes = hoje.slice(0, 7), agora = new Date().toISOString();
      return {
        agendamentos_hoje: ag().filter(a => diaDe(a.inicio) === hoje && !['cancelado', 'faltou'].includes(a.status)).length,
        concluidos_hoje: ag().filter(a => diaDe(a.inicio) === hoje && a.status === 'concluido').length,
        faturamento_hoje: somaFin(f => f.tipo === 'entrada' && f.pago && f.data === hoje),
        faturamento_mes: somaFin(f => f.tipo === 'entrada' && f.pago && f.data.slice(0, 7) === mes),
        despesas_mes: somaFin(f => f.tipo === 'saida' && f.pago && f.data.slice(0, 7) === mes),
        clientes_total: T.clientes.length,
        aniversariantes: T.clientes.filter(c => c.nascimento && c.nascimento.slice(5) === hoje.slice(5)).map(c => ({ nome: c.nome, whatsapp: c.whatsapp })),
        proximos: ag().filter(a => a.fim >= agora && ['agendado', 'confirmado', 'em_atendimento'].includes(a.status)).slice(0, 8)
          .map(a => ({ id: a.id, inicio: a.inicio, fim: a.fim, servico: a.servico_nome, cliente: cli(a.cliente_id)?.nome, whatsapp: cli(a.cliente_id)?.whatsapp, status: a.status, preco: a.preco })),
        semana: Array.from({ length: 7 }, (_, i) => { const d = isoDia(diaRel(i - 6)); return { dia: d, valor: somaFin(f => f.tipo === 'entrada' && f.pago && f.data === d) }; }),
      };
    },
    clientes_resumo() {
      const agora = new Date().toISOString();
      return T.clientes.slice().sort((a, b) => a.nome.localeCompare(b.nome)).map(c => {
        const l = ag().filter(a => a.cliente_id === c.id), feitos = l.filter(a => a.status === 'concluido');
        const futuros = l.filter(a => ['agendado', 'confirmado'].includes(a.status) && a.inicio > agora).map(a => a.inicio).sort();
        return { id: c.id, nome: c.nome, whatsapp: c.whatsapp, nascimento: c.nascimento, origem: c.origem, criado_em: c.criado_em, tem_conta: false,
          visitas: feitos.length, gasto: feitos.reduce((t, a) => t + Number(a.preco) - Number(a.desconto || 0), 0),
          ultima: feitos.map(a => a.inicio).sort().pop() || null, faltas: l.filter(a => a.status === 'faltou').length, proxima: futuros[0] || null,
          pontos: T.pontos_mov.filter(p => p.cliente_id === c.id).reduce((t, p) => t + p.pontos, 0),
          vales: T.vales.filter(v => v.cliente_id === c.id && v.status === 'ativo').length };
      });
    },
    cliente_ficha({ p_cliente }) {
      const c = cli(p_cliente); if (!c) return null;
      const l = ag().filter(a => a.cliente_id === c.id), feitos = l.filter(a => a.status === 'concluido');
      const pref = agrupa(feitos, a => a.servico_nome, () => 1).sort((a, b) => b[1].n - a[1].n)[0];
      return { cliente: clone(c), tem_conta: false, pontos: T.pontos_mov.filter(p => p.cliente_id === c.id).reduce((t, p) => t + p.pontos, 0),
        visitas: feitos.length, gasto: feitos.reduce((t, a) => t + Number(a.preco) - Number(a.desconto || 0), 0), faltas: l.filter(a => a.status === 'faltou').length,
        preferido: pref ? pref[0] : null,
        historico: l.slice().sort((a, b) => b.inicio.localeCompare(a.inicio)).slice(0, 100).map(a => ({ id: a.id, inicio: a.inicio, servico: a.servico_nome, status: a.status,
          valor: Number(a.preco) - Number(a.desconto || 0), forma: a.forma_pagamento, pago: a.pago, servico_id: a.servico_id, ficha: a.ficha, ficha_tecnica: a.ficha_tecnica })),
        extrato: T.pontos_mov.filter(p => p.cliente_id === c.id).map(p => ({ pontos: p.pontos, tipo: p.tipo, descricao: p.descricao, em: p.criado_em })),
        vales: T.vales.filter(v => v.cliente_id === c.id) };
    },
    clientes_sumidas() {
      const hoje = isoDia(new Date());
      return T.clientes.map(c => {
        const l = ag().filter(a => a.cliente_id === c.id && a.status === 'concluido' && SV[a.servico_id] && SV[a.servico_id].dias_retorno).sort((a, b) => b.inicio.localeCompare(a.inicio));
        const u = l[0]; if (!u) return null;
        const volta = new Date(u.inicio); volta.setDate(volta.getDate() + SV[u.servico_id].dias_retorno);
        if (isoDia(volta) >= hoje) return null;
        if (ag().some(a => a.cliente_id === c.id && a.inicio > u.inicio && a.status !== 'cancelado')) return null;
        return { cliente_id: c.id, nome: c.nome, whatsapp: c.whatsapp, servico: u.servico_nome, ultima: u.inicio, dias_retorno: SV[u.servico_id].dias_retorno,
          atraso: Math.round((comoData(hoje) - comoData(isoDia(volta))) / 86400000), avisada_em: c.retorno_avisado_em };
      }).filter(Boolean).sort((a, b) => b.atraso - a.atraso);
    },
    ranking_clientes({ p_de }) {
      const feitos = ag().filter(a => a.status === 'concluido' && (!p_de || diaDe(a.inicio) >= p_de));
      const por = agrupa(feitos, a => a.cliente_id, a => Number(a.preco) - Number(a.desconto || 0));
      const fmt = (k, v) => ({ id: k, nome: cli(k)?.nome, whatsapp: cli(k)?.whatsapp, valor: v });
      return { fieis: por.sort((a, b) => b[1].n - a[1].n).slice(0, 5).map(([k, o]) => fmt(k, o.n)),
        gastos: por.sort((a, b) => b[1].v - a[1].v).slice(0, 5).map(([k, o]) => fmt(k, o.v)),
        pontos: agrupa(T.pontos_mov, p => p.cliente_id, p => p.pontos).sort((a, b) => b[1].v - a[1].v).slice(0, 5).map(([k, o]) => fmt(k, o.v)) };
    },
    relatorio({ p_de, p_ate }) {
      const dias = Math.round((comoData(p_ate) - comoData(p_de)) / 86400000) + 1;
      const ant1 = comoData(p_de); ant1.setDate(ant1.getDate() - dias); const ant2 = comoData(p_de); ant2.setDate(ant2.getDate() - 1);
      const noPer = (a) => a.status === 'concluido' && diaDe(a.inicio) >= p_de && diaDe(a.inicio) <= p_ate;
      const porDia = []; for (let d = comoData(p_de); d <= comoData(p_ate); d.setDate(d.getDate() + 1)) { const k = isoDia(d);
        porDia.push({ dia: k, valor: somaFin(f => f.tipo === 'entrada' && f.pago && f.data === k), atend: ag().filter(a => a.status === 'concluido' && diaDe(a.inicio) === k).length }); }
      const fin = (tipo) => T.financeiro.filter(f => f.tipo === tipo && f.pago && f.data >= p_de && f.data <= p_ate);
      return { de: p_de, ate: p_ate, atual: numeros(p_de, p_ate), anterior: numeros(isoDia(ant1), isoDia(ant2)), por_dia: porDia,
        por_forma: agrupa(fin('entrada'), f => f.forma || 'outro', f => Number(f.valor)).map(([k, o]) => ({ forma: k, valor: o.v })).sort((a, b) => b.valor - a.valor),
        por_servico: agrupa(ag().filter(noPer), a => a.servico_nome, a => Number(a.preco) - Number(a.desconto || 0)).map(([k, o]) => ({ servico: k, qtd: o.n, valor: o.v })).sort((a, b) => b.valor - a.valor).slice(0, 10),
        por_despesa: agrupa(fin('saida'), f => f.categoria, f => Number(f.valor)).map(([k, o]) => ({ categoria: k, valor: o.v })).sort((a, b) => b.valor - a.valor),
        top_clientes: agrupa(ag().filter(noPer), a => a.cliente_id, a => Number(a.preco) - Number(a.desconto || 0)).sort((a, b) => b[1].v - a[1].v).slice(0, 5).map(([k, o]) => ({ nome: cli(k)?.nome, valor: o.v, qtd: o.n })),
        a_receber: ag().filter(a => a.status === 'concluido' && !a.pago && a.forma_pagamento !== 'cortesia').reduce((t, a) => t + Number(a.preco) - Number(a.desconto || 0), 0) };
    },
    mensagens_pendentes() {
      const amanha = isoDia(diaRel(1));
      return ag().filter(a => ['agendado', 'confirmado'].includes(a.status) && diaDe(a.inicio) === amanha).map(a => {
        const c = cli(a.cliente_id), h = new Date(a.inicio).toTimeString().slice(0, 5);
        return { chave: 'lemb:' + a.id, tipo: 'lembrete', cliente_id: c.id, nome: c.nome, telefone: c.whatsapp, agendamento_id: a.id, quando: a.inicio,
          texto: `Oi, ${c.nome.split(' ')[0]}! Passando para lembrar do seu horário de *${a.servico_nome}* amanhã às ${h}. Posso confirmar? 😊` };
      });
    },
    minha_assinatura() { return { valor: 49.9, lancamento: false, restantes: 0, normal: 49.9, cheio: 49.9, efetivo: 'pro', diamante_em_breve: false, lanc_ativo: false, vagas_restantes: 0, na_oferta: false, diamante_liberado: false, pode_entrar: false }; },
    minhas_indicacoes() { return []; },
    link_horarios({ p_data }) { return ['09:00', '10:30', '14:00', '15:30'].map(h => new Date(`${p_data}T${h}:00`).toISOString()); },
    gerar_token_agenda() { return 'demonstracao'; },
    studio_senha_cliente() { return { senha: '123456' }; },
    escolher_plano() { return { erro: 'Na demonstração não dá para trocar de plano. Comece seu teste grátis para usar de verdade!' }; },
    informar_pagamento() { return { erro: 'Na demonstração não há pagamento.' }; },
    registrar_envio({ p_chave }) { T.whatsapp_log.push({ id: uuid(), empresa_id: EID, chave: p_chave, criado_em: new Date().toISOString() }); return { ok: true }; },
    pacote_usar({ p_pacote }) { const p = T.pacotes.find(x => x.id === p_pacote); if (p) p.sessoes_usadas = Math.min(p.sessoes_total, p.sessoes_usadas + 1); return { ok: true, restam: p ? p.sessoes_total - p.sessoes_usadas : 0 }; },
  };

  // Edge Functions (servidor): na demo respondem sem fazer nada de verdade
  const FUNCOES = {
    assistente: () => ({ texto: 'Na demonstração o assistente de IA não responde. No plano Diamante ele escreve legendas, respostas para clientes e ideias de promoção para você ✨', restam: 0 }),
    cobranca: () => ({ erro: 'Na demonstração não há cobrança.' }),
    notificar: () => ({ ok: true }),
    whatsapp: () => ({ ok: true, conectado: false, status: 'desconectado' }),
  };

  // ---------------------------------------------------------------
  // 5. O "cliente do Supabase" que o js/base.js vai receber
  // ---------------------------------------------------------------
  const usuario = { id: UID, email: 'demonstracao@duotech.com.br' };
  const fotosEnviadas = {};
  const canal = { on() { return canal; }, subscribe() { return canal; }, unsubscribe() { return Promise.resolve(); } };
  const cliente = {
    from: (t) => new Consulta(t),
    rpc: async (nome, args) => {
      const fn = RPC[nome];
      if (!fn) return { data: { ok: true }, error: null };
      return { data: clone(fn(args || {})), error: null };
    },
    auth: {
      getSession: async () => ({ data: { session: { user: usuario, access_token: 'demo' } }, error: null }),
      getUser: async () => ({ data: { user: usuario }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async () => ({ data: { user: usuario, session: {} }, error: null }),
      signOut: async () => ({ error: null }),
      updateUser: async () => { avisoDemo(); return { data: { user: usuario }, error: null }; },
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
    },
    functions: { invoke: async (nome) => ({ data: (FUNCOES[nome] || (() => ({ ok: true })))(), error: null }) },
    storage: { from: () => ({
      upload: async (caminho, arquivo) => { avisoDemo(); try { fotosEnviadas[caminho] = URL.createObjectURL(arquivo); } catch (e) {} return { data: { path: caminho }, error: null }; },
      getPublicUrl: (caminho) => ({ data: { publicUrl: fotosEnviadas[caminho] || '' } }),
      remove: async () => ({ data: [], error: null }),
    }) },
    channel: () => canal,
    removeChannel: () => Promise.resolve(),
  };
  window.supabase = { createClient: () => cliente };
  window.DEMO = true;
})();
