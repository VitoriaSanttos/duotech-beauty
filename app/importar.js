/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * É a IMPORTAÇÃO DE CLIENTES: trazer de uma vez as clientes que a
 * profissional já tinha antes do sistema, sem digitar uma por uma.
 * Três jeitos de trazer:
 *   1) PLANILHA (.csv): do Excel ou do Google Planilhas, salva como CSV
 *      (um texto em que cada linha é uma cliente e as colunas são separadas
 *      por ; ou , ou tab);
 *   2) CONTATOS DO CELULAR (.vcf): o arquivo que a agenda do celular gera
 *      ao "exportar contatos";
 *   3) LISTA COLADA: ela cola um texto com uma cliente por linha.
 *
 * Antes de gravar, mostra uma PRÉVIA: quantas vão entrar, quantas já
 * estavam cadastradas, quantas estavam repetidas no próprio arquivo e
 * quais linhas têm problema. Só grava quando ela toca em "Importar".
 *
 * Regra principal: o WhatsApp é a "identidade" da cliente. Se o número já
 * existe no studio, a cliente NÃO é criada de novo (evita duplicadas, que
 * bagunçam histórico, aniversários e mensagens).
 *
 * Em qual tela aparece: janela aberta pelo botão "Importar" da tela
 * Clientes (app/clientes.js chama IMPORTAR.abrir).
 *
 * Banco: lê e grava na tabela "clientes" (com origem = 'importado').
 *
 * Como se registra: window.IMPORTAR = { abrir, ... }. Os nomes que começam
 * com _ (_lerTabela etc.) são "de uso interno": ficam expostos só para
 * facilitar testes.
 *
 * Mapa das seções:
 *   1. Leitura: separador, campos, data, valida, pareceFone
 *   2. lerTabela(): planilha CSV ou lista colada -> lista de clientes
 *   3. lerVcf(): contatos do celular -> lista de clientes
 *   4. preparar(): limpa, confere e tira as repetidas
 *   5. abrir(): a janela, a prévia e a gravação em lotes
 */

// "(1.15)" abaixo é a versão do sistema em que a importação nasceu.
// =====================================================================
//  Importar clientes — planilha (CSV), contatos do celular (.vcf) ou
//  lista colada. Mostra a prévia, não repete WhatsApp já cadastrado.  (1.15)
// =====================================================================
// IIFE: o "cômodo fechado" (veja js/base.js).
(function () {
  const D = window.DB;
  // foneBonito = mostra o número formatado: '16999991234' -> '(16) 99999-1234'.
  const { sb, $, esc, toast, erroPt, carregando, foneBonito } = D;

  // LIMITE: no máximo 3000 clientes por importação, para o navegador não
  // travar e não sobrecarregar o banco.
  // semAcento(t): tira acentos e deixa minúsculo. Ex.: ' Aniversário ' ->
  // 'aniversario'. Assim o título da coluna é reconhecido de qualquer jeito
  // que ela tenha escrito. (normalize('NFD') separa a letra do acento, e o
  // replace apaga os acentos.)
  const LIMITE = 3000;
  const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

  // ---------- 1. Leitura ----------
  // separador(linha): descobre qual sinal separa as colunas, contando quantos
  // ; , e tab (\t) existem na linha e ficando com o mais frequente.
  //   Ex.: 'Ana;16999991234;12/05/1992' -> ';'
  //   Se nenhum aparece, devolve null (a linha é um campo só).
  // Por quê? O Excel brasileiro salva CSV com ";", o Google com ",". Em vez
  // de perguntar para a profissional, o sistema adivinha.
  // ---------- leitura ----------
  function separador(linha) {
    const c = { ';': 0, ',': 0, '\t': 0 };
    for (const ch of linha) if (ch in c) c[ch]++;
    return Object.entries(c).sort((a, b) => b[1] - a[1])[0][1] ? Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] : null;
  }
  // campos(linha, sep): corta a linha nas colunas.
  //   Ex.: campos('Ana Souza;"Rua A; 10";16999991234', ';')
  //        -> ['Ana Souza', 'Rua A; 10', '16999991234']
  //   O cuidado com aspas: dentro de "..." o separador NÃO corta (um
  //   endereço pode ter ponto e vírgula). Aspas duplas "" viram uma aspa.
  //   q = "estou dentro de aspas?"; cur = o pedaço que está sendo montado.
  // divide uma linha CSV respeitando aspas
  function campos(linha, sep) {
    if (!sep) return [linha];
    const out = []; let cur = '', q = false;
    for (let i = 0; i < linha.length; i++) {
      const ch = linha[i];
      if (ch === '"') { if (q && linha[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === sep && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(x => x.trim());
  }
  // data(t): entende datas escritas de vários jeitos e devolve no formato
  // do banco (ano-mês-dia), ou null se não for data válida.
  //   Ex.: '12/05/1992' -> '1992-05-12'; '1/5/1992' -> '1992-05-01';
  //        '1992-05-12' -> '1992-05-12'; 'abc' -> null.
  //   match(/.../) usa "expressões regulares" (moldes de texto):
  //   \d{1,2} = 1 ou 2 dígitos, [/.-] = barra, ponto ou traço.
  function data(t) {
    t = String(t || '').trim();
    let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (m) return valida(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return valida(`${m[1]}-${m[2]}-${m[3]}`);
    return null;
  }
  // valida(iso): só aceita a data se ela existe de verdade, é depois de 1900
  // e já passou (é um aniversário, não pode ser no futuro).
  function valida(iso) {
    const d = new Date(iso + 'T12:00:00');
    // confere se o dia existe (31/02 não vira 03/03) e se já passou
    return !isNaN(d) && D.isoLocal(d) === iso && d.getFullYear() > 1900 && d < new Date() ? iso : null;
  }
  // pareceFone(t): true se o texto tem pelo menos 8 números e só contém
  // números, espaços, parênteses, +, ponto ou traço. Ex.: '(16) 99999-1234'.
  const pareceFone = (t) => D.soNumeros(t).length >= 8 && /^[\d\s()+.-]+$/.test(String(t).trim());

  // ---------- 2. lerTabela(texto) ----------
  // Recebe o texto da planilha (ou da lista colada) e devolve uma lista de
  // clientes "brutas" (ainda sem conferir), como diz o comentário abaixo.
  // planilha ou lista colada → [{nome, whatsapp, nascimento, email, observacoes}]
  function lerTabela(texto) {
    // Separa em linhas (\r é um resto de quebra de linha do Windows) e tira as
    // linhas vazias.
    const linhas = texto.replace(/\r/g, '').split('\n').filter(l => l.trim());
    if (!linhas.length) return [];
    // Descobre o separador olhando a 1ª linha (ou a 2ª, se a 1ª não ajudar).
    // cab = a 1ª linha, cortada em colunas e sem acentos (possível cabeçalho).
    const sep = separador(linhas[0]) || separador(linhas[1] || '');
    const cab = campos(linhas[0], sep).map(semAcento);
    // idx(...): procura em qual coluna está cada informação, aceitando vários
    // nomes. Ex.: a coluna do telefone pode se chamar "WhatsApp", "Celular",
    // "Telefone", "Fone"... findIndex devolve -1 quando não acha.
    const idx = (...nomes) => cab.findIndex(c => nomes.some(n => c.includes(n)));
    const col = { nome: idx('nome', 'cliente', 'name'), fone: idx('whats', 'telefone', 'celular', 'fone', 'phone', 'contato'),
      nasc: idx('nasc', 'aniver', 'birth'), email: idx('email', 'e-mail'), obs: idx('obs', 'anota', 'nota') };
    // temCab = a 1ª linha é mesmo um cabeçalho (achou coluna de nome ou fone)?
    // Se sim, pulamos ela (slice(1)) e usamos as colunas achadas.
    const temCab = col.nome >= 0 || col.fone >= 0;
    return linhas.slice(temCab ? 1 : 0).map(l => {
      const f = campos(l, temCab ? sep : (separador(l) || sep));   // lista colada: cada linha pode usar um separador
      if (temCab) return { nome: f[col.nome] || '', whatsapp: f[col.fone] || '', nascimento: f[col.nasc] || '', email: f[col.email] || '', observacoes: f[col.obs] || '' };
      // Sem cabeçalho (lista colada, por ex. "Juliana; (16) 99999-1234;
      // 12/05/1992"): cada pedaço é reconhecido pelo jeito dele: parece telefone
      // -> WhatsApp; parece data -> aniversário; tem @ -> e-mail; o resto -> nome.
      // Assim a ordem dos dados na linha não importa.
      // sem cabeçalho: adivinha pelo jeito de cada campo
      const r = { nome: '', whatsapp: '', nascimento: '', email: '', observacoes: '' };
      f.forEach(v => {
        if (!r.whatsapp && pareceFone(v)) r.whatsapp = v;
        else if (!r.nascimento && data(v)) r.nascimento = v;
        else if (!r.email && /@/.test(v)) r.email = v;
        else if (!r.nome && v) r.nome = v;
      });
      return r;
    });
  }
  // ---------- 3. lerVcf(texto) ----------
  // O arquivo .vcf tem um bloco por contato, assim:
  //   BEGIN:VCARD
  //   FN:Ana Souza
  //   TEL;TYPE=CELL:+55 16 99999-1234
  //   BDAY:1992-05-12
  //   END:VCARD
  // O código junta linhas "dobradas" (que continuam com espaço no começo),
  // corta em blocos no BEGIN:VCARD e, em cada bloco, pega FN (nome completo;
  // se não tiver, monta com o campo N, que vem "Sobrenome;Nome"), TEL,
  // BDAY e EMAIL. linha(re) = o texto depois dos dois-pontos daquele campo.
  // contatos do celular (.vcf)
  function lerVcf(texto) {
    return texto.replace(/\r/g, '').replace(/\n[ \t]/g, '').split(/BEGIN:VCARD/i).slice(1).map(bloco => {
      const linha = (re) => (bloco.match(re) || [])[1] || '';
      return { nome: linha(/\nFN[^:\n]*:(.+)/i) || linha(/\nN[^:\n]*:(.+)/i).split(';').filter(Boolean).reverse().join(' '),
        whatsapp: linha(/\nTEL[^:\n]*:(.+)/i), nascimento: linha(/\nBDAY[^:\n]*:(.+)/i), email: linha(/\nEMAIL[^:\n]*:(.+)/i), observacoes: '' };
    });
  }

  // ---------- 4. preparar(brutas, ddd, existentes) ----------
  // Limpa e confere cada cliente antes de gravar.
  //   brutas     -> a lista lida do arquivo
  //   ddd        -> DDD a colocar em números sem DDD (ex.: '16')
  //   existentes -> os WhatsApps já cadastrados no studio
  // Devolve: { ok, erros, repetidas, jaTem, cortadas }
  //   ok        = as que vão entrar
  //   erros     = linhas com problema (e o motivo)
  //   repetidas = mesmo número aparecendo 2x no arquivo
  //   jaTem     = número que já existe no sistema
  //   cortadas  = quantas passaram do LIMITE
  // Set = um "conjunto": uma lista sem repetição, com consulta rápida
  // (vistos.has(numero) responde "já vi este número?").
  // limpa e confere cada linha
  function preparar(brutas, ddd, existentes) {
    const vistos = new Set(), ok = [], erros = [];
    let repetidas = 0, jaTem = 0;
    brutas.slice(0, LIMITE).forEach((r, i) => {
      // Nome: troca espaços repetidos por um só e limita a 80 letras.
      // foneLimpo: deixa só os números do WhatsApp (veja js/base.js).
      const nome = String(r.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      let wa = D.foneLimpo(r.whatsapp || '');
      // Número com 8 ou 9 dígitos é celular sem DDD: colocamos o DDD informado.
      // Ex.: '99999-1234' com DDD 16 -> '16999991234'.
      if (wa && (wa.length === 8 || wa.length === 9) && ddd) wa = ddd + wa;
      // Linha sem nome e sem número: é linha em branco, ignora em silêncio.
      // Sem nome, ou número com tamanho errado (o certo é 10 ou 11 dígitos com
      // DDD): vai para a lista de erros, com o número da linha para ela achar.
      if (!nome && !wa) return;
      if (!nome) return erros.push({ linha: i + 1, motivo: 'sem nome', r });
      if (wa && !(wa.length === 10 || wa.length === 11)) return erros.push({ linha: i + 1, motivo: 'WhatsApp inválido', r });
      // TELEFONES DUPLICADOS: se o número já apareceu antes no arquivo, conta
      // como repetida; se já existe no sistema, conta como "já tem". Nos dois
      // casos a cliente não entra de novo. Cliente sem número entra sempre (não
      // há como saber se é repetida).
      if (wa && vistos.has(wa)) { repetidas++; return; }
      if (wa && existentes.has(wa)) { jaTem++; return; }
      if (wa) vistos.add(wa);
      // Monta a cliente limpinha: data no formato do banco, e-mail só se tiver @
      // e textos com tamanho máximo.
      ok.push({ nome, whatsapp: wa || null, nascimento: data(r.nascimento), email: /@/.test(r.email || '') ? String(r.email).trim().slice(0, 120) : null,
        observacoes: String(r.observacoes || '').trim().slice(0, 500) || null });
    });
    return { ok, erros, repetidas, jaTem, cortadas: Math.max(0, brutas.length - LIMITE) };
  }

  // ---------- 5. A janela ----------
  // abrir(app, depois): abre a importação. "depois" roda ao terminar (no
  // clientes.js, recarrega a lista de clientes).
  // ---------- tela ----------
  async function abrir(app, depois) {
    // MONTAR: o HTML da janela (template literal): os dois "cartões" de
    // arquivo (planilha e contatos; o <input type="file"> fica escondido
    // dentro do <label>, então tocar no cartão abre a escolha de arquivo),
    // a área "Ou cole uma lista", o campo DDD (já preenchido com o DDD do
    // WhatsApp do studio), as dicas de como salvar CSV, a área da prévia e
    // o botão Importar (começa desligado: disabled).
    if (!$('#mImportar')) document.body.insertAdjacentHTML('beforeend', '<div class="modal fade" id="mImportar" tabindex="-1"><div class="modal-dialog modal-dialog-scrollable modal-lg"></div></div>');
    $('#mImportar .modal-dialog').innerHTML = `
      <div class="modal-content">
        <div class="modal-header"><h5 class="modal-title"><i class="bi bi-upload me-1" style="color:var(--rose)"></i>Importar clientes</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
        <div class="modal-body">
          <p class="muted small">Traga as clientes que você já tem, de uma vez. Quem já está cadastrada (mesmo WhatsApp) não é repetida.</p>
          <div class="imp-opcoes">
            <label class="imp-op"><i class="bi bi-file-earmark-spreadsheet"></i><b>Planilha</b><span>Excel ou Google Planilhas salvos como <b>CSV</b></span><input type="file" id="impArq" accept=".csv,.txt,text/csv,text/plain" hidden></label>
            ${D.contatosSuportado() ? '<button type="button" class="imp-op imp-op-destaque" id="impContatos"><i class="bi bi-person-rolodex"></i><b>Escolher dos contatos</b><span>Abre a agenda do celular: marque as clientes</span></button>' : ''}
            <label class="imp-op"><i class="bi bi-person-lines-fill"></i><b>Arquivo de contatos</b><span>Arquivo <b>.vcf</b> exportado da agenda${D.contatosSuportado() ? '' : ' (no iPhone: Contatos → contato → Compartilhar)'}</span><input type="file" id="impVcf" accept=".vcf,text/vcard,text/x-vcard" hidden></label>
          </div>
          <details class="mt-3"><summary class="small fw-600" style="color:var(--plum);cursor:pointer">Ou cole uma lista</summary>
            <textarea class="form-control mt-2" id="impTexto" rows="5" placeholder="Uma cliente por linha. Ex.:&#10;Juliana Martins; (16) 99999-1234; 12/05/1992&#10;Priscila Souza, 16 98888-5678"></textarea>
            <button type="button" class="btn btn-soft btn-sm mt-2" id="impLer">Ler lista</button></details>
          <div class="row g-2 mt-2 align-items-end">
            <div class="col-auto"><label class="form-label mb-1" for="impDdd">DDD para números sem DDD</label>
              <input class="form-control" id="impDdd" maxlength="2" inputmode="numeric" style="width:90px" value="${esc(D.foneLimpo(app.empresa.whatsapp || '').slice(0, 2))}"></div>
            <div class="col small muted">Dica do Excel: <b>Arquivo → Salvar como → CSV</b>. No Google Planilhas: <b>Arquivo → Fazer download → CSV</b>. A 1ª linha pode ter os títulos (Nome, WhatsApp, Aniversário, E-mail, Observações).</div>
          </div>
          <div id="impPrevia" class="mt-3"></div>
        </div>
        <div class="modal-footer"><button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancelar</button>
          <button type="button" class="btn btn-rose" id="impSalvar" disabled><i class="bi bi-check2 me-1"></i>Importar</button></div>
      </div>`;
    // brutas = o que foi lido; pronto = o resultado de preparar().
    const m = bootstrap.Modal.getOrCreateInstance('#mImportar');
    let brutas = [], pronto = null;

    // BUSCAR: os WhatsApps que o studio já tem, para não duplicar.
    const { data: ja } = await sb.from('clientes').select('whatsapp').eq('empresa_id', app.empresa.id).not('whatsapp', 'is', null);
    const existentes = new Set((ja || []).map(c => c.whatsapp));

    // previa(): roda preparar() e mostra o resumo e uma tabela com até 50
    // clientes. O botão passa a dizer "Importar 37 cliente(s)" e só liga se
    // houver pelo menos uma. Linhas com problema ficam num "Ver as N linhas"
    // que abre e fecha (<details>), mostrando até 30.
    const previa = () => {
      const ddd = D.soNumeros($('#impDdd').value).slice(0, 2);
      pronto = preparar(brutas, ddd.length === 2 ? ddd : '', existentes);
      const { ok, erros, repetidas, jaTem, cortadas } = pronto;
      $('#impSalvar').disabled = !ok.length;
      $('#impSalvar').innerHTML = `<i class="bi bi-check2 me-1"></i>Importar ${ok.length} cliente(s)`;
      $('#impPrevia').innerHTML = !brutas.length ? '' : `
        <div class="imp-resumo">
          <span class="ok"><b>${ok.length}</b> para importar</span>
          ${jaTem ? `<span><b>${jaTem}</b> já cadastradas</span>` : ''}
          ${repetidas ? `<span><b>${repetidas}</b> repetidas no arquivo</span>` : ''}
          ${erros.length ? `<span class="bad"><b>${erros.length}</b> com problema</span>` : ''}
          ${cortadas ? `<span class="bad">só as ${LIMITE} primeiras</span>` : ''}
        </div>
        ${ok.length ? `<div class="table-responsive mt-2" style="max-height:260px"><table class="table table-sm small mb-0"><thead><tr><th>Nome</th><th>WhatsApp</th><th>Aniversário</th></tr></thead><tbody>
          ${ok.slice(0, 50).map(c => `<tr><td>${esc(c.nome)}</td><td>${c.whatsapp ? esc(foneBonito(c.whatsapp)) : '<span class="muted">sem WhatsApp</span>'}</td><td>${c.nascimento ? D.dataBR(c.nascimento) : ''}</td></tr>`).join('')}
          ${ok.length > 50 ? `<tr><td colspan="3" class="muted">e mais ${ok.length - 50}…</td></tr>` : ''}</tbody></table></div>` : ''}
        ${erros.length ? `<details class="mt-2"><summary class="small text-danger">Ver as ${erros.length} linha(s) com problema</summary><ul class="small mt-1">
          ${erros.slice(0, 30).map(e => `<li>Linha ${e.linha}: ${esc(e.motivo)} (${esc(e.r.nome || '')} ${esc(e.r.whatsapp || '')})</li>`).join('')}</ul></details>` : ''}`;
    };
    // lerArquivo(input, vcf): lê o arquivo escolhido.
    //   input.value = '' "zera" o campo, para ela poder escolher o mesmo
    //   arquivo de novo depois de corrigir. Limite de 5 MB.
    const lerArquivo = async (input, vcf) => {
      const f = input.files[0]; input.value = '';
      if (!f) return;
      if (f.size > 5 * 1024 * 1024) return toast('Arquivo muito grande (máx. 5 MB).', 'erro');
      // f.text() lê o arquivo como texto. Se aparecer o símbolo de "letra
      // estragada", o arquivo veio do Excel antigo, que usa outra codificação
      // (windows-1252); então relemos com ela, para "Conceição" não virar
      // "Concei??o".
      // Depois decide: é .vcf (ou tem BEGIN:VCARD) -> lerVcf; senão lerTabela.
      let texto = await f.text();
      if (texto.includes('�')) texto = new TextDecoder('windows-1252').decode(await f.arrayBuffer());   // CSV do Excel antigo
      brutas = vcf || /BEGIN:VCARD/i.test(texto) ? lerVcf(texto) : lerTabela(texto);
      if (!brutas.length) toast('Não achei clientes nesse arquivo.', 'erro');
      previa();
    };
    // LIGAR: escolher arquivo, ler lista colada e mudar o DDD refazem a prévia.
    $('#impArq').onchange = (e) => lerArquivo(e.target, false);
    $('#impVcf').onchange = (e) => lerArquivo(e.target, true);
    // contatos do celular: o celular abre a lista, ela marca as clientes e confirma
    if ($('#impContatos')) $('#impContatos').onclick = async () => {
      try {
        const l = await D.escolherContatos(true);
        if (!l.length) return;
        brutas = l.map(c => ({ nome: c.nome, whatsapp: c.whatsapp, nascimento: '', email: '', observacoes: '' }));
        previa();
      } catch (e) { toast('Não consegui abrir os contatos. Confira se o app pode acessar os contatos do celular.', 'erro'); }
    };
    $('#impLer').onclick = () => { brutas = lerTabela($('#impTexto').value); if (!brutas.length) toast('Cole pelo menos uma cliente.', 'info'); previa(); };
    $('#impDdd').oninput = () => { if (brutas.length) previa(); };
    // IMPORTAR: grava em lotes de 200 clientes. Por quê? Mandar 3000 de uma vez
    // pode estourar o tempo/tamanho do pedido; em lotes, se algo falhar no
    // meio, as anteriores já ficaram salvas e o aviso diz quantas.
    $('#impSalvar').onclick = async () => {
      if (!pronto || !pronto.ok.length) return;
      const btn = $('#impSalvar'); carregando(btn, true, 'Importando...');
      let feitas = 0;
      try {
        for (let i = 0; i < pronto.ok.length; i += 200) {
          // Cada cliente ganha o id do studio e origem 'importado'.
          // upsert com ignoreDuplicates: se, mesmo assim, o par (studio, WhatsApp)
          // já existir no banco, a linha é simplesmente pulada. É uma segunda
          // proteção contra duplicadas, feita pelo próprio banco.
          const lote = pronto.ok.slice(i, i + 200).map(c => ({ ...c, empresa_id: app.empresa.id, origem: 'importado' }));
          const { error } = await sb.from('clientes').upsert(lote, { onConflict: 'empresa_id,whatsapp', ignoreDuplicates: true });
          if (error) throw error;
          feitas += lote.length;
        }
        m.hide(); toast(`${feitas} cliente(s) importada(s)! 💖`, 'ok'); depois && depois();
      } catch (e) { toast((feitas ? `${feitas} importadas, mas parou: ` : '') + erroPt(e), 'erro'); }
      carregando(btn, false);
    };
    m.show();
  }

  // Publica abrir (para o clientes.js) e as funções internas (para testes).
  window.IMPORTAR = { abrir, _lerTabela: lerTabela, _lerVcf: lerVcf, _preparar: preparar };
})();
