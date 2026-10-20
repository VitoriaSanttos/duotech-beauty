// =====================================================================
//  DuoTech Beauty — CONFIGURAÇÃO  (o único arquivo que você edita)
//  Supabase > Project Settings > API
// =====================================================================
/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * Aqui ficam as "configurações gerais" do sistema: o endereço do banco de
 * dados (Supabase), a chave pública de acesso, o nome do app e o WhatsApp
 * de suporte. Ele não desenha nada na tela; só guarda informações.
 *
 * Quem usa: praticamente TODAS as páginas (/app, /entrar, /studio, /super,
 * o site de vendas). Ele é sempre o PRIMEIRO script carregado, porque o
 * js/base.js e o js/site.js leem o window.CONFIG para se conectar ao banco.
 *
 * Conceitos que você aprende aqui:
 * - window: é o "objeto global" do navegador. Tudo que penduramos nele
 *   (window.CONFIG) fica visível para qualquer outro script da página.
 * - Objeto { chave: valor }: um "fichário" com etiquetas. Para ler, usa-se
 *   CONFIG.APP_NOME, que devolve 'DuoTech Beauty'.
 * - Textos entre aspas simples '...' são strings (texto puro).
 */
// window.CONFIG = { ... } cria o fichário de configurações e o deixa global.
window.CONFIG = {
  // Endereço do projeto no Supabase (o "servidor" onde moram os dados).
  SUPABASE_URL: 'https://xntnkgupfmcilqsnjewk.supabase.co',
  // Chave PÚBLICA (anon/publishable). Pode ficar no navegador sem problema:
  // quem protege os dados de verdade são as regras RLS do banco (Row Level
  // Security = cada linha da tabela só aparece para quem tem permissão).
  SUPABASE_ANON_KEY: 'sb_publishable_IXqBHt836yFnCDEaj7h1bg_hcncf5SO',

  // Nomes exibidos em títulos, rodapés e mensagens.
  APP_NOME: 'DuoTech Beauty',
  EMPRESA_DONA: 'DuoTech Sistemas',

  // WhatsApp de suporte no formato internacional (55 + DDD + número).
  SUPORTE_WHATSAPP: '5517991430029',

  // Versão "de documentação". A versão que realmente avisa sobre
  // atualização é a DB.VERSAO (em js/base.js) e a VERSAO do sw.js.
  VERSAO: '1.0.0 (Lote 1)'
};
