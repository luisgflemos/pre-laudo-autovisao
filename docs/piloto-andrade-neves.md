# Piloto Andrade Neves

Unidade ERPFlex 5294. O vínculo de unidade vem da sessão autenticada do
vistoriador e é salvo no cabeçalho da OS pelo servidor.

Em Administração → Integração ERP → Gravação no ERP por unidade, cadastrar
o usuário exclusivo da empresa. A senha fica no banco persistente, restrita
ao servidor, e não retorna ao navegador. O salvamento confere a empresa por
consulta antes de habilitar envios. As cargas continuam usando o acesso global
da Consolidadora; não há alternativa global para gravação.

Após a conferência e liberação da OS, a administração seleciona **Confirmar e
enviar ao ERP**. A confirmação fica registrada com operador e horário.

- À vista: cria orçamento V1 completo, confere empresa/cliente/itens/total,
  cria receita interna V2 vinculada aos itens do orçamento e confere
  Faturamento S e títulos a receber em aberto. Não emite documento fiscal nem
  efetua baixa. A condição de cada pagamento vem do cadastro ERP.
- Faturado: grava somente o orçamento e a condição vinculada ao cliente.
  A administração informa o vencimento conferido, pois periodicidade e nome
  da condição não determinam, por si só, uma agenda completa de cobrança.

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
