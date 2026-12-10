# Edição de OS pelo vistoriador

O acompanhamento oferece Editar OS somente para ordens do usuário e da unidade
autenticados, sem vínculo ERP e sem registro de envio preparado. A autorização é
refeita no servidor e dentro da mesma transação que grava a alteração. O início
do envio ao ERP bloqueia a edição, inclusive se o resultado do POST for incerto.

O formulário existente preserva documentos, comprovantes, data de abertura,
preços originais, número da OS e identidade do vistoriador. Documentos podem ser
substituídos ou removidos, respeitando as exigências atuais. Leituras de
comprovantes existentes são recuperadas do servidor, não do navegador.

Ao salvar, as regras atuais são aplicadas novamente: campos obrigatórios,
catálogo, permissão de preço, pagamentos, comprovantes, validade e transações
duplicadas. A própria OS é excluída da busca de comprovantes duplicados.
Confirmações administrativas e declarações de dinheiro não são reaproveitadas.
Uma pendência identificada gera PENDENTE; uma OS regular pode ser liberada
automaticamente. Não existe liberação administrativa pelo vistoriador.

Cada alteração gera auditoria com estado anterior, novo estado, alterações e
usuário autenticado. A versão do payload impede sobrescrever uma edição
concorrente. O identificador da edição torna uma resposta perdida idempotente.
O rascunho permanece separado por usuário e é recuperado após recarregar ou
renovar a sessão. Confirmada a gravação, o rascunho é limpo sem criar outra OS.

Rotas autenticadas: GET /api/minhas-os/editar?id=… e
POST /api/minhas-os/editar. A validação prévia /api/os/validar também verifica
escopo, versão e bloqueio quando edicao_os_id é informado. IDs de unidade,
vistoriador, datas e situação enviados pelo navegador não substituem os dados
de identidade da ordem original.

Testes: tests/test_edicao_operador.py; fluxos de navegador verificados em
390 e 1365 pixels com dados e APIs isolados.
