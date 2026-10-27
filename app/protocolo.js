/*
 * =====================================================================
 *  MEU PROTOCOLO DE ATENDIMENTO (tela #protocolo)
 * =====================================================================
 * O "protocolo" é aquele guia em formato de story que a profissional manda
 * para as clientes antes de uma data especial (ex.: agenda de Dezembro):
 * regras do sinal, cancelamento, atraso, calendário, horários, formas de
 * pagamento e endereço. Desde a 1.49 também: foto da profissional (capa,
 * "Sobre mim" e encerramento), tabela de valores, cuidados antes e depois,
 * manutenção e garantia, QR Code do link de agendamento e modelos prontos
 * (Agenda do mês, Regras do studio, Guia de cuidados e, desde a 1.52,
 * Boas-vindas, Fim de ano, Tabela de valores e Manutenção). Na 1.52 também
 * vieram as paletas de cores prontas (P.paleta; vazio = cores do studio).
 *
 * Como funciona:
 *  1. A tela já abre com um protocolo PRONTO, montado com os dados do studio:
 *     logo, cores (Personalizar), horários, % do sinal, tolerância de atraso,
 *     chave Pix (com QR Code), WhatsApp e cidade.
 *  2. À esquerda, a profissional muda os textos, liga/desliga páginas e
 *     marca no calendário os dias sem atendimento.
 *  3. À direita aparecem as páginas prontas (prévia ao vivo).
 *  4. "Baixar PDF" tira uma "foto" de cada página (html2canvas) e junta tudo
 *     num PDF (jsPDF), no tamanho de story (1080 × 1920).
 *  O que ela muda fica salvo em empresas.protocolo (um JSON), para editar
 *  de novo no mês seguinte sem começar do zero.
 *
 * Liberado por studio: a tela só aparece no "Mais" quando empresas.protocolo
 * não é nulo. Começou pela Emília e foi liberado para todos os studios na 1.47
 * (novos studios já nascem com '{}'). Para esconder de um studio: protocolo = null.
 * =====================================================================
 */
(function () {
  const D = window.DB;
  const { sb, $, $$, esc, toast, erroPt, foneBonito, moeda } = D;

  window.PAGINAS_APP = window.PAGINAS_APP || {};
  window.PAGINAS_APP.protocolo = { titulo: 'Meu protocolo', fn: pagina };

  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  const DIAS_NOME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

  // ---------- cores ----------
  // As cores das páginas são calculadas aqui (e não com color-mix no CSS)
  // porque o html2canvas, que gera o PDF, não entende color-mix.
  // mistura('#9C6B53', '#FFFFFF', 0.9) = 90% do caminho até o branco.
  const hexRgb = (h) => { const m = String(h || '').replace('#', ''); const n = parseInt(m.length === 3 ? m.split('').map(c => c + c).join('') : m, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const rgbHex = (r) => '#' + r.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mistura = (a, b, t) => { const x = hexRgb(a), y = hexRgb(b); return rgbHex(x.map((v, i) => v + (y[i] - v) * t)); };
  const valida = (c, padrao) => /^#[0-9a-f]{6}$/i.test(c || '') ? c : padrao;
  // PALETAS (1.52): cores prontas para o protocolo, além das do studio
  // (Personalizar). [cor principal, cor dos detalhes "dourados"].
  const PALETAS = {
    rose: ['Rosé e dourado', '#B76E79', '#C9A45C'], nude: ['Nude', '#9C7B6B', '#D9B99B'], terracota: ['Terracota', '#A0522D', '#D8A47F'],
    lilas: ['Lilás', '#7E5A8C', '#C2A3CF'], azul: ['Azul e prata', '#3E5C7A', '#A9B6C4'], oliva: ['Verde-oliva', '#5F6B45', '#B9A46A'],
    natal: ['Vermelho Natal', '#9E2B35', '#C9A45C'], pinheiro: ['Verde Natal', '#2F5D46', '#C9A45C'], preto: ['Preto e dourado', '#2B2B2B', '#C9A45C'],
  };
  function cores(e, paleta) {
    const pp = PALETAS[paleta];
    const cor = pp ? pp[1] : valida(e.cor_principal, '#B76E79'), dest = pp ? pp[2] : valida(e.cor_destaque, '#C9A45C');
    const ouro = { claro: mistura(dest, '#FFFFFF', 0.45), medio: mistura(dest, cor, 0.22), escuro: mistura(dest, cor, 0.62) };
    const fundo = mistura(dest, '#FFFFFF', 0.94);
    return { ouro, vars: { '--pt-cor': mistura(cor, '#000000', 0.12), '--pt-tinta': mistura(cor, '#000000', 0.5), '--pt-fundo': fundo,
      '--pt-luz': mistura(dest, '#FFFFFF', 0.7), '--pt-luz0': `rgba(${hexRgb(mistura(dest, '#FFFFFF', 0.7)).join(', ')}, 0)`,
      '--pt-sombra': `rgba(${hexRgb(mistura(dest, cor, 0.5)).join(', ')}, 0.07)`, '--pt-sombra0': `rgba(${hexRgb(mistura(dest, cor, 0.5)).join(', ')}, 0)`,
      '--pt-ouro-claro': ouro.claro, '--pt-ouro': ouro.medio, '--pt-ouro-escuro': ouro.escuro } };
  }

  // ---------- horários do studio ----------
  // empresa.horarios = { "2": [["09:00","12:00"],["13:00","18:00"]], ... }
  // (a chave é o dia da semana: 0 = domingo). Vira um texto como
  // "Terça a sexta: 9h às 18h · Sábado: 9h às 13h".
  const hora = (t) => { const [h, m] = String(t).split(':'); return Number(h) + 'h' + (m && m !== '00' ? m : ''); };
  function textoHorarios(hs) {
    const dias = [0, 1, 2, 3, 4, 5, 6].map(d => { const f = (hs || {})[d] || (hs || {})[String(d)]; return f && f.length ? `${hora(f[0][0])} às ${hora(f[f.length - 1][1])}` : null; });
    const grupos = [];
    dias.forEach((t, d) => { if (!t) return; const g = grupos[grupos.length - 1]; if (g && g.t === t && g.fim === d - 1) g.fim = d; else grupos.push({ t, ini: d, fim: d }); });
    const nome = (d) => DIAS_NOME[d];
    return grupos.map(g => `${(g.ini === g.fim ? nome(g.ini) : `${nome(g.ini)} a ${nome(g.fim)}`).replace(/^./, c => c.toUpperCase())}: ${g.t}`).join(' · ') || 'Combine o horário pelo WhatsApp';
  }
  const diaAberto = (hs, dataISO) => { const d = new Date(dataISO + 'T12:00').getDay(); const f = (hs || {})[d] || (hs || {})[String(d)]; return !!(f && f.length); };

  // ---------- textos prontos por área ----------
  // CUIDADOS[área] = { antes: [...], depois: [...], manut: '...' }. O studio
  // com cílios e sobrancelha recebe a junção das duas áreas (sem repetir).
  // São sugestões comuns na área; a profissional muda o que quiser.
  const CUIDADOS = {
    cabelo: { antes: ['Me conte se fez química, coloração ou progressiva nos últimos 3 meses', 'Traga uma foto de referência do resultado que deseja', 'Venha com o cabelo seco e desembaraçado'],
      depois: ['Após química ou progressiva, espere 72 horas para lavar', 'Use shampoo sem sal e os produtos indicados', 'Evite piscina e mar nos primeiros dias', 'Use protetor térmico antes do secador e da chapinha'],
      manut: 'Coloração: retoque da raiz a cada 30 a 45 dias.\nProgressiva: a cada 3 a 4 meses.\nHidratação: a cada 15 dias para manter o brilho.' },
    cilios: { antes: ['Venha sem maquiagem nos olhos e sem rímel', 'Não use lentes de contato no dia', 'Evite cafeína antes: ajuda a relaxar de olhos fechados'],
      depois: ['Não molhe os cílios nas primeiras 24 horas', 'Evite sauna, vapor e piscina por 48 horas', 'Não esfregue nem puxe os fios', 'Não use rímel nem demaquilante oleoso', 'Penteie os fios todos os dias com a escovinha'],
      manut: 'Manutenção dos cílios a cada 15 a 21 dias.\nPara ser manutenção, é preciso ter pelo menos 50% dos fios. Com menos que isso, é feita uma nova aplicação.' },
    sobrancelha: { antes: ['Não tire os pelos em casa: deixe crescer para o melhor desenho', 'Avise se usa ácidos na pele ou roacutan'],
      depois: ['Não molhe a região por 24 horas após henna ou coloração', 'Evite sol, piscina e maquiagem na região por 48 horas', 'Não esfregue nem esfolie a região'],
      manut: 'Design de sobrancelha a cada 15 a 20 dias.\nA henna dura de 7 a 15 dias na pele.' },
    unhas: { antes: ['Venha sem esmalte, se possível', 'Não corte nem lixe as cutículas em casa', 'Avise se alguma unha está machucada ou com fungo'],
      depois: ['Use luvas para lavar louça e fazer limpeza', 'Não use as unhas como ferramenta', 'Hidrate as cutículas com óleo todos os dias', 'Se uma unha descolar, me avise: não arranque'],
      manut: 'Manutenção do alongamento ou do gel a cada 15 a 21 dias.\nSe uma unha quebrar ou descolar em até 5 dias por uso normal, o reparo é por minha conta.' },
    estetica: { antes: ['Venha com a pele limpa, sem maquiagem', 'Avise se está grávida, amamentando ou usando medicamentos', 'Avise sobre alergias e procedimentos recentes'],
      depois: ['Use protetor solar todos os dias', 'Evite sol e calor intenso por 48 horas', 'Use em casa os produtos indicados'],
      manut: 'Para o melhor resultado, siga o número de sessões combinado, com o intervalo indicado entre elas.' },
  };
  CUIDADOS.laser = CUIDADOS.estetica;
  const OUTROS = { antes: ['Chegue com 5 minutos de antecedência', 'Avise se tem alergia a algum produto'], depois: ['Siga as orientações que eu passar no dia', 'Qualquer dúvida, me chame no WhatsApp'], manut: 'Volte no prazo indicado para manter o resultado sempre lindo.' };
  function cuidadosDe(areas) {
    const l = (areas || []).map(a => CUIDADOS[a]).filter(Boolean);
    if (!l.length) l.push(OUTROS);
    const juntar_ = (k, max) => [...new Set(l.flatMap(x => x[k]))].slice(0, max).join('\n');
    return { antes: juntar_('antes', 6), depois: juntar_('depois', 7), manut: l.map(x => x.manut).join('\n\n') };
  }

  // ---------- o protocolo padrão ----------
  // padrao(e): o protocolo montado com os dados do studio. O que a
  // profissional salvou (empresas.protocolo) é aplicado por cima.
  function padrao(e, servs) {
    const hoje = new Date();
    const prox = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1);
    const pct = Number(e.sinal_percentual) || 0, tol = Number(e.tolerancia_atraso) || 15;
    // como o sinal aparece no texto: valor fixo (1.51) ou porcentagem
    const qualSinal = Number(e.sinal_fixo) > 0 ? ` de ${D.moeda(e.sinal_fixo)}` : pct ? ` de ${pct}% do valor do serviço` : '';
    const cabelo = (e.areas || []).includes('cabelo');
    const cu = cuidadosDe(e.areas);
    const prof = String(e.profissional || '').split(' · ')[0].trim();
    return {
      mes: prox.getMonth(), ano: prox.getFullYear(), modelo: 'agenda', foto: '',
      paginas: {
        capa: { on: true, eyebrow: 'Protocolo de atendimento', titulo: 'Agenda', script: '', foto: true },
        sobre: { on: false, titulo: 'Sobre mim', texto: e.sobre_texto || `Oi, eu sou ${prof || 'a profissional do studio'}! 💖\n\nCada atendimento é feito com carinho, técnica e atenção aos detalhes, para você sair daqui se sentindo ainda mais linda.` },
        intro: { on: true, titulo: 'Querida cliente', texto: `Uma época especial está chegando, e pensei em cada detalhe para que o seu atendimento seja impecável. Estou muito feliz em receber você no meu espaço${cabelo ? ' para deixar seu cabelo lindo' : ''}!\n\nNeste guia, eu te oriento em cada passo do atendimento, para que tudo seja perfeito.` },
        sinal: { on: e.sinal_modo !== 'desligado', titulo: 'Agendamento e sinal', texto: `O horário é confirmado com o pagamento de um sinal${qualSinal}, que é descontado no dia do atendimento.\n\nO sinal garante o compromisso com o dia e o horário escolhidos. ${e.sinal_regras || 'Em caso de falta ou desistência, o sinal não é devolvido.'}`, destaque: '', pix: true },
        cancelamento: { on: true, titulo: 'Política de cancelamento', texto: `Ao agendar, você declara estar ciente desta política: a falta ou o atraso acima de ${tol} minutos pode resultar na perda do sinal pago, sem direito a reembolso.\n\nPara remarcar, avise com antecedência, de acordo com os horários disponíveis.` },
        fixas: { on: false, titulo: 'Clientes fixas e novas', texto: 'Clientes fixas têm prioridade na agenda até o dia 20.\n\nDepois dessa data, a agenda abre para novas clientes.\n\nSe organizem!' },
        info: { on: true, titulo: 'Informações sobre o atendimento', itens: (cabelo
          ? ['Não é permitido acompanhante', 'Se fez química nos últimos 3 meses, me avise antes', 'Avise se tem alergia a algum produto', 'Chegue com 5 minutos de antecedência']
          : ['Não é permitido acompanhante', 'Avise se tem alergia a algum produto', 'Chegue com 5 minutos de antecedência']).join('\n'),
          atraso: `A tolerância de atraso é de ${tol} minutos. Depois disso, o atendimento pode não ser realizado, para não atrasar a próxima cliente. Obrigada pela compreensão!` },
        antes: { on: false, titulo: 'Antes do atendimento', itens: cu.antes },
        cuidados: { on: false, titulo: 'Cuidados pós-atendimento', itens: cu.depois },
        manutencao: { on: false, titulo: 'Manutenção e garantia', texto: cu.manut },
        calendario: { on: true, titulo: 'Calendário', fechados: [], abertos: [] },
        adicionais: { on: false, titulo: 'Horários adicionais', horas: '07h00\n20h00', texto: 'Para marcar em um horário especial, é cobrado um adicional de R$ 30,00, pago junto com o sinal.' },
        valores: { on: false, titulo: 'Tabela de valores', itens: (servs || []).slice(0, 14).map(x => `${x.nome} | ${moeda(x.preco)}`).join('\n'), texto: 'Os valores podem mudar conforme o comprimento, o volume ou a técnica. Consulte!' },
        pagamento: { on: true, titulo: 'Formas de pagamento', pix: true, dinheiro: true, cartao: true, texto: 'Dinheiro: leve trocado, por favor.\nCartão: pode ter a taxa da maquininha.' },
        local: { on: true, titulo: 'Localização', endereco: e.endereco || '', referencia: e.cidade || '' },
        agendar: { on: false, titulo: 'Agende seu horário', texto: 'Aponte a câmera do celular para o QR Code e escolha o serviço, o dia e o horário em poucos segundos. O link também está na minha bio!' },
        final: { on: true, titulo: 'Querida cliente', texto: 'Organize-se para que esse dia seja maravilhoso!\n\nSerá um prazer receber você no meu espaço.', foto: true },
      },
    };
  }
  // MODELOS: os jeitos mais comuns de protocolo. Escolher um liga as
  // páginas do modelo, desliga as outras e troca os textos da capa
  // (os textos das páginas continuam os que ela já escreveu).
  const MODELOS = {
    agenda: { nome: 'Agenda do mês (datas especiais)', paginas: ['capa', 'intro', 'sinal', 'cancelamento', 'info', 'calendario', 'pagamento', 'local', 'final'],
      capa: { eyebrow: 'Protocolo de atendimento', titulo: 'Agenda', script: '' } },
    regras: { nome: 'Regras do studio (o ano todo)', paginas: ['capa', 'sobre', 'sinal', 'cancelamento', 'info', 'antes', 'valores', 'pagamento', 'local', 'agendar', 'final'],
      capa: { eyebrow: 'Seja bem-vinda', titulo: 'Protocolo de', script: 'Atendimento' } },
    cuidados: { nome: 'Guia de cuidados (antes e depois)', paginas: ['capa', 'antes', 'cuidados', 'manutencao', 'agendar', 'final'],
      capa: { eyebrow: 'Para você, cliente', titulo: 'Guia de', script: 'Cuidados' } },
    // 1.52: mais 4 modelos
    boasvindas: { nome: 'Boas-vindas (cliente nova)', paginas: ['capa', 'sobre', 'antes', 'sinal', 'info', 'local', 'agendar', 'final'],
      capa: { eyebrow: 'Seja bem-vinda', titulo: 'Sua primeira', script: 'Visita' } },
    festas: { nome: 'Fim de ano (fixas, horários extras e calendário)', paginas: ['capa', 'intro', 'fixas', 'calendario', 'adicionais', 'sinal', 'cancelamento', 'pagamento', 'final'],
      capa: { eyebrow: 'Agenda de fim de ano', titulo: 'Agenda das', script: 'Festas' } },
    valores: { nome: 'Tabela de valores', paginas: ['capa', 'valores', 'adicionais', 'sinal', 'pagamento', 'agendar', 'final'],
      capa: { eyebrow: 'Serviços e valores', titulo: 'Tabela de', script: 'Valores' } },
    manutencao: { nome: 'Manutenção e retorno', paginas: ['capa', 'manutencao', 'cuidados', 'cancelamento', 'valores', 'agendar', 'final'],
      capa: { eyebrow: 'Para manter o resultado', titulo: 'Guia de', script: 'Manutenção' } },
  };
  // juntar(base, salvo): copia o que foi salvo por cima do padrão, página por página.
  function juntar(base, salvo) {
    if (!salvo || typeof salvo !== 'object') return base;
    const r = { ...base, ...salvo, paginas: { ...base.paginas } };
    Object.keys(base.paginas).forEach(k => { if (salvo.paginas && salvo.paginas[k]) r.paginas[k] = { ...base.paginas[k], ...salvo.paginas[k] }; });
    return r;
  }

  // ---------- desenho das páginas ----------
  // Os enfeites (estrelinhas, bolas de Natal, árvore, relógio, alfinete do
  // mapa, ícones de pagamento) são desenhos SVG feitos aqui mesmo, em tons
  // de dourado tirados das cores do studio. SVG fica nítido em qualquer
  // tamanho, inclusive no PDF. O "uid" deixa o id de cada degradê único por
  // página (dois degradês com o mesmo id se atrapalham).
  let uid = 0;
  const ouroGrad = (O, id) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${O.claro}"/><stop offset=".45" stop-color="${O.medio}"/><stop offset="1" stop-color="${O.escuro}"/></linearGradient>`;
  const bolaGrad = (O, id) => `<radialGradient id="${id}" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".18" stop-color="${O.claro}"/><stop offset=".6" stop-color="${O.medio}"/><stop offset="1" stop-color="${O.escuro}"/></radialGradient>`;
  const estrela = (x, y, r, cor, op = 1) => `<path d="M${x} ${y - r}C${x + r * .12} ${y - r * .12} ${x + r * .12} ${y - r * .12} ${x + r} ${y}C${x + r * .12} ${y + r * .12} ${x + r * .12} ${y + r * .12} ${x} ${y + r}C${x - r * .12} ${y + r * .12} ${x - r * .12} ${y + r * .12} ${x - r} ${y}C${x - r * .12} ${y - r * .12} ${x - r * .12} ${y - r * .12} ${x} ${y - r}Z" fill="${cor}" opacity="${op}"/>`;
  // ramo: galhinho de folhas douradas (tema "Folhas"), desenhado a partir de
  // (x, y), crescendo para o lado "lado" (1 = direita, -1 = esquerda) e para
  // baixo ("vert" 1) ou para cima ("vert" -1).
  function ramo(x, y, lado, vert, g, O) {
    const k = 0.6;   // tamanho do galho (1 = 150 de comprimento); pequeno para não encostar no rodapé
    let s = `<path d="M${x} ${y}Q${x + lado * 70 * k} ${y + vert * 8 * k} ${x + lado * 150 * k} ${y + vert * 70 * k}" fill="none" stroke="${O.escuro}" stroke-width="2" opacity=".75"/>`;
    for (let i = 1; i <= 7; i++) {
      const t = i / 8, px = x + lado * k * (2 * (1 - t) * t * 70 + t * t * 150), py = y + vert * k * (2 * (1 - t) * t * 8 + t * t * 70);
      const ang = Math.atan2(vert * (16 * (1 - t) + 140 * t - 16 * t), lado * (140 * (1 - t) + 160 * t)) * 180 / Math.PI;
      const tam = (15 - i) * k;
      s += `<ellipse cx="${px}" cy="${py - 8 * k}" rx="${tam}" ry="${tam * .42}" fill="url(#${g})" transform="rotate(${ang - 40} ${px} ${py})"/>`;
      s += `<ellipse cx="${px}" cy="${py + 8 * k}" rx="${tam}" ry="${tam * .42}" fill="url(#${g})" opacity=".85" transform="rotate(${ang + 40} ${px} ${py})"/>`;
    }
    return s;
  }
  // enfeites(O, tema, variante): o que vai "em volta" de cada página.
  // tema: 'natal' (bolas e flocos), 'folhas' (galhos nos cantos),
  // 'elegante' (só estrelinhas) ou 'limpo' (sem enfeite nenhum).
  function enfeites(O, tema, v) {
    if (tema === 'limpo') return '';
    const natal = tema === 'natal';
    const g = 'eg' + (++uid), b = 'eb' + uid;
    const bola = (x, comp, r) => `<line x1="${x}" y1="0" x2="${x}" y2="${comp}" stroke="${O.escuro}" stroke-width="1.2" opacity=".7"/><rect x="${x - r * .28}" y="${comp - 2}" width="${r * .56}" height="${r * .32}" rx="2" fill="url(#${g})"/><circle cx="${x}" cy="${comp + r}" r="${r}" fill="url(#${b})"/><ellipse cx="${x - r * .35}" cy="${comp + r * .55}" rx="${r * .22}" ry="${r * .13}" fill="#fff" opacity=".7" transform="rotate(-35 ${x - r * .35} ${comp + r * .55})"/>`;
    const floco = (x, y, r) => { let s = ''; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, x2 = x + r * Math.cos(a), y2 = y + r * Math.sin(a), xm = x + r * .55 * Math.cos(a), ym = y + r * .55 * Math.sin(a);
      s += `<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}"/><line x1="${xm}" y1="${ym}" x2="${xm + r * .25 * Math.cos(a + .7)}" y2="${ym + r * .25 * Math.sin(a + .7)}"/><line x1="${xm}" y1="${ym}" x2="${xm + r * .25 * Math.cos(a - .7)}" y2="${ym + r * .25 * Math.sin(a - .7)}"/>`; }
      return `<g stroke="url(#${g})" stroke-width="${r * .09}" stroke-linecap="round">${s}</g>`; };
    let s = '';
    if (natal) {
      // em cima, só bolas penduradas no canto (longe do título); embaixo, um floco no canto.
      if (v % 2) s += bola(36, 18, 20) + bola(70, 60, 13); else s += bola(504, 18, 20) + bola(470, 60, 13);
      // o floco fica no cantinho de baixo, abaixo do rodapé (nome do studio comprido não encosta nele)
      s += v % 2 ? floco(512, 932, 18) : floco(28, 932, 18);
    }
    if (tema === 'folhas') {
      s += v % 2 ? ramo(540, 0, -1, 1, g, O) + ramo(0, 960, 1, -1, g, O) : ramo(0, 0, 1, 1, g, O) + ramo(540, 960, -1, -1, g, O);
      return `<svg class="pt-orn" viewBox="0 0 540 960" preserveAspectRatio="none" aria-hidden="true"><defs>${ouroGrad(O, g)}</defs>${s}${estrela(270, 935, 5, O.medio, .6)}</svg>`;
    }
    s += estrela(v % 2 ? 480 : 60, v % 2 ? 860 : 120, 12, O.medio, .9) + estrela(v % 2 ? 450 : 90, v % 2 ? 900 : 90, 6, O.claro, .9)
      + estrela(v % 2 ? 70 : 470, v % 2 ? 150 : 820, 8, O.medio, .7) + estrela(270, 935, 5, O.medio, .6);
    return `<svg class="pt-orn" viewBox="0 0 540 960" preserveAspectRatio="none" aria-hidden="true"><defs>${ouroGrad(O, g)}${bolaGrad(O, b)}</defs>${s}</svg>`;
  }
  // arvore: a árvore dourada da capa de dezembro (bolinhas em triângulo + estrela + laço).
  function arvore(O) {
    const g = 'ag' + (++uid), b = 'ab' + uid; let s = '';
    const linhas = 9;
    for (let i = 0; i < linhas; i++) { const n = i + 2, y = 70 + i * 26, larg = 24 + i * 22;
      for (let j = 0; j < n; j++) { const x = 150 - larg / 2 + (n === 1 ? larg / 2 : j * larg / (n - 1)); const r = 9 + ((i * 7 + j * 3) % 5); s += `<circle cx="${x}" cy="${y + ((j * 5) % 7)}" r="${r}" fill="url(#${b})"/>`; } }
    s += `<path d="M98 120C150 140 190 125 205 150M78 190C150 215 205 195 228 225M62 265C150 292 220 270 250 300" fill="none" stroke="url(#${g})" stroke-width="7" stroke-linecap="round" opacity=".9"/>`;
    s += `<rect x="135" y="300" width="30" height="34" rx="4" fill="url(#${g})"/>` + estrela(150, 42, 26, `url(#${g})`) + estrela(105, 70, 6, O.claro) + estrela(198, 95, 5, O.claro);
    return `<svg class="pt-arvore" viewBox="0 0 300 340" aria-hidden="true"><defs>${ouroGrad(O, g)}${bolaGrad(O, b)}</defs>${s}</svg>`;
  }
  // divisor: a linha fina com um losango no meio, debaixo dos títulos (feito em HTML:
  // um SVG achatado assim saía cortado no PDF).
  const divisor = () => `<div class="pt-div" aria-hidden="true"><span></span><b></b><i></i><b></b><span></span></div>`;
  // ícones grandes de algumas páginas (relógio, alfinete, pix, dinheiro, cartão).
  function icone(tipo, O) {
    const g = 'ig' + (++uid), b = 'ib' + uid, d = `<defs>${ouroGrad(O, g)}${bolaGrad(O, b)}</defs>`;
    if (tipo === 'relogio') return `<svg class="pt-ico" viewBox="0 0 120 130" aria-hidden="true">${d}<circle cx="32" cy="22" r="14" fill="url(#${g})"/><circle cx="88" cy="22" r="14" fill="url(#${g})"/><circle cx="60" cy="70" r="48" fill="url(#${b})"/><circle cx="60" cy="70" r="38" fill="#FFFDF9"/>
      ${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return `<line x1="${60 + 32 * Math.sin(a)}" y1="${70 - 32 * Math.cos(a)}" x2="${60 + 36 * Math.sin(a)}" y2="${70 - 36 * Math.cos(a)}" stroke="${O.escuro}" stroke-width="2"/>`; }).join('')}
      <path d="M60 70V44M60 70L78 80" stroke="${O.escuro}" stroke-width="4" stroke-linecap="round"/><circle cx="60" cy="70" r="4" fill="${O.escuro}"/><path d="M34 112L26 124M86 112L94 124" stroke="url(#${g})" stroke-width="6" stroke-linecap="round"/></svg>`;
    if (tipo === 'pin') return `<svg class="pt-ico" viewBox="0 0 120 150" aria-hidden="true">${d}<ellipse cx="60" cy="140" rx="30" ry="6" fill="${O.escuro}" opacity=".18"/><path d="M60 136C60 136 16 86 16 54C16 28 36 10 60 10C84 10 104 28 104 54C104 86 60 136 60 136Z" fill="url(#${b})"/><circle cx="60" cy="54" r="18" fill="#FFFDF9"/><ellipse cx="44" cy="32" rx="9" ry="5" fill="#fff" opacity=".6" transform="rotate(-30 44 32)"/></svg>`;
    if (tipo === 'pix') return `<svg class="pt-ico-p" viewBox="0 0 80 80" aria-hidden="true">${d}<g transform="rotate(45 40 40)"><rect x="18" y="18" width="20" height="20" rx="5" fill="url(#${g})"/><rect x="42" y="18" width="20" height="20" rx="5" fill="url(#${g})"/><rect x="18" y="42" width="20" height="20" rx="5" fill="url(#${g})"/><rect x="42" y="42" width="20" height="20" rx="5" fill="url(#${g})"/></g></svg>`;
    if (tipo === 'dinheiro') return `<svg class="pt-ico-p" viewBox="0 0 80 80" aria-hidden="true">${d}<rect x="6" y="20" width="68" height="40" rx="6" fill="url(#${g})"/><rect x="12" y="26" width="56" height="28" rx="4" fill="none" stroke="#fff" stroke-width="1.5" opacity=".7"/><circle cx="40" cy="40" r="10" fill="#fff" opacity=".85"/><text x="40" y="45" text-anchor="middle" font-family="Poppins, sans-serif" font-size="13" font-weight="700" fill="${O.escuro}">$</text></svg>`;
    return `<svg class="pt-ico-p" viewBox="0 0 80 80" aria-hidden="true">${d}<rect x="8" y="18" width="64" height="44" rx="7" fill="url(#${g})"/><rect x="8" y="27" width="64" height="8" fill="${O.escuro}" opacity=".55"/><rect x="16" y="44" width="16" height="10" rx="2" fill="#fff" opacity=".8"/><rect x="38" y="48" width="26" height="4" rx="2" fill="#fff" opacity=".6"/></svg>`;
  }
  const casca = (id, on, O, tema, v, miolo) => `<div class="pt-pag${on ? '' : ' fora'}" data-pt="${id}"><div class="pt-fundo"></div><div class="pt-seda"></div>${enfeites(O, tema, v)}<div class="pt-conteudo">${miolo}</div></div>`;
  // foto: um <div> com a foto de fundo (background-size: cover). O html2canvas
  // do PDF não entende object-fit numa <img>, mas recorta fundo direitinho.
  const foto = (url, cls) => `<div class="${cls}" style="background-image:${esc(D.cssUrl(url))}"></div>`;
  // lista: transforma o texto (uma regra por linha) em lista com estrelinhas.
  const lista = (t) => { const l = String(t || '').split('\n').map(x => x.trim()).filter(Boolean); return `<ul class="pt-lista">${l.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`; };
  // título: a 1ª palavra em letra cursiva grande; o resto em letras de forma espaçadas.
  function titulo(t, O) {
    const p = String(t || '').trim().split(/\s+/);
    return `<div class="pt-tit"><div class="pt-script">${esc(p[0] || '')}</div>${p.length > 1 ? `<div class="pt-caps">${esc(p.slice(1).join(' '))}</div>` : ''}${divisor(O)}</div>`;
  }
  const logo = (e, cls = 'pt-logo') => e.logo_url ? `<img class="${cls}" crossorigin="anonymous" src="${esc(e.logo_url)}" alt="">` : `<div class="pt-logo-txt">${esc(nomeBonito(e.nome))}</div>`;
  // nomeBonito('emilia jesus') -> 'Emilia Jesus' (iniciais maiúsculas; "da", "de", "e"... ficam minúsculos).
  const nomeBonito = (s) => String(s || '').trim().toLowerCase().split(/\s+/).map((p, i) => i && ['da', 'de', 'do', 'das', 'dos', 'e'].includes(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  const rodape = (e) => `<div class="pt-rodape">${e.logo_url ? `<img class="pt-logo-mini" crossorigin="anonymous" src="${esc(e.logo_url)}" alt="">` : ''}<span>${esc(nomeBonito(e.nome))}${e.whatsapp ? ' · ' + esc(foneBonito(e.whatsapp)) : ''}</span></div>`;
  const quadro = (miolo, extra = '') => `<div class="pt-quadro ${extra}"><div class="pt-quadro-in">${miolo}</div></div>`;

  function paginasHtml(e, P, cor, link) {
    const g = P.paginas, mes = MESES[P.mes], O = cor.ouro, out = [];
    const tema = P.tema || (P.mes === 11 && ['agenda', 'festas'].includes(P.modelo || 'agenda') ? 'natal' : 'elegante'), natal = tema === 'natal';
    let v = 0;
    const pag = (id, miolo) => out.push(casca(id, g[id].on, O, tema, v++, miolo));
    // capa: a palavra cursiva é o nome do mês (ou o texto que ela escreveu).
    // Palavra comprida ganha letra menor para caber na largura da página.
    const script = String(g.capa.script || '').trim() || mes, tamScript = Math.min(25, 220 / Math.max(1, script.length));
    const topo = `<div class="pt-eyebrow">${esc(g.capa.eyebrow || '')}</div><div class="pt-caps grande" style="font-size:${Math.min(9.6, 66 / Math.max(1, String(g.capa.titulo || '').length)).toFixed(1)}cqw">${esc(g.capa.titulo)}</div>
      <div class="pt-script capa" style="font-size:${tamScript.toFixed(1)}cqw">${esc(script)}</div>${divisor(O)}${String(g.capa.script || '').trim() ? '' : `<div class="pt-eyebrow">${P.ano}</div>`}`;
    const temFoto = !!P.foto;
    pag('capa', temFoto && g.capa.foto
      ? `${topo}<div class="pt-arco">${foto(P.foto, 'pt-arco-in')}</div>${rodape(e)}`
      : `${logo(e)}${topo}${natal ? arvore(O) : `<div class="pt-espaco"></div>${tema === 'limpo' ? '' : estrelaGrande(O)}<div class="pt-espaco"></div>`}${rodape(e)}`);
    pag('sobre', `${titulo(g.sobre.titulo, O)}${temFoto ? `<div class="pt-arco medio">${foto(P.foto, 'pt-arco-in')}</div>` : '<div class="pt-espaco"></div>'}
      <p class="pt-texto menor">${esc(g.sobre.texto)}</p><div class="pt-espaco"></div>${rodape(e)}`);
    pag('intro', `${titulo(g.intro.titulo, O)}<p class="pt-texto">${esc(g.intro.texto)}</p><div class="pt-espaco"></div>${rodape(e)}`);
    let pix = '';
    if (g.sinal.pix && e.pix_chave && window.PIX && window.qrcode) {
      const cod = window.PIX.payload({ tipo: e.pix_tipo, chave: e.pix_chave, nome: e.pix_nome || e.nome, cidade: e.pix_cidade || e.cidade, txid: 'SINAL' });
      pix = `<div class="pt-pixbox"><div class="pt-qr">${window.PIX.qrSvg(cod)}</div><div class="pt-pix"><span>Chave Pix</span><b>${esc(e.pix_chave)}</b></div></div>`;
    }
    pag('sinal', `${titulo(g.sinal.titulo, O)}<p class="pt-texto menor">${esc(g.sinal.texto)}</p>${g.sinal.destaque ? `<div class="pt-faixa">${esc(g.sinal.destaque)}</div>` : ''}${pix}<div class="pt-espaco"></div>${rodape(e)}`);
    pag('cancelamento', `${titulo(g.cancelamento.titulo, O)}<div class="pt-espaco"></div>${quadro(`<p class="pt-texto">${esc(g.cancelamento.texto)}</p>`)}<div class="pt-espaco"></div>${rodape(e)}`);
    pag('fixas', `${titulo(g.fixas.titulo, O)}<div class="pt-espaco"></div><p class="pt-texto grande">${esc(g.fixas.texto)}</p><div class="pt-espaco"></div>${rodape(e)}`);
    const itens = String(g.info.itens || '').split('\n').map(s => s.trim()).filter(Boolean);
    pag('info', `${titulo(g.info.titulo, O)}<ul class="pt-lista">${itens.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
      ${g.info.atraso ? `<div class="pt-atraso">${icone('relogio', O)}${quadro(`<div class="pt-sub">Política de atraso</div><p class="pt-texto menor">${esc(g.info.atraso)}</p>`)}</div>` : ''}<div class="pt-espaco"></div>${rodape(e)}`);
    pag('antes', `${titulo(g.antes.titulo, O)}<div class="pt-espaco"></div>${quadro(lista(g.antes.itens))}<div class="pt-espaco"></div>${rodape(e)}`);
    pag('cuidados', `${titulo(g.cuidados.titulo, O)}<div class="pt-espaco"></div>${lista(g.cuidados.itens)}<div class="pt-espaco"></div>${rodape(e)}`);
    pag('manutencao', `${titulo(g.manutencao.titulo, O)}<div class="pt-espaco"></div>${icone('relogio', O)}${quadro(`<p class="pt-texto menor">${esc(g.manutencao.texto)}</p>`)}<div class="pt-espaco"></div>${rodape(e)}`);
    // calendário: dias em que o studio não abre + os que ela marcou como fechados.
    const total = new Date(P.ano, P.mes + 1, 0).getDate(), ini = new Date(P.ano, P.mes, 1).getDay();
    const iso = (d) => `${P.ano}-${String(P.mes + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const fechado = (d) => (g.calendario.fechados || []).includes(iso(d)) || (!diaAberto(e.horarios, iso(d)) && !(g.calendario.abertos || []).includes(iso(d)));
    let cel = SEMANA.map(s => `<span class="sem">${s}</span>`).join('') + '<span></span>'.repeat(ini);
    for (let d = 1; d <= total; d++) cel += `<span class="${fechado(d) ? 'fechado' : ''}">${d}</span>`;
    pag('calendario', `${titulo(g.calendario.titulo, O)}${quadro(`<div class="pt-cal-cab"><span>${esc(mes)}</span><span>${P.ano}</span></div><div class="pt-cal-grade">${cel}</div>`, 'cal')}
      <div class="pt-legenda"><i></i>Não haverá atendimento</div>
      ${quadro(`<div class="pt-sub">Horários de atendimento</div><p class="pt-texto menor">${esc(textoHorarios(e.horarios))}</p>`)}<div class="pt-espaco"></div>${rodape(e)}`);
    const horas = String(g.adicionais.horas || '').split('\n').map(s => s.trim()).filter(Boolean);
    pag('adicionais', `${titulo(g.adicionais.titulo, O)}<div class="pt-horas">${horas.map(h => `<div>${esc(h)}</div>`).join('')}</div>
      <p class="pt-texto">${esc(g.adicionais.texto)}</p><div class="pt-espaco"></div>${rodape(e)}`);
    // valores: "Serviço | R$ 50,00" por linha; com muitos serviços a letra diminui.
    const precos = String(g.valores.itens || '').split('\n').map(x => x.split('|').map(y => y.trim())).filter(x => x[0]);
    pag('valores', `${titulo(g.valores.titulo, O)}${quadro(`<div class="pt-precos${precos.length > 9 ? ' muitos' : ''}">${precos.map(([n, val]) => `<div><span>${esc(n)}</span><i></i><b>${esc(val || '')}</b></div>`).join('')}</div>`)}
      ${g.valores.texto ? `<p class="pt-texto menor">${esc(g.valores.texto)}</p>` : ''}<div class="pt-espaco"></div>${rodape(e)}`);
    const formas = [['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['cartao', 'Cartão']].filter(f => g.pagamento[f[0]]);
    pag('pagamento', `${titulo(g.pagamento.titulo, O)}<div class="pt-espaco"></div><div class="pt-formas">${formas.map(f => `<div>${icone(f[0], O)}<span>${f[1]}</span></div>`).join('')}</div>
      <div class="pt-espaco"></div>${quadro(`<p class="pt-texto menor">${esc(g.pagamento.texto)}</p>`)}<div class="pt-espaco"></div>${rodape(e)}`);
    pag('local', `${titulo(g.local.titulo, O)}<div class="pt-espaco"></div>${icone('pin', O)}
      ${quadro(`<div class="pt-endereco">${esc(g.local.endereco || 'Seu endereço aqui')}</div>${g.local.referencia ? `<div class="pt-ref">${esc(g.local.referencia)}</div>` : ''}`)}
      <p class="pt-texto menor">Programe-se com antecedência para chegar no horário.</p><div class="pt-espaco"></div>${rodape(e)}`);
    // agendar: só o QR Code do link de agendamento (sem o endereço escrito, 1.52).
    const qr = window.PIX && window.PIX.qrSvg ? window.PIX.qrSvg(link) : '';
    pag('agendar', `${titulo(g.agendar.titulo, O)}<div class="pt-espaco"></div>${qr ? `<div class="pt-qr-link">${qr}</div>` : ''}
      <p class="pt-texto menor">${esc(g.agendar.texto)}</p><div class="pt-espaco"></div>${rodape(e)}`);
    pag('final', `<div class="pt-espaco"></div>${titulo(g.final.titulo, O)}<p class="pt-texto grande">${esc(g.final.texto)}</p><div class="pt-espaco"></div>${temFoto && g.final.foto ? foto(P.foto, 'pt-foto-redonda') : logo(e)}<div class="pt-assina" style="font-size:${Math.min(13, 165 / Math.max(1, nomeBonito(e.nome || e.profissional).length)).toFixed(1)}cqw">${esc(nomeBonito(e.nome || e.profissional))}</div>${divisor()}${e.whatsapp ? `<div class="pt-zap">${esc(foneBonito(e.whatsapp))}</div>` : ''}`);
    return out.join('');
  }
  // estrelaGrande: o enfeite da capa nos meses sem Natal.
  const estrelaGrande = (O) => { const g = 'sg' + (++uid); return `<svg class="pt-estrela" viewBox="0 0 200 200" aria-hidden="true"><defs>${ouroGrad(O, g)}</defs>${estrela(100, 100, 80, `url(#${g})`)}${estrela(160, 45, 16, O.claro)}${estrela(45, 160, 12, O.medio, .8)}</svg>`; };

  // ---------- editor ----------
  const campo = (rot, k, sub, val, tipo = 'input', linhas = 4) => `<label class="form-label small fw-600 mt-2 mb-1 d-block">${rot}</label>` + (tipo === 'textarea'
    ? `<textarea class="form-control" rows="${linhas}" data-k="${k}" data-sub="${sub}">${esc(val || '')}</textarea>`
    : `<input class="form-control" data-k="${k}" data-sub="${sub}" value="${esc(val || '')}">`);
  // secao: um item do "acordeão" (abre e fecha). A chavinha à esquerda liga
  // ou desliga a página no PDF; fica fora do botão para não abrir o item.
  const liga = (k, on, nome) => `<div class="form-check form-switch m-0 ps-5 pe-1"><input class="form-check-input" type="checkbox" data-k="${k}" data-sub="on" ${on ? 'checked' : ''} aria-label="Incluir a página ${nome}"></div>`;
  // chave(...): liga/desliga um detalhe da página (ex.: usar a foto). Sem
  // foto escolhida, fica desabilitada com a dica de escolher uma.
  const chave = (k, sub, on, rot, temFoto) => `<div class="form-check form-switch mt-3"><input class="form-check-input" type="checkbox" id="pt${k}${sub}" data-k="${k}" data-sub="${sub}" ${on ? 'checked' : ''} ${temFoto ? '' : 'disabled'}>
    <label class="form-check-label" for="pt${k}${sub}">${rot}${temFoto ? '' : ' <span class="muted small">(escolha sua foto lá em cima)</span>'}</label></div>`;
  function secao(id, nome, k, on, corpo) {
    return `<div class="accordion-item"><h2 class="accordion-header d-flex align-items-center">${liga(k, on, nome)}<button class="accordion-button collapsed ps-2" type="button" data-bs-toggle="collapse" data-bs-target="#pt-${id}">
      <span>${nome}</span></button></h2><div id="pt-${id}" class="accordion-collapse collapse" data-bs-parent="#ptAcc"><div class="accordion-body">${corpo}</div></div></div>`;
  }
  function editorHtml(e, P) {
    const g = P.paginas;
    const mesOpts = MESES.map((m, i) => `<option value="${i}" ${i === P.mes ? 'selected' : ''}>${m}</option>`).join('');
    return `<div class="card-db mb-3"><div class="row g-2">
        <div class="col-12"><label class="form-label small fw-600 mb-1">Modelo</label><select class="form-select" id="ptModelo">
          ${Object.entries(MODELOS).map(([k, m]) => `<option value="${k}" ${(P.modelo || 'agenda') === k ? 'selected' : ''}>${m.nome}</option>`).join('')}</select>
          <div class="small muted mt-1">Trocar o modelo liga as páginas certas e muda a capa. Seus textos continuam.</div></div>
        <div class="col-7"><label class="form-label small fw-600 mb-1">Mês do protocolo</label><select class="form-select" id="ptMes">${mesOpts}</select></div>
        <div class="col-5"><label class="form-label small fw-600 mb-1">Ano</label><input class="form-control" id="ptAno" type="number" value="${P.ano}"></div>
        <div class="col-12"><label class="form-label small fw-600 mb-1">Enfeites</label><select class="form-select" id="ptTema">
          <option value="" ${!P.tema ? 'selected' : ''}>Automático (Natal em dezembro na agenda e no fim de ano)</option><option value="natal" ${P.tema === 'natal' ? 'selected' : ''}>Natal: bolas, flocos e árvore dourada</option>
          <option value="elegante" ${P.tema === 'elegante' ? 'selected' : ''}>Elegante: só estrelinhas douradas</option>
          <option value="folhas" ${P.tema === 'folhas' ? 'selected' : ''}>Folhas: galhinhos dourados nos cantos</option>
          <option value="limpo" ${P.tema === 'limpo' ? 'selected' : ''}>Limpo: sem enfeites</option></select></div>
        <div class="col-12"><label class="form-label small fw-600 mb-1">Cores</label>
          <div class="pt-paletas" id="ptPaletas">${[['', 'Minhas cores', valida(e.cor_principal, '#B76E79'), valida(e.cor_destaque, '#C9A45C')], ...Object.entries(PALETAS).map(([k, x]) => [k, ...x])]
            .map(([k, nome, a, b]) => `<button type="button" data-paleta="${k}" class="${(P.paleta || '') === k ? 'ativo' : ''}" title="${nome}"><i style="background:linear-gradient(135deg, ${a} 50%, ${b} 50%)"></i><span>${nome}</span></button>`).join('')}</div></div></div>
        <div class="small muted mt-2">Logo, cores, horários, sinal e Pix vêm do seu cadastro. Para trocar a logo ou as cores, vá em <a href="#aparencia">Personalizar</a>.</div></div>
      <div class="card-db mb-3"><label class="form-label small fw-600 mb-1">Sua foto (opcional)</label>
        <div class="d-flex gap-3 align-items-center">
          ${P.foto ? foto(P.foto, 'pt-foto-mini') : '<div class="pt-foto-mini vazia"><i class="bi bi-person"></i></div>'}
          <div class="d-flex flex-wrap gap-2">
            <label class="btn btn-soft btn-sm mb-0"><i class="bi bi-camera me-1"></i>${P.foto ? 'Trocar foto' : 'Escolher foto'}<input type="file" accept="image/*" id="ptFotoArq" hidden></label>
            ${!P.foto && e.foto_url ? '<button class="btn btn-ghost btn-sm" id="ptFotoPerfil" type="button">Usar a foto do meu perfil</button>' : ''}
            ${P.foto ? '<button class="btn btn-ghost btn-sm" id="ptFotoTirar" type="button">Tirar</button>' : ''}</div></div>
        <div class="small muted mt-2">Uma foto sua em pé (de corpo inteiro ou da cintura para cima) fica linda na capa, em "Sobre mim" e no encerramento.</div></div>
      <div class="accordion pt-editor" id="ptAcc">
        ${secao('capa', 'Capa', 'capa', g.capa.on, campo('Frase de cima', 'capa', 'eyebrow', g.capa.eyebrow) + campo('Título da capa', 'capa', 'titulo', g.capa.titulo)
          + campo('Palavra em letra cursiva (vazio = nome do mês)', 'capa', 'script', g.capa.script) + chave('capa', 'foto', g.capa.foto, 'Usar minha foto na capa', P.foto))}
        ${secao('sobre', 'Sobre mim', 'sobre', g.sobre.on, campo('Título', 'sobre', 'titulo', g.sobre.titulo) + campo('Texto', 'sobre', 'texto', g.sobre.texto, 'textarea', 6))}
        ${secao('intro', 'Querida cliente', 'intro', g.intro.on, campo('Título', 'intro', 'titulo', g.intro.titulo) + campo('Texto', 'intro', 'texto', g.intro.texto, 'textarea', 7))}
        ${secao('sinal', 'Agendamento e sinal', 'sinal', g.sinal.on, campo('Título', 'sinal', 'titulo', g.sinal.titulo) + campo('Texto', 'sinal', 'texto', g.sinal.texto, 'textarea', 7)
          + campo('Destaque (opcional, ex.: Pagamento do sinal até 01/12)', 'sinal', 'destaque', g.sinal.destaque)
          + `<div class="form-check form-switch mt-3"><input class="form-check-input" type="checkbox" id="ptPix" data-k="sinal" data-sub="pix" ${g.sinal.pix ? 'checked' : ''}><label class="form-check-label" for="ptPix">Mostrar a chave Pix e o QR Code${e.pix_chave ? '' : ' (cadastre sua chave em Serviços → Sinal e Pix)'}</label></div>`)}
        ${secao('cancelamento', 'Política de cancelamento', 'cancelamento', g.cancelamento.on, campo('Título', 'cancelamento', 'titulo', g.cancelamento.titulo) + campo('Texto', 'cancelamento', 'texto', g.cancelamento.texto, 'textarea', 6))}
        ${secao('fixas', 'Clientes fixas e novas', 'fixas', g.fixas.on, campo('Título', 'fixas', 'titulo', g.fixas.titulo) + campo('Texto', 'fixas', 'texto', g.fixas.texto, 'textarea', 5))}
        ${secao('info', 'Informações e atraso', 'info', g.info.on, campo('Título', 'info', 'titulo', g.info.titulo) + campo('Regras (uma por linha)', 'info', 'itens', g.info.itens, 'textarea', 5) + campo('Política de atraso', 'info', 'atraso', g.info.atraso, 'textarea', 4))}
        ${secao('antes', 'Antes do atendimento', 'antes', g.antes.on, campo('Título', 'antes', 'titulo', g.antes.titulo) + campo('Orientações (uma por linha)', 'antes', 'itens', g.antes.itens, 'textarea', 6))}
        ${secao('cuidados', 'Cuidados pós-atendimento', 'cuidados', g.cuidados.on, campo('Título', 'cuidados', 'titulo', g.cuidados.titulo) + campo('Cuidados (um por linha)', 'cuidados', 'itens', g.cuidados.itens, 'textarea', 7))}
        ${secao('manutencao', 'Manutenção e garantia', 'manutencao', g.manutencao.on, campo('Título', 'manutencao', 'titulo', g.manutencao.titulo) + campo('Texto', 'manutencao', 'texto', g.manutencao.texto, 'textarea', 6))}
        ${secao('calendario', 'Calendário', 'calendario', g.calendario.on, `<div class="small muted mb-2">Toque num dia para marcar ou desmarcar "não haverá atendimento". Os dias em que você não trabalha já vêm marcados.</div><div class="pt-dias" id="ptDias"></div>`)}
        ${secao('adicionais', 'Horários adicionais', 'adicionais', g.adicionais.on, campo('Título', 'adicionais', 'titulo', g.adicionais.titulo) + campo('Horários (um por linha)', 'adicionais', 'horas', g.adicionais.horas, 'textarea', 3) + campo('Texto', 'adicionais', 'texto', g.adicionais.texto, 'textarea', 3))}
        ${secao('valores', 'Tabela de valores', 'valores', g.valores.on, campo('Título', 'valores', 'titulo', g.valores.titulo)
          + campo('Serviços (um por linha: Nome | Valor)', 'valores', 'itens', g.valores.itens, 'textarea', 8) + campo('Observação', 'valores', 'texto', g.valores.texto, 'textarea', 2))}
        ${secao('pagamento', 'Formas de pagamento', 'pagamento', g.pagamento.on, campo('Título', 'pagamento', 'titulo', g.pagamento.titulo)
          + ['pix:Pix', 'dinheiro:Dinheiro', 'cartao:Cartão'].map(s => { const [k, n] = s.split(':'); return `<div class="form-check form-check-inline mt-2"><input class="form-check-input" type="checkbox" id="ptF${k}" data-k="pagamento" data-sub="${k}" ${g.pagamento[k] ? 'checked' : ''}><label class="form-check-label" for="ptF${k}">${n}</label></div>`; }).join('')
          + campo('Observação', 'pagamento', 'texto', g.pagamento.texto, 'textarea', 3))}
        ${secao('local', 'Localização', 'local', g.local.on, campo('Título', 'local', 'titulo', g.local.titulo) + campo('Endereço', 'local', 'endereco', g.local.endereco) + campo('Referência (ex.: bairro, cidade, ponto de referência)', 'local', 'referencia', g.local.referencia))}
        ${secao('agendar', 'Agende pelo link (QR Code)', 'agendar', g.agendar.on, campo('Título', 'agendar', 'titulo', g.agendar.titulo) + campo('Texto', 'agendar', 'texto', g.agendar.texto, 'textarea', 3))}
        ${secao('final', 'Encerramento', 'final', g.final.on, campo('Título', 'final', 'titulo', g.final.titulo) + campo('Texto', 'final', 'texto', g.final.texto, 'textarea', 4)
          + chave('final', 'foto', g.final.foto, 'Usar minha foto no lugar da logo', P.foto))}
      </div>`;
  }

  // ---------- bibliotecas do PDF (carregadas só quando precisa) ----------
  const LIBS = [
    ['html2canvas', 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js', 'sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H'],
    ['jspdf', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js', 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk'],
  ];
  const carregarScript = (src, sri) => new Promise((ok, erro) => { const s = document.createElement('script'); s.src = src; s.integrity = sri; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => erro(new Error('Não consegui carregar o gerador de PDF. Confira a internet e tente de novo.')); document.head.appendChild(s); });
  async function libsPdf() { for (const [g, src, sri] of LIBS) { if (g === 'html2canvas' && window.html2canvas) continue; if (g === 'jspdf' && window.jspdf) continue; await carregarScript(src, sri); } }
  function fontes() {
    if (document.getElementById('ptFontes')) return;
    const l = document.createElement('link'); l.id = 'ptFontes'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Great+Vibes&family=Pinyon+Script&display=swap';
    document.head.appendChild(l);
  }

  // ---------- a tela ----------
  async function pagina(box, APP) {
    const e = APP.empresa;
    if (!e.protocolo) {
      box.innerHTML = `<div class="card-db vazio"><i class="bi bi-file-earmark-richtext"></i>O protocolo de atendimento está chegando!<br><small>Em breve você monta o seu e baixa em PDF para mandar às clientes.</small></div>`;
      return;
    }
    fontes();
    // serviços ativos (para a tabela de valores pronta)
    const { data: servs } = await sb.from('servicos').select('nome, preco, ordem').eq('empresa_id', e.id).eq('ativo', true).order('ordem').order('nome');
    const base = () => padrao(e, servs || []);
    const link = APP.linkAgendamento();
    let P = juntar(base(), e.protocolo);
    box.innerHTML = `
      <div class="pt-topo"><div><div class="fw-600" style="color:var(--plum)">Seu protocolo de atendimento</div>
        <div class="small muted">Mude o que quiser à esquerda. As páginas à direita se atualizam na hora.</div></div>
        <div class="d-flex gap-2 flex-wrap"><button class="btn btn-soft btn-sm" id="ptRestaurar"><i class="bi bi-arrow-counterclockwise me-1"></i>Voltar ao padrão</button>
          <button class="btn btn-rose" id="ptBaixar"><i class="bi bi-file-earmark-arrow-down me-1"></i>Baixar PDF</button></div></div>
      <div class="pt-grade"><div id="ptEditor"></div><div><div class="pt-paginas" id="ptPaginas"></div></div></div>`;
    let corP = cores(e, P.paleta);

    const desenhar = () => {
      const area = $('#ptPaginas');
      corP = cores(e, P.paleta);
      area.innerHTML = paginasHtml(e, P, corP, link);
      $$('.pt-pag', area).forEach(p => Object.entries(corP.vars).forEach(([k, v]) => p.style.setProperty(k, v)));
    };
    // diasEditor: o mini calendário do editor (tocar marca/desmarca "fechado").
    const diasEditor = () => {
      const c = P.paginas.calendario, total = new Date(P.ano, P.mes + 1, 0).getDate(), ini = new Date(P.ano, P.mes, 1).getDay();
      const iso = (d) => `${P.ano}-${String(P.mes + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const fechado = (d) => (c.fechados || []).includes(iso(d)) || (!diaAberto(e.horarios, iso(d)) && !(c.abertos || []).includes(iso(d)));
      let h = SEMANA.map(s => `<span>${s}</span>`).join('') + '<span></span>'.repeat(ini);
      for (let d = 1; d <= total; d++) h += `<button type="button" data-dia="${iso(d)}" class="${fechado(d) ? 'fechado' : ''}">${d}</button>`;
      $('#ptDias').innerHTML = h;
    };
    // salvar: guarda em empresas.protocolo, esperando 0,8 s depois da última mudança.
    let tempo = null;
    const salvar = () => { clearTimeout(tempo); tempo = setTimeout(async () => {
      const { error } = await sb.from('empresas').update({ protocolo: P }).eq('id', e.id);
      if (error) toast(erroPt(error), 'erro'); else e.protocolo = P;
    }, 800); };

    const montarEditor = () => {
      $('#ptEditor').innerHTML = editorHtml(e, P);
      diasEditor();
      // oninput (e não addEventListener): montarEditor roda de novo ao trocar
      // modelo ou foto, e assim não empilha o mesmo aviso várias vezes.
      $('#ptEditor').oninput = (ev) => {
        const t = ev.target; if (!t.dataset.k) return;
        P.paginas[t.dataset.k][t.dataset.sub] = t.type === 'checkbox' ? t.checked : t.value;
        desenhar(); salvar();
      };
      $('#ptMes').onchange = () => { P.mes = Number($('#ptMes').value); diasEditor(); desenhar(); salvar(); };
      $('#ptTema').onchange = () => { P.tema = $('#ptTema').value; desenhar(); salvar(); };
      $('#ptPaletas').onclick = (ev) => { const b = ev.target.closest('[data-paleta]'); if (!b) return; P.paleta = b.dataset.paleta;
        $$('#ptPaletas button').forEach(x => x.classList.toggle('ativo', x === b)); desenhar(); salvar(); };
      $('#ptModelo').onchange = () => {
        const m = MODELOS[$('#ptModelo').value]; P.modelo = $('#ptModelo').value;
        Object.keys(P.paginas).forEach(k => { P.paginas[k].on = m.paginas.includes(k); });
        Object.assign(P.paginas.capa, m.capa);
        montarEditor(); desenhar(); salvar();
        toast('Modelo aplicado! Confira as páginas.', 'ok');
      };
      // FOTO: reduzida (até 1400 px) e guardada no Storage; o endereço fica em P.foto.
      const usarFoto = (url) => { P.foto = url; if (url) { P.paginas.capa.foto = true; P.paginas.final.foto = true; } montarEditor(); desenhar(); salvar(); };
      $('#ptFotoArq').onchange = async (ev) => {
        const arq = ev.target.files[0]; if (!arq) return;
        const lb = ev.target.closest('label'); lb.classList.add('disabled'); lb.firstChild.className = 'spinner-border spinner-border-sm me-1';
        try { usarFoto(await APP.enviarImagem(arq, 'protocolo', { max: 1400 })); toast('Foto colocada no protocolo! 📸', 'ok'); }
        catch (er) { toast(erroPt(er), 'erro'); montarEditor(); }
      };
      if ($('#ptFotoPerfil')) $('#ptFotoPerfil').onclick = () => usarFoto(e.foto_url);
      if ($('#ptFotoTirar')) $('#ptFotoTirar').onclick = () => usarFoto('');
      $('#ptAno').onchange = () => { P.ano = Number($('#ptAno').value) || P.ano; diasEditor(); desenhar(); salvar(); };
      $('#ptDias').onclick = (ev) => {
        const b = ev.target.closest('[data-dia]'); if (!b) return;
        const c = P.paginas.calendario, d = b.dataset.dia;
        c.fechados = (c.fechados || []).filter(x => x !== d); c.abertos = (c.abertos || []).filter(x => x !== d);
        // Se estava fechado: abre (dia normal de folga vira "aberto"); se estava aberto: fecha.
        if (b.classList.contains('fechado')) { if (!diaAberto(e.horarios, d)) c.abertos.push(d); }
        else if (diaAberto(e.horarios, d)) c.fechados.push(d);
        diasEditor(); desenhar(); salvar();
      };
    };
    montarEditor(); desenhar();

    $('#ptRestaurar').onclick = () => {
      if (!$('#ptRestaurar').dataset.certeza) { $('#ptRestaurar').dataset.certeza = '1'; $('#ptRestaurar').innerHTML = '<i class="bi bi-exclamation-circle me-1"></i>Toque de novo para confirmar'; return; }
      P = { ...base(), foto: P.foto }; montarEditor(); desenhar(); salvar(); toast('Protocolo voltou ao padrão.', 'ok');
      delete $('#ptRestaurar').dataset.certeza; $('#ptRestaurar').innerHTML = '<i class="bi bi-arrow-counterclockwise me-1"></i>Voltar ao padrão';
    };

    // Baixar PDF: tira a "foto" de cada página ligada e junta num PDF de story.
    $('#ptBaixar').onclick = async () => {
      const btn = $('#ptBaixar'), txt = btn.innerHTML;
      btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Gerando o PDF…';
      try {
        await libsPdf();
        await document.fonts.ready;
        const pags = $$('.pt-pag:not(.fora)', $('#ptPaginas'));
        if (!pags.length) throw new Error('Ligue pelo menos uma página para baixar.');
        const pdf = new window.jspdf.jsPDF({ unit: 'px', format: [1080, 1920], orientation: 'portrait', hotfixes: ['px_scaling'] });
        for (let i = 0; i < pags.length; i++) {
          pags[i].classList.add('pt-captura');   // sem cantos arredondados e sem sombra na "foto"
          const canvas = await window.html2canvas(pags[i], { scale: 1080 / pags[i].offsetWidth, useCORS: true, backgroundColor: corP.vars['--pt-fundo'], logging: false });
          pags[i].classList.remove('pt-captura');
          if (i) pdf.addPage([1080, 1920], 'portrait');
          pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 1080, 1920);
        }
        pdf.save(`protocolo-${MESES[P.mes].toLowerCase()}-${P.ano}.pdf`);
        toast('PDF pronto! Confira nos seus downloads.', 'ok');
      } catch (er) { toast(erroPt(er), 'erro'); }
      btn.disabled = false; btn.innerHTML = txt;
    };
  }
})();
