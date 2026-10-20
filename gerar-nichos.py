# =====================================================================
# PARA QUE SERVE ESTE ARQUIVO (explicado para quem está aprendendo)
# =====================================================================
# Este é um programa em Python (outra linguagem, diferente do JavaScript do
# site). Ele NÃO roda no site nem no Supabase: roda no SEU computador (ou no
# do programador), só quando alguém manda rodar.
#
# O QUE FAZ: pega a página de vendas principal (index.html) e fabrica duas
# cópias "adaptadas": /cabeleireiras/index.html e /lash/index.html. Cada cópia
# troca o título, a frase principal, os serviços de exemplo do celularzinho,
# as "dores" e coloca uma seção especial do nicho.
#
# POR QUE ASSIM: se cada página fosse editada à mão, toda melhoria no
# index.html teria que ser repetida 3 vezes (e alguma ficaria esquecida).
# Com o gerador, você melhora só o index.html e roda este programa de novo.
# Por isso as páginas geradas avisam: "edite o gerador, não este arquivo".
#
# COMO RODAR (no terminal, dentro da pasta do projeto):
#     python3 gerar-nichos.py .
# O "." quer dizer "a pasta onde estou". No fim aparece, por exemplo:
#     ok cabeleireiras 98123
#     ok lash 97540
# (o número é o tamanho da página gerada, em caracteres).
#
# DADOS / SEGREDOS: nenhum. Só lê e escreve arquivos HTML. Não usa senha,
# chave nem internet.
# =====================================================================
#
# Gera as páginas de venda por nicho a partir do index.html (rodar de novo sempre que o index mudar)
# "import" traz ferramentas prontas do Python:
#   re  = "expressões regulares": um jeito de procurar trechos de texto por
#         um padrão (ex.: "tudo entre <title> e </title>");
#   os  = mexer com pastas e caminhos de arquivo;
#   sys = ler o que foi digitado depois do nome do programa (o "." do exemplo).
import re, os, sys
# REPO = a pasta do projeto, que veio do terminal (sys.argv[1] é a 1ª palavra
# depois do nome do programa). "base" é o texto INTEIRO do index.html, lido
# como texto comum (utf-8 = o jeito de guardar acentos e emojis direito).
REPO = sys.argv[1]
base = open(os.path.join(REPO, 'index.html'), encoding='utf-8').read()

# o bloco do nicho entra logo depois da calculadora (antes de RECURSOS)
# "def" cria uma função (uma receita com nome). Esta acha a POSIÇÃO (número
# do caractere) onde começa a seção RECURSOS no HTML. É ali que a seção do
# nicho vai ser encaixada. Se o comentário RECURSOS sumir do index.html, o
# programa para com erro (de propósito: melhor parar do que gerar errado).
def ponto_nicho(s):
    return s.index('<!-- ============ RECURSOS ============ -->')

# CABELO_SECAO: um pedaço de HTML pronto (a seção "Fez química? ...") que só
# entra na página das cabeleireiras. As três aspas simples (''' ... ''')
# guardam um texto de várias linhas. Tudo lá dentro é HTML, não Python.
CABELO_SECAO = '''<!-- ============ CABELEIREIRAS ============ -->
<section class="sec sec-cabelo" id="cabelo">
  <div class="cont cabelo-in">
    <div>
      <span class="kicker">Novo · para cabeleireiras(os)</span>
      <h2>Fez química? O sistema já lembra da lavagem de 72h.</h2>
      <p>Um painel feito para quem trabalha com cabelo. Nada de cliente lavando antes da hora e perdendo o resultado.</p>
    </div>
    <div class="cabelo-lista">
      <div class="rec"><i class="bi bi-droplet"></i><b>Retorno pós-química</b><span>Concluiu a progressiva? O sistema sugere o horário da lavagem 72h depois e marca na agenda.</span></div>
      <div class="rec"><i class="bi bi-whatsapp"></i><b>Cuidados no WhatsApp</b><span>"Não lave por 72h, não prenda o cabelo..." O texto sai pronto, com a data do retorno.</span></div>
      <div class="rec"><i class="bi bi-eyedropper"></i><b>Fórmula de cada cliente</b><span>Tom, ox, tempo e produto guardados no histórico. Na próxima vez é só repetir.</span></div>
      <div class="rec"><i class="bi bi-box2-heart"></i><b>Pacote de escova</b><span>Valor por tamanho de cabelo, sessões marcadas de uma vez e recebimento no início, no fim ou por sessão, certinho no financeiro.</span></div>
    </div>
  </div>
</section>

'''

# NICHOS: a "tabela" com o que muda em cada página. É um dicionário: cada
# chave ('cabeleireiras', 'lash') é o nome da pasta que será criada, e o valor
# guarda os textos daquela página:
#   area   → vai no <body data-area="..."> (o CSS/JS usam para ajustar detalhes)
#   title / desc → título da aba e a descrição que o Google e o WhatsApp mostram
#   selo   → a etiqueta acima do título principal
#   h1 / sub → a frase grande e o texto logo abaixo dela
#   servs  → os 3 serviços do celular de exemplo: (ícone, nome, duração, preço)
#   f1 / f2 → os dois balõezinhos flutuantes ao lado do celular
#   dores  → os 3 cartões "antes → depois": (frase da dor, título, solução)
#   manter_cabelo → True usa a seção de cabelo; False usa a de lash
# Exemplo: para criar uma página /manicure, seria copiar o bloco 'lash',
# trocar os textos e (se quiser) criar uma MANICURE_SECAO.
NICHOS = {
 'cabeleireiras': dict(
  area='cabelo',
  title='DuoTech Beauty · Agenda e ficha técnica para cabeleireiras',
  desc='Agenda online para cabeleireiras: lavagem de 72h marcada na hora, ficha técnica com fórmula e produtos, pacote de escova e serviços de até 12 horas. Teste 15 dias grátis.',
  selo='<i class="bi bi-scissors"></i> Feito para cabeleireiras · 15 dias grátis',
  h1='Nunca mais esqueça a fórmula da sua cliente. <span>Nem a lavagem de 72h.</span>',
  sub='Concluiu a progressiva? O sistema já marca a lavagem e manda os cuidados no WhatsApp. A fórmula, os produtos e a técnica de cada cliente ficam guardados para a próxima vez.',
  servs=[('bi-scissors','Escova progressiva','4h','R$ 250'),('bi-palette','Mechas + tonalização','6h','R$ 480'),('bi-droplet','Lavagem pós-química','30 min','incluso')],
  f1=('bi-droplet','Lavagem marcada','"Pode lavar a partir de sexta, 14h 💧"'),
  f2=('bi-eyedropper','Fórmula guardada','Raiz 6.0 + 7.1 · OX 20 vol'),
  dores=[('"A cliente lavou antes das 72h e reclamou do resultado."','Retorno pós-química','Ao concluir, o sistema sugere o horário da lavagem 72h depois e manda os cuidados prontos no WhatsApp.'),
         ('"Não lembro qual tom e qual ox usei nela."','Ficha técnica','Técnica, produtos com quantidade, fórmula e tempo de pausa de cada atendimento. Na próxima vez, toque em "Repetir a última".'),
         ('"Mega hair de 8 horas bagunça minha agenda."','Serviços longos','Duração em horas, até 12h, e vários serviços seguidos para a mesma cliente. Encaixe mãe e filha no mesmo horário.')],
  manter_cabelo=True),
 'lash': dict(
  area='cilios',
  title='DuoTech Beauty · Agenda e ficha lash para lash designers',
  desc='Agenda online para lash designers: ficha lash com curvatura, espessura e mapping, cuidados pós-aplicação no WhatsApp e manutenção marcada na hora. Teste 15 dias grátis.',
  selo='<i class="bi bi-eye"></i> Feito para lash designers · 15 dias grátis',
  h1='O mapping de cada cliente guardado. <span>E a manutenção já sai marcada.</span>',
  sub='Curvatura, espessura, mapping e cola de cada cliente na ficha lash. Ao concluir, o sistema manda os cuidados pós-aplicação e já sugere a data da manutenção.',
  servs=[('bi-eye','Volume russo','2h30','R$ 220'),('bi-stars','Manutenção','1h30','R$ 140'),('bi-magic','Lash lifting','1h','R$ 120')],
  f1=('bi-calendar-check','Manutenção marcada','"Te espero dia 28 às 14h 💖"'),
  f2=('bi-sliders','Mapping salvo','D · 0.07 · 9-10-11-12'),
  dores=[('"Não lembro o mapping e a curvatura que usei nela."','Ficha lash','Técnica, efeito, curvatura, espessura, mapping e cola de cada atendimento. Na manutenção, toque em "Repetir a última".'),
         ('"A cliente some e não volta para a manutenção."','Manutenção marcada','Ao concluir, o sistema já sugere a data da manutenção (ex.: 15 dias depois) e marca na hora.'),
         ('"Ela molhou os cílios no primeiro dia e caiu tudo."','Cuidados pós-aplicação','Os cuidados saem prontos no WhatsApp da cliente ao concluir: sem molhar por 24h, sem rímel, pentear todo dia.')],
  manter_cabelo=False),
}

# LASH_SECAO: a seção especial da página de lash (mesma ideia da de cabelo).
# Repare que ela usa id="cabelo" de propósito: assim reaproveita o mesmo
# visual (CSS) da seção de cabelo sem precisar de estilo novo.
LASH_SECAO = '''<!-- ============ LASH ============ -->
<section class="sec sec-cabelo" id="cabelo">
  <div class="cont cabelo-in">
    <div>
      <span class="kicker">Feito para lash designers</span>
      <h2>Cada cliente com a sua ficha lash.</h2>
      <p>Tudo o que você precisa repetir na manutenção, guardado e a um toque.</p>
    </div>
    <div class="cabelo-lista">
      <div class="rec"><i class="bi bi-sliders"></i><b>Ficha lash</b><span>Técnica, efeito, curvatura, espessura, mapping e cola de cada atendimento.</span></div>
      <div class="rec"><i class="bi bi-arrow-repeat"></i><b>Repetir a última</b><span>Na manutenção, a ficha anterior vem pronta: é só ajustar o que mudou.</span></div>
      <div class="rec"><i class="bi bi-whatsapp"></i><b>Cuidados no WhatsApp</b><span>"Não molhe por 24h, sem rímel..." O texto sai pronto ao concluir.</span></div>
      <div class="rec"><i class="bi bi-calendar-check"></i><b>Manutenção marcada</b><span>O sistema sugere a data da manutenção e já abre o agendamento preenchido.</span></div>
    </div>
  </div>
</section>

'''

# rep = "substituir com segurança". Troca o PRIMEIRO trecho "a" por "b".
# O "assert" confere antes se "a" existe; se não existir, o programa para e
# mostra o começo do trecho que não achou. Isso evita gerar uma página
# "meio trocada" sem ninguém perceber (ex.: se alguém mudou o <body> do index).
def rep(s, a, b):
    assert a in s, a[:80]
    return s.replace(a, b, 1)

# O laço principal: repete tudo abaixo uma vez para cada nicho.
# "slug" é o nome ('cabeleireiras' ou 'lash') e "n" é o dicionário de textos.
# Começa sempre de uma cópia limpa do index.html (s = base).
for slug, n in NICHOS.items():
    s = base
# Troca o <title> e as duas descrições (a normal e a "og:", usada quando o
# link é compartilhado no WhatsApp/Instagram). re.sub = "procure este padrão
# e troque"; o 1 no fim = só a primeira vez que aparecer.
    s = re.sub(r'<title>.*?</title>', f'<title>{n["title"]}</title>', s, 1)
    s = re.sub(r'(<meta name="description" content=")[^"]*', r'\g<1>' + n['desc'], s, 1)
    s = re.sub(r'(<meta property="og:description" content=")[^"]*', r'\g<1>' + n['desc'], s, 1)
# Marca o <body> com a área e o nome da página; depois troca o selo, o <h1>
# e o subtítulo do topo. "flags=re.S" deixa o padrão atravessar quebras de
# linha (o <h1> pode estar escrito em mais de uma linha no HTML).
    s = rep(s, '<body>', f'<body data-area="{n["area"]}" data-pagina="{slug}">')
    s = re.sub(r'(<span class="selo-lanc" id="seloLanc">).*?(</span>)', r'\g<1>' + n['selo'] + r'\g<2>', s, 1)
    s = re.sub(r'<h1>.*?</h1>', f'<h1>{n["h1"]}</h1>', s, 1, flags=re.S)
    s = re.sub(r'(<p class="heroi-sub">).*?(</p>)', r'\g<1>' + n['sub'] + r'\g<2>', s, 1, flags=re.S)
# Os 3 serviços do celular de exemplo: acha as 3 linhas "cel-serv" do
# index.html e troca cada uma pelo serviço do nicho, na mesma ordem.
# Exemplo (cabeleireiras): "Escova progressiva · 4h · R$ 250".
# O assert garante que eram exatamente 3; se o index mudar, avisa.
    servs = re.findall(r'          <div class="cel-serv">.*?</div>\n', s)
    assert len(servs) == 3
    for old, (ic, nome, dur, preco) in zip(servs, n['servs']):
        s = rep(s, old, f'          <div class="cel-serv"><span class="cel-ic"><i class="bi {ic}"></i></span><div><b>{nome}</b><small><i class="bi bi-clock"></i> {dur}</small></div><em>{preco}</em></div>\n')
# Os dois balões flutuantes (f1 e f2) ao lado do celular.
    for k, (ic, t, sub) in (('f1', n['f1']), ('f2', n['f2'])):
        s = re.sub(rf'<div class="flutua {k}">.*?</div></div>', f'<div class="flutua {k}"><i class="bi {ic}"></i><div><b>{t}</b><small>{sub}</small></div></div>', s, 1)
# Os 3 cartões de "dor": acha cada <article class="dor"> e monta um novo com
# a frase da cliente, o título e a solução do nicho.
    dores = re.findall(r'<article class="dor">.*?</article>', s, flags=re.S)
    assert len(dores) == 3
    for old, (antes, h3, p) in zip(dores, n['dores']):
        s = rep(s, old, f'''<article class="dor">
        <div class="dor-antes"><i class="bi bi-emoji-frown"></i> {antes}</div>
        <div class="dor-depois"><i class="bi bi-arrow-down-circle-fill"></i></div>
        <h3>{h3}</h3>
        <p>{p}</p>
      </article>''')
# Encaixa a seção do nicho logo antes de RECURSOS: s[:b] é o texto até ali,
# s[b:] é o resto. É como abrir um livro numa página e colar uma folha nova.
    b = ponto_nicho(s)
    s = s[:b] + (CABELO_SECAO if n['manter_cabelo'] else LASH_SECAO) + s[b:]
# Deixa um aviso escondido (comentário HTML) dentro da página gerada, para
# ninguém editar /lash ou /cabeleireiras à mão por engano.
    s = s.replace('<!--\n    Vagas de fundadora', f'<!--\n    PÁGINA GERADA para {slug} por gerar-nichos.py a partir do index.html — edite o gerador, não este arquivo.\n    Vagas de fundadora', 1)
# Cria a pasta (se ainda não existir) e grava a página pronta dentro dela.
# Depois é só publicar normalmente: a Cloudflare mostra /cabeleireiras e /lash.
    os.makedirs(os.path.join(REPO, slug), exist_ok=True)
    open(os.path.join(REPO, slug, 'index.html'), 'w', encoding='utf-8').write(s)
    print('ok', slug, len(s))
