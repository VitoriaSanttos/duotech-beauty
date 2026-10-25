/*
 * =====================================================================
 *  KIT DA PARCEIRA (tela "Parcerias" do /super)
 * =====================================================================
 * Para as instrutoras de cursos de beleza indicarem o DuoTech Beauty.
 * Você digita o nome da instrutora e a tela monta, na hora:
 *   - o link exclusivo dela (?origem=parceira-nome) e o QR Code desse link;
 *   - as artes: slide para a aula, story e cartão (para tirar print);
 *   - os textos prontos para ela copiar e mandar às alunas;
 *   - o roteiro do vídeo curto e da aula bônus;
 *   - o acordo de parceria, já com a comissão;
 *   - o link da PÁGINA DA PARCERIA (/parceria/), já com o nome dela, a
 *     comissão e o benefício: a apresentação para mandar depois da chamada.
 * Em cima, os RESULTADOS de cada parceira, contados nas "Interessadas"
 * (tabela leads): quem se cadastrou pelo link de cada uma, quantas estão
 * em teste, quantas assinaram e a comissão do mês.
 *
 * Quem chama: super.js, na troca de tela (#parcerias), passando os dados
 * que ele já carregou: KitParceira.render(caixa, { leads, studios, planos, sit }).
 * O QR Code usa a biblioteca qrcode-generator (window.qrcode), a mesma do Pix.
 */
window.KitParceira = (() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  // esc: protege o texto antes de pôr no HTML (um nome com "<" não vira código).
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const moeda = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  // slug('Juliana Alves') -> 'juliana-alves' (sem acento, minúsculas e hífens).
  const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'parceira';
  const primeiro = (s) => String(s || '').trim().split(/\s+/)[0] || 'sua instrutora';
  const PREFIXO = 'parceira-';
  const CURSO = { lash: 'extensão de cílios', unhas: 'unhas', sobrancelha: 'design de sobrancelhas', cabelo: 'cabelo', estetica: 'estética' };
  const PROF = { lash: 'lash designer', unhas: 'nail designer', sobrancelha: 'designer de sobrancelhas', cabelo: 'cabeleireira', estetica: 'esteticista' };
  const CAMPOS = ['kNome', 'kInsta', 'kCurso', 'kBeneficio', 'kComissao'];
  let textos = {};

  // qrSvg(texto): desenha o QR Code do link como SVG (quadradinhos escuros).
  function qrSvg(texto) {
    if (!window.qrcode) return '<p style="font-size:12px;padding:12px;text-align:center;margin:0">QR Code indisponível. Recarregue a página.</p>';
    const q = window.qrcode(0, 'M'); q.addData(texto); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR Code do link"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#4A2530"/></svg>`;
  }

  // bloco(id, titulo, texto): um cartão com o texto pronto e o botão Copiar.
  function bloco(id, titulo, texto) {
    textos[id] = texto;
    return `<div class="card-db kit-texto mb-3"><div class="kit-cab"><h3 class="kit-titulo">${titulo}</h3>
      <button class="btn btn-soft btn-sm" data-kcopiar="${id}"><i class="bi bi-clipboard me-1"></i>Copiar</button></div><pre>${esc(texto)}</pre></div>`;
  }

  // RESULTADOS: agrupa as interessadas cuja origem começa com "parceira-".
  // A comissão do mês = soma das mensalidades das que estão pagando × %.
  function resultados(ctx, pct) {
    const grupos = {};
    (ctx.leads || []).filter(l => String(l.origem || '').startsWith(PREFIXO)).forEach(l => {
      const k = l.origem.slice(PREFIXO.length);
      const g = grupos[k] = grupos[k] || { k, total: 0, teste: 0, pagando: 0, mensal: 0 };
      g.total++;
      const e = l.empresa_id && (ctx.studios || []).find(s => s.id === l.empresa_id);
      const st = e ? ctx.sit(e) : null;
      if (st === 'teste' || (!e && l.status === 'teste')) g.teste++;
      if (st === 'ativa') { g.pagando++; g.mensal += Number((ctx.planos[e.plano_id] || {}).preco || 0); }
    });
    const lista = Object.values(grupos).sort((a, b) => b.pagando - a.pagando || b.total - a.total);
    if (!lista.length) return `<div class="card-db vazio mb-3"><i class="bi bi-people"></i>Nenhuma aluna de parceira ainda.<br><small>Quando alguém se cadastrar pelo link de uma parceira, aparece aqui.</small></div>`;
    return `<div class="card-db mb-3 kit-tabela"><div class="kit-cab"><h3 class="kit-titulo">Resultados das parceiras</h3><span class="kit-sub">Comissão calculada com ${pct}%</span></div>
      <table class="kit-roteiro"><thead><tr><th>Parceira (link)</th><th>Cadastros</th><th>Em teste</th><th>Pagando</th><th>Comissão do mês</th></tr></thead><tbody>
      ${lista.map(g => `<tr><td>${esc(g.k)}</td><td>${g.total}</td><td>${g.teste}</td><td>${g.pagando}</td><td><b>${moeda(g.mensal * pct / 100)}</b></td></tr>`).join('')}
      </tbody></table></div>`;
  }

  // render(caixa, ctx): desenha a tela inteira. Os campos começam com um
  // exemplo; o último preenchimento fica lembrado neste aparelho.
  function render(box, ctx) {
    let salvo = {}; try { salvo = JSON.parse(localStorage.getItem('duo_kit_parceira') || '{}'); } catch (e) { /* sem armazenamento */ }
    // a comissão padrão passou de 20% para 5%: um 20 guardado do padrão antigo vira 5
    if (String(salvo.kComissao) === '20') salvo.kComissao = '5';
    const v = (k, padrao) => esc(salvo[k] ?? padrao);
    box.innerHTML = `
      <div id="kResultados"></div>
      <div class="card-db mb-3">
        <div class="kit-cab"><h3 class="kit-titulo">1. Dados da parceira</h3><span class="kit-sub">Começa com um exemplo: troque pelos dados reais</span></div>
        <div class="kit-campos">
          <label class="form-label m-0">Nome da instrutora<input class="form-control mt-1" id="kNome" value="${v('kNome', 'Camila Rocha')}" autocomplete="off"></label>
          <label class="form-label m-0">Instagram (sem @)<input class="form-control mt-1" id="kInsta" value="${v('kInsta', 'camilarocha.lash')}" autocomplete="off"></label>
          <label class="form-label m-0">Curso<select class="form-select mt-1" id="kCurso">${Object.entries(CURSO).map(([k, n]) => `<option value="${k}" ${(salvo.kCurso || 'lash') === k ? 'selected' : ''}>${n[0].toUpperCase() + n.slice(1)}</option>`).join('')}</select></label>
          <label class="form-label m-0">Benefício das alunas<input class="form-control mt-1" id="kBeneficio" value="${v('kBeneficio', '14 dias grátis para testar')}" autocomplete="off"></label>
          <label class="form-label m-0">Comissão (%)<input class="form-control mt-1" id="kComissao" type="number" min="1" max="50" value="${v('kComissao', '5')}" inputmode="numeric"></label>
        </div>
        <div class="kit-link"><code id="kLink"></code><button class="btn btn-rose btn-sm" data-kcopiar="link"><i class="bi bi-clipboard me-1"></i>Copiar link</button></div>
        <div class="kit-sub mt-2">Quem se cadastrar por este link aparece em Interessadas com "veio de parceira-…" e entra nos resultados acima. O teste das alunas é o teste grátis normal do sistema: não precisa ajustar nada.</div>
      </div>

      <div class="card-db mb-3">
        <div class="kit-cab"><h3 class="kit-titulo">Página da parceria (para apresentar)</h3><span class="kit-sub">Mande para a instrutora antes ou depois da chamada</span></div>
        <div class="kit-sub">Explica como funciona, o que ela e as alunas ganham, tem a calculadora de comissão e o botão para ela te chamar no WhatsApp. Já vai com o nome dela, a comissão e o benefício acima.</div>
        <div class="kit-link"><code id="kPagina"></code>
          <button class="btn btn-rose btn-sm" data-kcopiar="pagina"><i class="bi bi-clipboard me-1"></i>Copiar</button>
          <a class="btn btn-soft btn-sm" id="kPaginaAbrir" target="_blank" rel="noopener"><i class="bi bi-box-arrow-up-right me-1"></i>Abrir</a>
          <a class="btn btn-wa btn-sm" id="kPaginaWa" target="_blank" rel="noopener"><i class="bi bi-whatsapp me-1"></i>Mandar</a></div>
      </div>

      <div class="card-db mb-3">
        <div class="kit-cab"><h3 class="kit-titulo">2. Slide para a aula</h3><span class="kit-sub">16:9 · tire um print para mandar</span></div>
        <div class="kit-peca kit-slide">
          <div class="esq">
            <div class="kit-logo"><img src="/icons/icon-192.png" alt=""><span>DuoTech <b>Beauty</b></span></div>
            <div class="titulo">Sua agenda pronta <em>desde a primeira cliente</em></div>
            <ul><li>As clientes marcam sozinhas pelo seu link, 24 horas</li><li>Lembrete para a cliente não esquecer o horário</li>
              <li>Sinal pelo Pix para acabar com as faltas</li><li>Financeiro e clientes organizados no celular</li></ul>
            <div class="beneficio">Exclusivo para alunas de <b data-k="nome"></b>: <span data-k="beneficio"></span></div>
          </div>
          <div class="dir"><div class="kit-qr" data-kqr></div><p>Aponte a câmera do celular</p><div class="url" data-k="curto"></div></div>
        </div>
      </div>

      <div class="card-db mb-3">
        <div class="kit-cab"><h3 class="kit-titulo">3. Story e cartão</h3><span class="kit-sub">Story com a figurinha de link · cartão para entregar com o certificado</span></div>
        <div class="kit-duas">
          <div class="kit-peca kit-story">
            <div class="kit-logo"><img src="/icons/icon-192.png" alt=""><span>DuoTech <b>Beauty</b></span></div>
            <div class="chamada"><span class="eyebrow">Alunas da <span data-k="pn"></span></span>
              <div class="titulo">Comece a atender já com a agenda organizada</div>
              <p class="texto">Link de agendamento, lembrete e sinal pelo Pix. Benefício exclusivo para quem fez o curso: <b data-k="beneficio"></b>.</p></div>
            <div class="kit-qr" data-kqr></div>
            <div class="rodape"><b>Toque no link deste story</b><span>ou aponte a câmera para o código</span></div>
          </div>
          <div class="kit-peca kit-cartao">
            <div class="kit-logo"><img src="/icons/icon-192.png" alt=""><span>DuoTech <b>Beauty</b></span></div>
            <div class="meio"><div><div class="titulo">Parabéns, <em>agora é com você!</em></div>
              <p class="sub">Monte sua agenda com o sistema que a <span data-k="pn"></span> indica: <b data-k="beneficio"></b>.</p></div>
              <div class="kit-qr" data-kqr></div></div>
            <div class="pe" data-k="curto"></div>
          </div>
        </div>
      </div>

      <h3 class="kit-titulo mb-2">4. Textos prontos</h3>
      <div id="kTextos"></div>

      <div class="card-db mb-3 kit-tabela"><div class="kit-cab"><h3 class="kit-titulo">5. Roteiro do vídeo curto (30 segundos)</h3><span class="kit-sub">A instrutora grava no celular, na vertical</span></div>
        <table class="kit-roteiro"><thead><tr><th>Tempo</th><th>O que aparece</th><th>O que ela fala</th></tr></thead><tbody id="kVideo"></tbody></table></div>
      <div class="card-db mb-3 kit-tabela"><div class="kit-cab"><h3 class="kit-titulo">6. Aula bônus (15 minutos)</h3><span class="kit-sub">Você grava uma vez ou dá ao vivo para a turma</span></div>
        <table class="kit-roteiro"><thead><tr><th>Tempo</th><th>Bloco</th><th>Conteúdo</th></tr></thead><tbody id="kAula"></tbody></table></div>

      <h3 class="kit-titulo mb-2">7. Acordo de parceria</h3>
      <div id="kAcordo"></div>

      <div class="card-db mb-3"><h3 class="kit-titulo mb-2">8. Para entregar à parceira</h3>
        <ul class="mb-0 small"><li>R$ 10 de desconto na mensalidade dela (em Studios → editar → "Desconto na mensalidade")</li><li>O link exclusivo e o QR Code (item 1)</li>
          <li>O slide, o story e o cartão (itens 2 e 3), em print</li><li>Os textos prontos (item 4) e o roteiro do vídeo (item 5)</li>
          <li>A data da aula bônus com a turma (item 6)</li><li>O acordo com o "de acordo" dela no WhatsApp (item 7)</li></ul></div>`;

    const atualizar = () => preencher(box, ctx);
    CAMPOS.forEach(k => $('#' + k, box).addEventListener('input', atualizar));
    $('#kCurso', box).addEventListener('change', atualizar);
    box.onclick = async (ev) => {
      const b = ev.target.closest('[data-kcopiar]'); if (!b) return;
      const t = textos[b.dataset.kcopiar] || '';
      try { await navigator.clipboard.writeText(t); window.DB.toast('Copiado!', 'ok'); }
      catch (e) { window.DB.toast('Não consegui copiar: selecione o texto e copie.', 'info'); }
    };
    atualizar();
  }

  // preencher: lê os campos e atualiza link, QR, artes, textos e resultados.
  function preencher(box, ctx) {
    const val = (k) => $('#' + k, box).value.trim();
    const nome = val('kNome') || 'Instrutora', insta = val('kInsta').replace(/^@/, '');
    const curso = CURSO[val('kCurso')] || 'beleza', prof = PROF[val('kCurso')] || 'profissional da beleza';
    const beneficio = val('kBeneficio') || '14 dias grátis para testar';
    const pct = Number(val('kComissao')) || 5;
    const link = location.origin + '/?origem=' + PREFIXO + slug(nome);
    const pn = primeiro(nome);
    try { const s = {}; CAMPOS.forEach(k => s[k] = $('#' + k, box).value); localStorage.setItem('duo_kit_parceira', JSON.stringify(s)); } catch (e) { /* sem armazenamento */ }

    // página da parceria: o nome, a comissão e o benefício vão no endereço
    const pagina = `${location.origin}/parceria/?nome=${encodeURIComponent(nome)}&c=${pct}&b=${encodeURIComponent(beneficio)}`;
    textos = { link, pagina };
    $('#kLink', box).textContent = link;
    $('#kPagina', box).textContent = pagina;
    $('#kPaginaAbrir', box).href = pagina;
    $('#kPaginaWa', box).href = 'https://wa.me/?text=' + encodeURIComponent(`Oi, ${pn}! Como combinamos, aqui está a proposta de parceria do DuoTech Beauty, com tudo explicadinho e a conta de quanto você pode ganhar 💖\n${pagina}`);
    box.querySelectorAll('[data-k="nome"]').forEach(e => e.textContent = nome);
    box.querySelectorAll('[data-k="pn"]').forEach(e => e.textContent = pn);
    box.querySelectorAll('[data-k="beneficio"]').forEach(e => e.textContent = beneficio);
    box.querySelectorAll('[data-k="curto"]').forEach(e => e.textContent = link.replace(/^https?:\/\//, ''));
    const svg = qrSvg(link);
    box.querySelectorAll('[data-kqr]').forEach(e => e.innerHTML = svg);
    $('#kResultados', box).innerHTML = resultados(ctx, pct);

    $('#kTextos', box).innerHTML =
      bloco('grupo', 'Mensagem para o grupo das alunas',
`Meninas, um presente para vocês começarem com o pé direito! 💖

No começo, o que mais faz a gente perder cliente é a demora para responder no WhatsApp e a falta sem aviso. Por isso indico para vocês o DuoTech Beauty, um sistema de agendamento feito para quem é da beleza:

✅ A cliente marca sozinha pelo seu link, a qualquer hora
✅ Lembrete para ela não esquecer o horário
✅ Sinal pelo Pix para acabar com as faltas
✅ Clientes e financeiro organizados no celular

Como vocês são minhas alunas, têm um benefício exclusivo: ${beneficio}.

Cadastrem-se por este link: ${link}

Qualquer dúvida, a equipe da DuoTech ajuda a configurar tudo pelo WhatsApp.`) +
      bloco('legenda', 'Legenda para post no feed',
`Saiu do curso? Agora é hora de organizar a agenda! 📅

Indico para minhas alunas de ${curso} o sistema que deixa tudo pronto desde a primeira cliente: link de agendamento, lembrete e sinal pelo Pix contra faltas.

🎁 Benefício exclusivo para quem fez o curso comigo: ${beneficio}.

O link está na bio${insta ? ' (@' + insta + ')' : ''} e nos destaques. Me conta nos comentários: você já cobra sinal das suas clientes?`) +
      bloco('story', 'Texto para o story (com a figurinha de link)',
`Alunas, isso é para vocês 👇
Benefício exclusivo: ${beneficio} no sistema de agendamento que eu indico.
Toque no link e comece a atender organizada!

Link para a figurinha: ${link}`) +
      bloco('fala', 'Fala para o fim da aula (30 segundos)',
`Antes de vocês irem: técnica vocês já têm. O que faz uma ${prof} crescer é não perder cliente. Por isso eu indico um sistema de agendamento: a cliente marca sozinha pelo seu link, recebe lembrete, e vocês podem cobrar sinal pelo Pix para não ter falta. Como alunas, vocês têm ${beneficio}. É só apontar a câmera para o QR Code do slide.`) +
      bloco('individual', 'Mensagem individual para uma aluna',
`Oi, [nome da aluna]! Foi um prazer ter você no curso de ${curso} 💖

Lembra do sistema de agendamento que comentei? Você tem ${beneficio}. O cadastro é por aqui: ${link}

Se precisar de ajuda para configurar, a equipe da DuoTech te chama no WhatsApp.`);

    const linhas = (l) => l.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('');
    $('#kVideo', box).innerHTML = linhas([
      ['0–3 s', 'Ela de frente para a câmera', '"Saiu do curso e não sabe como organizar a agenda? Olha isso."'],
      ['3–12 s', 'Tela do celular: o link de agendamento sendo usado', '"Minha cliente marca sozinha pelo link, a qualquer hora, e eu não preciso parar o atendimento para responder."'],
      ['12–20 s', 'Tela: o sinal pelo Pix e a agenda do dia', '"Ela paga o sinal pelo Pix na hora de marcar, e quem paga sinal não falta à toa."'],
      ['20–27 s', 'Ela de frente, com o QR Code ou o link na tela', `"Para minhas alunas: ${beneficio}. O link está aqui."`],
      ['27–30 s', 'Logo do DuoTech Beauty', '"Comece organizada desde a primeira cliente."'],
    ]);
    $('#kAula', box).innerHTML = linhas([
      ['0–2 min', 'Abertura', 'Apresentação. A pergunta: "Quantas clientes vocês acham que vão perder no primeiro mês por falta ou por demora para responder?"'],
      ['2–5 min', 'O problema', 'Os três vilões da agenda: falta sem aviso, WhatsApp lotado e horário vago que ninguém fica sabendo. Quanto custa uma falta: o valor do serviço mais o horário que não volta.'],
      ['5–9 min', 'O método', `Como montar a agenda: horários fixos, tempo de cada serviço com intervalo, política de sinal (por exemplo, 30% para marcar) e mensagem de confirmação na véspera. Vale para qualquer ${prof}, com ou sem sistema.`],
      ['9–13 min', 'Na prática', 'Tela compartilhada: cadastrar um serviço, gerar o link, uma cliente marcando e pagando o sinal, a agenda do dia. Use a demonstração (/demo) para não expor dados de clientes reais.'],
      ['13–15 min', 'Fechamento', `O benefício das alunas de ${nome}: ${beneficio}. Mostrar o QR Code do slide e deixar 1 minuto para cadastrarem ali mesmo.`],
    ]);

    $('#kAcordo', box).innerHTML = bloco('acordo', 'Acordo de parceria (resumo para mandar por escrito)',
`Parceria DuoTech Beauty e ${nome}

1. ${nome} indica o DuoTech Beauty para suas alunas usando o link exclusivo: ${link}
2. As alunas que se cadastrarem por esse link recebem: ${beneficio}.
3. ${nome} recebe ${pct}% da mensalidade de cada aluna indicada, enquanto a aluna estiver pagando. O valor é pago por Pix até o dia 10 de cada mês, com um relatório das alunas que testaram e das que estão pagando.
4. A comissão vale só para alunas que vieram pelo link exclusivo e estão com a mensalidade em dia.
5. ${nome} tem R$ 10 de desconto na mensalidade do plano dela enquanto a parceria estiver ativa.
6. ${nome} não promete recursos que o sistema não tem e não envia mensagens em massa em nome da DuoTech.
7. Qualquer uma das partes pode encerrar a parceria com um aviso de 30 dias. As comissões das alunas que já estão pagando continuam até o fim desse aviso.

De acordo: ________________________     Data: ___/___/______`);
  }

  return { render };
})();
