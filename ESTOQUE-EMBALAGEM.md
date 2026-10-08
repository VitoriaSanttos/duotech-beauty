# DuoTech Beauty · Estoque por embalagem (1.28)

08/10/2026 · banco: `sql/atualizacao-1.28.sql` (já aplicado no Supabase)

## O que mudou
O produto agora pode ter o **tamanho da embalagem**. A profissional compra em potes, o sistema desconta em gramas e avisa quando chegar no ponto que ela escolheu.

Exemplo: **Máscara nutrimel**, medida **g**, **pote de 1000 g**, avisar em **250 g**.

| Onde | Como fica |
|---|---|
| **Editar produto** | **Medida** (g, ml, unidade…), **Tamanho da embalagem** (pote, frasco, bisnaga, tubo, caixa, pacote, galão, refil, lata) e **Avisar quando chegar em** com atalhos: 10%, ¼, metade ou 1 pote. Mostra "O aviso aparece quando restar 250 g (0,25 pote)" |
| **Custo e venda** | Com embalagem, viram **Custo do pote** e **Venda do pote**. O valor em estoque é calculado pelo que sobrou (1.750 g de um pote de R$ 280 = R$ 490) |
| **Lista** | Quanto tem em g/ml, quantos potes isso dá, uma barrinha (vermelha quando está no mínimo) e "avisa em 250 g" |
| **Movimentar** | A quantidade pode ser em **potes** ou em **g/ml**. Compra, venda e contagem vêm em potes; saída/perda em g. Ex.: comprou 2 potes = +2000 g |
| **Baixa automática** | Cada serviço gasta na medida (ex.: Hidratação gasta 50 g) |
| **Ao concluir o atendimento** | Se algum produto usado chegou no mínimo, aparece o aviso "Estoque acabando: Máscara nutrimel (restam 240 g). Hora de repor!" |

O aviso também continua no **Início** ("produtos para repor") e no filtro **Para repor**.

## Produto que já estava cadastrado
1. Estoque → lápis do produto → escolha a **Medida** (ex.: g) e preencha o **Tamanho da embalagem** (ex.: pote de 1000).
2. Ajuste **Avisar quando chegar em** (ex.: toque em ¼ = 250 g) → **Salvar**.
3. Se a quantidade estava contada em potes (ex.: 2), faça uma **Contagem**: Movimentar → Contagem → 2 potes. O sistema corrige para 2000 g.
4. Nos serviços que usam o produto, coloque o gasto em g (ex.: 50).

No rodapé do menu deve aparecer **1.28.0** (feche e abra o app, ou Ctrl+Shift+R).
