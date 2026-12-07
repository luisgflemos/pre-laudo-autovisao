# Piloto Andrade Neves

Unidade ERPFlex 5294. O vínculo de unidade vem da sessão autenticada do
vistoriador e é salvo no cabeçalho da OS pelo servidor.

Em Administração → Integração ERP, o cadastro único reúne a Consolidadora
(cargas) e as unidades (gravação). Os acessos existentes são preservados.

O lote roda diariamente às 03:40 de Brasília no servidor, independentemente
do navegador. O botão Enviar ordens agora inicia o mesmo lote em segundo plano.
Somente ordens liberadas ainda não integradas são elegíveis. Falhas confirmadas
ficam na Revisão administrativa, com reenvio individual azul-petróleo. Resultados
incertos exigem conferência; nunca se repete automaticamente um POST incerto.
Ordens sincronizadas ficam em Ordens de serviço → Transações.

- À vista: cria orçamento V1 completo, confere empresa/cliente/itens/total,
  cria receita interna V2 vinculada aos itens do orçamento e confere
  Faturamento S e títulos a receber em aberto. Não emite documento fiscal nem
  efetua baixa. A condição de cada pagamento vem do cadastro ERP.
- Faturado: grava somente o orçamento e a condição vinculada ao cliente.
  O vencimento é calculado pela regra aprovada abaixo, sem entrada manual.

Data-base: emissão do orçamento na API, no horário de Brasília. À vista:
próximo dia de segunda a sexta. Quinzenal emitido até dia 15 inclusive: dia 20
do mês; após dia 15: dia 05 do mês seguinte. Mensal: dia 05 do mês seguinte.
Se dia 20 ou 05 cair no fim de semana, avança até segunda-feira. Não considera
feriados. A condição de pagamento continua sendo a vinculada ao cliente no ERP.
Envios já preparados preservam seu conteúdo e vencimento original nas retomadas.

Os lotes e as falhas ficam no SQLite persistente. Uma publicação após 03:40
não dispara retroativamente o lote do dia. A próxima execução é no próximo
horário programado. A fila consulta todas as ordens elegíveis; o resumo da tela
mostra as últimas 200. Reinício durante envio mantém as proteções de etapas.

O número do pedido é atribuído pelo próprio ERP da unidade. Não se calcula o
próximo número no navegador. Os itens utilizam produto e variante importados;
o vistoriador é vinculado como transportadora. Placa, marca, modelo, dados do
condutor, requisição e modo de vistoria acompanham o envio. Campos não
coletados no formulário não são inventados.

O controle `erp_saidas` persiste IDs e etapas antes e depois dos POSTs.
Repetir uma OS concluída apenas retorna o resultado. Falha de conferência
após receber um ID permite repetir somente as leituras/etapas restantes.
Interrupção durante POST fica em ENVIANDO ou CONFERIR e exige conferência
manual no ERP; não há repetição automática dessa gravação. A referência
PRELAUDO-UUID no histórico permite localizar uma resposta perdida.

OS com envio preparado ficam bloqueadas para edição. Não apagar esse controle
para repetir uma gravação. A rotina não altera ordens preexistentes no ERP.

Testes de segurança em SQLite temporário: `tests/test_saida_erp.py`.
Dados e comprovantes da limpeza de preparação ficam em `/data/work/backups/`,
fora da publicação HTTP. A sequência de OS foi preservada.
