# Stripe Checkout em modo de teste

O checkout está limitado às credenciais de teste do Stripe. Os planos Base, Essential e Pro seguem o pagamento anual do v7, com IVA de 16% na configuração de teste. O Stripe aloja a página de pagamento. O Azotrace recebe a confirmação por webhook e usa o Resend para enviar a chave.

## Variáveis de ambiente do servidor

| Variável | Valor |
| --- | --- |
| `STRIPE_SECRET_KEY` | Chave Stripe `sk_test_...` ou chave restrita `rk_test_...` com permissão para criar sessões de Checkout |
| `STRIPE_WEBHOOK_SECRET` | Segredo `whsec_...` do endpoint de teste ou do Stripe CLI |
| `STRIPE_CHECKOUT_TAX_RATE` | ID `txr_...` da taxa de teste de 16%, configurada como IVA exclusivo |
| `APP_ORIGIN` | Origem onde o comprador abre o Azotrace, como `http://127.0.0.1:3140` para testes locais |
| `CHECKOUT_ACTIVATION_SECRET` | Segredo aleatório de pelo menos 32 caracteres. Mantém o mesmo valor entre reinícios para conservar as chaves já enviadas |
| `RESEND_API_KEY` | Chave do Resend com permissão para envio |
| `CHECKOUT_FROM` | Remetente autorizado no Resend. Na sua ausência é usado `RECOVERY_FROM` |

Para testar localmente, executa o Stripe CLI com `stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded --forward-to http://127.0.0.1:3140/api/checkout/webhook`. Configura o segredo mostrado pelo CLI antes de arrancar o Azotrace. Seleciona o plano através da landing e usa um cartão de teste do Stripe. Para um endpoint público, configura os mesmos eventos no Stripe e aponta o webhook para `/api/checkout/webhook`.

A chave é válida durante sete dias a contar da confirmação e é consumida ao criar a conta. A ativação cria uma empresa com um administrador de empresa. O plano fica associado à compra no histórico de ativação. Os limites comerciais por plano, renovação e expiração anual de acesso requerem implementação própria.

Os testes automatizados usam respostas simuladas para Stripe e Resend com armazenamento em memória. Corre `node --test --test-isolation=none`.

## Pagamentos e subscrições no Super Admin

- A renovação fica disponível nos últimos 15 dias ou após expirar. Caso seja paga antes do fim, o novo plano começa no final do período atual.
- Um downgrade gera crédito proporcional para a renovação. Um upgrade abre uma sessão Stripe de teste pelo valor proporcional. A aplicação regista o movimento após confirmação de pagamento.
- `BILLING_STRIPE_TEST_KEY` aceita uma chave Stripe de teste. Na sua ausência pode ser usada `STRIPE_SECRET_KEY` de teste. O botão «Atualizar pagamento» consulta a sessão diretamente no Stripe para reconciliar pagamentos ou expirações. Com webhook configurado, os eventos relevantes são `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` e `checkout.session.expired`.
- `BILLING_APP_ORIGIN` permite definir o endereço de regresso do Super Admin. Usa `APP_ORIGIN` ou o endereço local da aplicação por omissão.
- Para consultar, associar ou descarregar faturas de demonstração, configura `KEYINVOICE_DEMO_API_KEY`. Para emitir em demonstração, configura também `KEYINVOICE_DEMO_ISSUANCE=true` e `KEYINVOICE_DEMO_PRICES_INCLUDE_VAT=true` ou `false`, segundo a série. A série de fatura-recibo pode ser selecionada com `KEYINVOICE_DEMO_RECEIPT_SERIES`. Na sua ausência é usada a série da chave de demonstração se for identificável. O produto de serviço predefinido é `SUB-AZO`, alterável em `KEYINVOICE_PRODUCT_ID`.
- `BILLING_TEST_EMAIL` define o destinatário de teste para PDFs de demonstração via Resend. Na sua ausência é usado `RENEWAL_TEST_EMAIL`. Os emails de faturação deste fluxo são apenas de teste.
- Coloca as variáveis locais de faturação em `.local-data/billing.env`. O fluxo comercial tem apenas integração de teste.
