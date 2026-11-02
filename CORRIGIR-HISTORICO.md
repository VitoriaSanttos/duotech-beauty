# DuoTech Beauty 1.54 · Corrigir o histórico e o pacote

## Por que
A Kelli teve uma intercorrência: a cliente começou o pacote num atendimento que tinha sido
lançado como avulso, e não havia como arrumar. O histórico da ficha era só leitura e o pacote
só tinha "Encerrar".

## O que mudou

**Ficha da cliente → Histórico**
- Cada atendimento tem um lápis (✏️). Dá para mudar: data, hora, duração, serviço, valor,
  desconto, situação (concluído, faltou, cancelado…), se foi pago e como, observações e
  **"Conta como sessão de pacote?"** (ligar, trocar ou desligar).
- Botão **Registrar atendimento**: lança algo que já aconteceu e não foi registrado.
- Botão **Excluir** dentro da edição (a sessão volta para o pacote e o valor sai do financeiro).

**Ficha da cliente → Pacotes → Editar pacote**
- Nome, **começou em**, validade, total de sessões, **sessões já usadas**, serviço, valor,
  forma, quando recebe e **ativo/encerrado** (dá para reabrir um pacote encerrado).
- Mostra quais atendimentos estão contando como sessão daquele pacote.

## Caso da Kelli, passo a passo
1. Clientes → abra a cliente → Histórico → toque no lápis do atendimento em que ela começou.
2. Em "Conta como sessão de pacote?", escolha o pacote → Salvar.
   O atendimento vira "Pacote", conta 1 sessão e o valor avulso sai do caixa
   (o pacote já entrou no financeiro quando foi vendido).
3. Se a data de início do pacote estiver errada: Pacotes → Editar pacote → "Começou em".

## Regras que o banco garante
- Só a própria profissional mexe nos dados do studio dela.
- Pacote tem que ser da mesma cliente; não passa do total de sessões.
- Para contar no pacote, o atendimento precisa estar **Concluído**.
- "Sessões já usadas" não pode ser menor que os atendimentos ligados ao pacote.
- Horário que bate com outro atendimento é recusado com aviso.
- Financeiro e estoque se ajustam sozinhos; mudar o valor do pacote acerta o lançamento dele.

## Para publicar
1. Supabase → SQL Editor → cole `sql/atualizacao-1.54.sql` → Run → Success.
2. Publique o site (a versão aparece como **1.54** no rodapé do menu).
