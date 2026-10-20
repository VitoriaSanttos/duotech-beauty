// =====================================================================
//  Recibo bonito — imagem com a logo e as cores do studio, para mandar
//  no WhatsApp da cliente (ou como texto, se o celular não compartilhar
//  imagem). Usado ao concluir um atendimento e ao vender um pacote. (1.15)
// =====================================================================
/*
 * ---------------------------------------------------------------------
 *  PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------------------------------------------------
 *  Ele monta o RECIBO da cliente. Existem duas versões do mesmo recibo:
 *    1) uma IMAGEM bonita (PNG) com a logo e as cores do studio;
 *    2) um TEXTO simples com emojis, para mandar no WhatsApp quando o
 *       celular não consegue compartilhar a imagem.
 *
 *  Onde aparece na tela: numa janelinha (modal) chamada "Recibo · Nome",
 *  que abre depois de concluir um atendimento na Agenda (app/agenda.js)
 *  e depois de vender um pacote (PACOTES). Na janela há 3 botões:
 *  "Baixar", "Mandar como texto" e "Enviar imagem".
 *
 *  Tabelas do banco: NENHUMA. Este arquivo não lê nem grava no Supabase.
 *  Quem chama já entrega todos os dados prontos (cliente, itens, total...).
 *
 *  Arquivos que ele usa:
 *    - window.DB (js/base.js): ferramentas comuns, como $ (achar um
 *      elemento na tela), esc (proteger texto), moeda (formatar R$),
 *      toast (aviso rápido), linkWa (link do WhatsApp), dataBR, corSegura.
 *    - app (o objeto APP de app/app.js): traz app.empresa (nome, logo e
 *      cores do studio) e app.linkAgendamento() (link de agendar online).
 *
 *  O que ele oferece para os outros arquivos: window.RECIBO = { abrir, texto }.
 *
 *  MAPA DO ARQUIVO
 *    1. Preparação (atalhos e "remendo" do roundRect para celulares antigos)
 *    2. texto()       -> recibo em texto para WhatsApp
 *    3. carregarImg() -> baixa a logo para desenhar
 *    4. imagem()      -> desenha o recibo num "canvas" e vira PNG
 *    5. abrir()       -> mostra a janela e liga os botões
 * ---------------------------------------------------------------------
 */
// Tudo fica dentro de "(function () { ... })();". Isso é uma função que
// se executa sozinha na hora. Serve como uma "caixa": as variáveis daqui
// de dentro não se misturam com as de outros arquivos.
(function () {
  // D é só um apelido curto para window.DB (as ferramentas de js/base.js).
  const D = window.DB;
  // As chaves { } "desmontam" o objeto: pegamos só as ferramentas que vamos usar.
  const { $, esc, moeda, toast, linkWa } = D;
  // pn = "primeiro nome". Ex.: pn('Ana Paula Souza') devolve 'Ana'.
  const pn = (n) => (n || '').split(' ')[0];
  // navegadores antigos sem roundRect
  if (window.CanvasRenderingContext2D && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r);
      this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); return this;
    };
  }
  // FORMA traduz o código da forma de pagamento salvo no banco para um
  // nome bonito. Ex.: 'cartao_credito' vira 'Cartão de crédito'.
  const FORMA = { pix: 'Pix', dinheiro: 'Dinheiro', cartao_credito: 'Cartão de crédito', cartao_debito: 'Cartão de débito', cortesia: 'Cortesia' };

  // r = { tipo, numero, data, cliente, whatsapp, itens: [{ nome, valor }], desconto, total, forma, pago, pacote: { descricao, restam, total } }
  // texto(app, r): monta o recibo em TEXTO, pronto para o WhatsApp.
  //   Recebe: app (dados do studio) e r (os dados do recibo, ver acima).
  //   Devolve: uma string com várias linhas. Os *asteriscos* deixam a
  //   palavra em negrito no WhatsApp.
  //   Exemplo: "🧾 *Recibo · Studio Bella*", "👤 Ana", "• Design: R$ 50,00"...
  function texto(app, r) {
    const e = app.empresa;
    // Montamos uma LISTA de linhas. As linhas opcionais (desconto, pacote,
    // link) viram null quando não existem; o .filter() no fim tira os null
    // e o .join('\n') cola tudo, uma linha embaixo da outra.
    // O "...r.itens.map(...)" espalha cada serviço como uma linha "• nome: valor".
    return [`🧾 *Recibo · ${e.nome}*`, '',
      `👤 ${r.cliente}`, `📅 ${D.dataBR(r.data)}`, '',
      ...r.itens.map(i => `• ${i.nome}: ${moeda(i.valor)}`),
      r.desconto > 0 ? `• Desconto: -${moeda(r.desconto)}` : null,
      `*Total: ${moeda(r.total)}*${r.forma ? ` (${FORMA[r.forma] || r.forma}${r.pago === false ? ', a receber' : ''})` : ''}`,
      r.pacote ? `\n📦 ${r.pacote.descricao}: restam *${r.pacote.restam} de ${r.pacote.total}* sessões` : null,
      '', 'Obrigada pela preferência! 💖', app.linkAgendamento ? `Agende o próximo: ${app.linkAgendamento()}` : null,
    ].filter(x => x !== null).join('\n');
  }

  // carregarImg(url): baixa uma imagem (a logo) para podermos desenhá-la.
  //   Devolve uma Promise. Promise é uma "promessa de resposta futura":
  //   a imagem demora um pouco para chegar, então o código espera (await)
  //   e recebe a imagem pronta, ou null se não deu certo.
  //   Ela NUNCA dá erro: se a logo falhar, o recibo sai com a inicial do nome.
  const carregarImg = (url) => new Promise((ok) => {
    if (!url) return ok(null);
    const i = new Image(); i.crossOrigin = 'anonymous';
    i.onload = () => ok(i); i.onerror = () => ok(null);
    i.src = url;
  });

  // imagem(app, r): DESENHA o recibo como figura e devolve um arquivo PNG.
  //   Recebe: app (studio) e r (dados do recibo).
  //   Devolve: um "Blob" (o arquivo de imagem guardado na memória).
  //   Como funciona: usamos um <canvas>, que é uma "folha em branco" onde o
  //   código pinta retângulos, textos e imagens por coordenadas (x, y).
  //   x = distância da esquerda, y = distância do topo, em pixels.
  //   "async" quer dizer que a função tem partes que precisam ESPERAR
  //   (await), como carregar a fonte e a logo, sem travar a tela.
  async function imagem(app, r) {
    // Cores do studio. corSegura usa uma cor reserva se a cadastrada for inválida.
    const e = app.empresa, cor = D.corSegura(e.cor_principal, '#B76E79'), cor2 = D.corSegura(e.cor_destaque, '#C9A45C');
    // W = largura e H = altura da imagem. A altura CRESCE conforme a
    // quantidade de serviços (64px por linha), se tem desconto e se tem pacote.
    const W = 900, H = 880 + (r.itens.length + (r.desconto > 0 ? 1 : 0)) * 64 + (r.forma ? 0 : -50) + (r.pacote ? 170 : 0);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    // x é o "pincel" do canvas: tudo que desenhamos passa por ele.
    const x = cv.getContext('2d');
    // Promise.all espera VÁRIAS coisas ao mesmo tempo (aqui, os 4 pesos da
    // fonte Poppins). Se a fonte não carregar, o catch ignora e segue.
    try { await Promise.all([400, 500, 600, 700].map(w => document.fonts.load(`${w} 28px Poppins`))); } catch (er) {}
    // F(tamanho, peso) monta a descrição da fonte. Ex.: F(38, 700) = Poppins 38px negrito.
    const F = (p, w = 400) => `${w} ${p}px Poppins, system-ui, sans-serif`;
    // fundo e faixa de cima
    x.fillStyle = '#FBF6F3'; x.fillRect(0, 0, W, H);
    const g = x.createLinearGradient(0, 0, W, 260); g.addColorStop(0, cor); g.addColorStop(1, cor2);
    x.fillStyle = g; x.fillRect(0, 0, W, 260);
    // cartão
    const cx = 50, cy = 170, cw = W - 100, ch = H - 220;
    x.fillStyle = '#FFFFFF'; x.shadowColor = 'rgba(74,37,48,.18)'; x.shadowBlur = 40; x.shadowOffsetY = 12;
    x.beginPath(); x.roundRect(cx, cy, cw, ch, 36); x.fill(); x.shadowColor = 'transparent';
    // logo
    // Desenha um círculo branco e usa clip() como "tesoura": o que for
    // pintado depois só aparece dentro do círculo. save()/restore()
    // guardam e devolvem o pincel ao normal depois.
    // Sem logo, aparece a primeira letra do nome do studio no lugar.
    const logo = await carregarImg(e.logo_url || e.foto_url);
    x.save(); x.beginPath(); x.arc(W / 2, cy, 70, 0, Math.PI * 2); x.fillStyle = '#FFFFFF'; x.fill();
    x.lineWidth = 8; x.strokeStyle = '#FFFFFF'; x.stroke(); x.clip();
    if (logo) { const s = Math.min(140 / logo.width, 140 / logo.height) * (e.logo_url ? 0.85 : 1.2); x.drawImage(logo, W / 2 - logo.width * s / 2, cy - logo.height * s / 2, logo.width * s, logo.height * s); }
    else { x.fillStyle = cor; x.font = F(64, 700); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText((e.nome || '?').trim()[0].toUpperCase(), W / 2, cy + 4); }
    x.restore();
    // cabeçalho
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillStyle = '#4A2530'; x.font = F(38, 700); x.fillText(e.nome, W / 2, cy + 130, cw - 60);
    x.fillStyle = '#8C7A7E'; x.font = F(26, 500);
    x.fillText(`RECIBO${r.numero ? ' Nº ' + r.numero : ''} · ${D.dataBR(r.data)}`, W / 2, cy + 175);
    // cliente
    let y = cy + 250;
    x.textAlign = 'left'; x.fillStyle = '#8C7A7E'; x.font = F(24, 500); x.fillText('Cliente', cx + 50, y);
    x.fillStyle = '#3B2A2E'; x.font = F(32, 600); x.fillText(r.cliente, cx + 50, y + 42, cw - 100);
    y += 90;
    x.strokeStyle = '#EEE2DC'; x.lineWidth = 2; x.setLineDash([10, 10]); x.beginPath(); x.moveTo(cx + 50, y); x.lineTo(cx + cw - 50, y); x.stroke(); x.setLineDash([]);
    // itens
    // "y" funciona como o cursor de uma máquina de escrever: depois de cada
    // linha desenhada, ele desce um pouco (y += ...).
    y += 60;
    // linha(esquerda, direita): escreve o nome do serviço à esquerda e o
    // valor à direita, na mesma altura, e já desce o cursor 64px.
    const linha = (esq, dir, cEsq = '#3B2A2E', peso = 500) => {
      x.textAlign = 'left'; x.fillStyle = cEsq; x.font = F(28, peso); x.fillText(esq, cx + 50, y, cw - 320);
      x.textAlign = 'right'; x.fillText(dir, cx + cw - 50, y); y += 64;
    };
    r.itens.forEach(i => linha(i.nome, moeda(i.valor)));
    if (r.desconto > 0) linha('Desconto', '- ' + moeda(r.desconto), '#2F7A5A');
    // total
    y += 10;
    x.fillStyle = '#F4EAE5'; x.beginPath(); x.roundRect(cx + 30, y - 52, cw - 60, 92, 22); x.fill();
    x.textAlign = 'left'; x.fillStyle = '#4A2530'; x.font = F(32, 700); x.fillText('Total', cx + 60, y + 6);
    x.textAlign = 'right'; x.fillStyle = cor; x.font = F(40, 700); x.fillText(moeda(r.total), cx + cw - 60, y + 8);
    y += 90;
    if (r.forma) { x.textAlign = 'center'; x.fillStyle = '#8C7A7E'; x.font = F(24, 500);
      x.fillText(`Pago em ${FORMA[r.forma] || r.forma}${r.pago === false ? ' · a receber' : ''}`, W / 2, y); y += 50; }
    // pacote
    // Se o atendimento usou um pacote, mostramos uma barrinha de progresso
    // (parte pintada = sessões já usadas). Isso ajuda a cliente a ver quanto
    // falta e lembra de renovar o pacote quando estiver acabando.
    if (r.pacote) {
      y += 20; x.textAlign = 'left'; x.fillStyle = '#4A2530'; x.font = F(26, 600); x.fillText('📦 ' + r.pacote.descricao, cx + 50, y, cw - 100);
      y += 40; const bw = cw - 100, usadas = r.pacote.total - r.pacote.restam;
      x.fillStyle = '#F4EAE5'; x.beginPath(); x.roundRect(cx + 50, y, bw, 16, 8); x.fill();
      x.fillStyle = cor; x.beginPath(); x.roundRect(cx + 50, y, Math.max(16, bw * usadas / r.pacote.total), 16, 8); x.fill();
      y += 50; x.fillStyle = '#8C7A7E'; x.font = F(24, 500); x.fillText(`Restam ${r.pacote.restam} de ${r.pacote.total} sessões`, cx + 50, y);
      y += 30;
    }
    // rodapé
    x.textAlign = 'center'; x.fillStyle = '#4A2530'; x.font = F(30, 600); x.fillText('Obrigada pela preferência!', W / 2, H - 140);
    x.fillStyle = '#8C7A7E'; x.font = F(22, 400);
    if (app.linkAgendamento) x.fillText('Agende o próximo: ' + app.linkAgendamento().replace(/^https?:\/\//, ''), W / 2, H - 100, cw - 60);
    // toBlob transforma o desenho do canvas num arquivo PNG de verdade.
    return await new Promise(ok => cv.toBlob(ok, 'image/png'));
  }

  // abrir(app, r): é a função que os outros arquivos chamam.
  //   Exemplo real: ao concluir o atendimento da Ana na Agenda, o sistema
  //   chama RECIBO.abrir(APP, { cliente: 'Ana Souza', itens: [...], total: 120, ... }).
  //   O que faz: cria a janela (se ainda não existir), mostra um "esqueleto"
  //   cinza enquanto desenha, depois troca pela imagem pronta e liga os botões.
  //   Não devolve nada útil; o resultado é a janela aberta na tela.
  async function abrir(app, r) {
    // A janela só é criada na primeira vez; nas próximas, reaproveitamos.
    if (!$('#mRecibo')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mRecibo" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable"></div></div>');
    $('#mRecibo .modal-dialog').innerHTML = `<div class="modal-content">
      <div class="modal-header"><h5 class="modal-title"><i class="bi bi-receipt me-1" style="color:var(--rose)"></i>Recibo · ${esc(pn(r.cliente))}</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body text-center"><div class="esqueleto" style="height:420px" id="recPrev"></div></div>
      <div class="modal-footer flex-wrap">
        <button type="button" class="btn btn-ghost btn-sm me-auto" id="recBaixar"><i class="bi bi-download me-1"></i>Baixar</button>
        ${r.whatsapp ? '<a class="btn btn-soft btn-sm" id="recTexto" target="_blank" rel="noopener"><i class="bi bi-chat-text me-1"></i>Mandar como texto</a>' : ''}
        <button type="button" class="btn btn-wa" id="recEnviar"><i class="bi bi-whatsapp me-1"></i>Enviar imagem</button>
      </div></div>`;
    // bootstrap.Modal é a biblioteca Bootstrap abrindo a janela por cima da tela.
    bootstrap.Modal.getOrCreateInstance('#mRecibo').show();
    // O botão "Mandar como texto" vira um link do WhatsApp (linkWa) com o
    // número da cliente e o texto do recibo já escrito.
    const txt = texto(app, r);
    if ($('#recTexto')) $('#recTexto').href = linkWa(r.whatsapp, txt);
    // Tentamos desenhar a imagem. Se der erro (celular muito antigo, por
    // exemplo), mostramos o recibo em texto e escondemos os botões de imagem.
    let blob = null;
    try { blob = await imagem(app, r); } catch (er) { console.error(er); }
    if (!blob) { $('#recPrev').outerHTML = `<pre class="text-start small" style="white-space:pre-wrap">${esc(txt)}</pre>`; $('#recEnviar').classList.add('d-none'); $('#recBaixar').classList.add('d-none'); return; }
    // createObjectURL cria um endereço temporário para a imagem que está na
    // memória, para podermos mostrá-la numa tag <img>.
    const url = URL.createObjectURL(blob);
    $('#recPrev').outerHTML = `<img src="${url}" alt="Recibo" style="width:100%;max-width:420px;border-radius:18px;box-shadow:var(--shadow)">`;
    // Nome do arquivo sem acentos nem espaços. Ex.: "recibo-ana-souza.png".
    const nome = `recibo-${(r.cliente || 'cliente').toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.png`;
    const arquivo = new File([blob], nome, { type: 'image/png' });
    const baixar = () => { const a = document.createElement('a'); a.href = url; a.download = nome; a.click(); };
    $('#recBaixar').onclick = baixar;
    // Botão "Enviar imagem":
    //  - No CELULAR: navigator.share abre a lista de compartilhar do próprio
    //    aparelho (onde a profissional escolhe o WhatsApp e a cliente).
    //    Se ela desistir (AbortError), não fazemos mais nada.
    //  - No COMPUTADOR (que não compartilha arquivos): baixamos a imagem e
    //    abrimos a conversa com window.open, para ela anexar manualmente.
    $('#recEnviar').onclick = async () => {
      if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
        try { await navigator.share({ files: [arquivo], text: `Seu recibo · ${app.empresa.nome} 💖` }); return; } catch (er) { if (er.name === 'AbortError') return; }
      }
      // computador: baixa a imagem e abre a conversa para anexar
      baixar();
      toast('Imagem baixada! Anexe na conversa do WhatsApp que vai abrir.', 'info');
      if (r.whatsapp) window.open(linkWa(r.whatsapp, `Oi, ${pn(r.cliente)}! Segue o seu recibo 💖`), '_blank');
    };
  }

  // "Publica" as funções para os outros arquivos usarem: RECIBO.abrir(...) e RECIBO.texto(...).
  window.RECIBO = { abrir, texto };
})();
