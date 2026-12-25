/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * Página /comecar: a profissional cria o próprio studio, sem a DuoTech
 * precisar fazer nada. Ela preenche o formulário, a função "cadastro"
 * (supabase/functions/cadastro) cria a conta e o studio em teste por 7 dias,
 * e aqui mesmo já fazemos o login e mandamos ela para o painel.
 *
 * De onde ela veio (anúncio, parceira, indicação) vai junto no cadastro:
 *   ?origem=meta-ads   ?utm_source=instagram&utm_campaign=...   ?indica=studio-da-amiga
 *   ?parceira=curso-da-maria   (link das parceiras de cursos)
 */
(function () {
  const { sb, $, toast, erroPt, carregando, linkWa, C } = window.DB;
  const soNum = (s) => String(s || '').replace(/\D/g, '');
  $('#linkSuporte').href = linkWa(C.SUPORTE_WHATSAPP, 'Olá! Quero ajuda para criar meu studio no DuoTech Beauty.');

  // origem: guarda no navegador para não perder se ela voltar outro dia
  const q = new URLSearchParams(location.search);
  const limpa = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9_.:-]/g, '').slice(0, 50);
  let origem = q.get('indica') ? 'indica:' + limpa(q.get('indica'))
    : q.get('parceira') ? 'parceira-' + limpa(q.get('parceira'))
    : limpa(q.get('origem') || [q.get('utm_source'), q.get('utm_campaign')].filter(Boolean).join(':'));
  try { if (origem) localStorage.setItem('duo_origem', origem); else origem = localStorage.getItem('duo_origem') || (localStorage.getItem('duo_indica') ? 'indica:' + localStorage.getItem('duo_indica') : ''); } catch (e) {}
  if (!origem && /instagram|facebook/.test(document.referrer)) origem = 'instagram';

  // já está logada? vai direto para o painel
  sb.auth.getSession().then(({ data }) => { if (data && data.session) $('#formCad').insertAdjacentHTML('afterbegin', '<div class="alert alert-light small">Você já está conectada. <a href="/app/">Abrir meu painel</a></div>'); });

  // prévia do link: "Studio Ana Lash" -> beauty.duotechsistem.com.br/studio-ana-lash
  const slugDe = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  $('#cStudio').addEventListener('input', (e) => { const s = slugDe(e.target.value); $('#cPrevia').textContent = s.length >= 3 ? 'Seu link: ' + location.host + '/' + s : ''; });
  $('#cWa').addEventListener('input', (ev) => {
    const n = soNum(ev.target.value).slice(0, 11);
    ev.target.value = n.length > 6 ? `(${n.slice(0, 2)}) ${n.slice(2, n.length - 4)}-${n.slice(-4)}` : n.length > 2 ? `(${n.slice(0, 2)}) ${n.slice(2)}` : n;
  });
  $('#verSenha').onclick = () => { const i = $('#cSenha'); i.type = i.type === 'password' ? 'text' : 'password'; };

  const marca = (id, erro) => $(id).classList.toggle('is-invalid', !!erro);
  $('#formCad').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = {
      profissional: $('#cProf').value.trim().replace(/\s+/g, ' '), studio: $('#cStudio').value.trim(), whatsapp: soNum($('#cWa').value),
      email: $('#cEmail').value.trim().toLowerCase(), senha: $('#cSenha').value,
      areas: [...document.querySelectorAll('#cAreas input:checked')].map(i => i.value),
      aceite: $('#cAceite').checked, site: $('#cSite').value, origem: origem || null,
    };
    const erros = [
      ['#cProf', d.profissional.split(' ').length < 2, 'Escreva seu nome e sobrenome.'],
      ['#cStudio', d.studio.length < 3, 'Escreva o nome do seu studio.'],
      ['#cWa', d.whatsapp.length < 10, 'Informe seu WhatsApp com DDD.'],
      ['#cEmail', !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(d.email), 'Confira o seu e-mail.'],
      ['#cSenha', d.senha.length < 8, 'A senha precisa ter pelo menos 8 caracteres.'],
    ];
    erros.forEach(([id, e]) => marca(id, e));
    const primeiro = erros.find(x => x[1]);
    if (primeiro) { $(primeiro[0]).focus(); return toast(primeiro[2], 'erro'); }
    if (!d.areas.length) return toast('Escolha pelo menos uma área em que você atende.', 'erro');
    if (!d.aceite) return toast('Para continuar, aceite os Termos de Uso e a Política de Privacidade.', 'erro');

    const btn = $('#btnCad'); carregando(btn, true, 'Criando seu studio...');
    try {
      const { data, error } = await sb.functions.invoke('cadastro', { body: d });
      let r = data;
      if (error) { try { r = await error.context.json(); } catch (e) { r = { erro: error.message }; } }
      if (!r || r.erro) throw new Error((r && r.erro) || 'Não consegui criar agora. Tente de novo.');
      if (r.robo) return;
      // entra na conta que acabou de ser criada
      const { error: e2 } = await sb.auth.signInWithPassword({ email: d.email, password: d.senha });
      try { localStorage.removeItem('duo_origem'); } catch (e) {}
      if (window.fbq) try { window.fbq('track', 'CompleteRegistration'); } catch (e) {}
      $('#formCad').classList.add('d-none'); $('#cOk').classList.remove('d-none');
      $('#cLink').textContent = location.host + '/' + r.studio.slug;
      const [a, m, dd] = String(r.studio.teste_ate).split('-');
      $('#cAte').textContent = 'Seu teste grátis vai até ' + dd + '/' + m + '/' + a + '.';
      if (e2) $('#cOk a').href = '/entrar/';
      setTimeout(() => { if (!e2) location.href = '/app/'; }, 2500);
    } catch (e) {
      carregando(btn, false);
      toast(/fetch|network/i.test(e.message || '') ? 'Sem conexão. Tente de novo.' : (e.message || erroPt(e)), 'erro');
    }
  });
})();
