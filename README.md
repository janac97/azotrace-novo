# Azotrace 0.1.0 — fundação independente

## Testar localmente no Windows
Requer Node.js 22.13+ (recomendado Node 24). Pode executar ABRIR-AZOTRACE.cmd ou abrir PowerShell nesta pasta:

```powershell
node setup.mjs
node server.mjs
```

A primeira instrução cria a conta administrativa e apresenta uma palavra-passe aleatória; guarde-a. Se preferir definir o email e a palavra-passe, use as variáveis ADMIN_EMAIL e ADMIN_PASSWORD apenas durante a configuração. Não existe palavra-passe predefinida. A segunda instrução inicia o servidor em http://127.0.0.1:3140 sem instalar dependências, usando SQLite exclusivamente para a pré-visualização local. A pasta `.local-data` contém a base de testes e deve permanecer privada. Não reutilize os dados locais na produção.

## PostgreSQL próprio
Em produção é obrigatório definir DATABASE_URL. Instale as dependências (`npm install`) e configure a ligação a uma base PostgreSQL exclusiva de Azotrace. Defina `NODE_ENV=production` e `APP_ORIGIN` com o endereço HTTPS público. Execute `node setup.mjs` uma única vez, depois `node server.mjs`.

O ficheiro `compose.yaml` é um ponto de partida para alojamento com Docker. Configure num ficheiro `.env` privado as variáveis `POSTGRES_PASSWORD`, `DATABASE_URL` (exemplo: `postgresql://azotrace:<palavra-passe-codificada>@db:5432/azotrace`) e `APP_ORIGIN` (HTTPS). Execute `docker compose build`, `docker compose up -d db`, `docker compose run --rm app node setup.mjs` e `docker compose up -d app`. Configure um proxy HTTPS à frente do serviço; as cookies de sessão são Secure em produção. Não exponha diretamente a porta da base de dados.

## Fase 0.1.0
- Login com sessões persistentes, palavra-passe derivada com scrypt e limitação inicial de tentativas.
- Gestão central de empresas e seleção do contexto de empresa.
- Negócios, utilizadores, perfis base e permissões por operador.
- Catálogo de módulos com autorização central separada da ativação por empresa.
- Histórico administrativo, interface responsiva e temas claro e escuro.
- O módulo funcional de produção, rastreabilidade e restantes módulos ainda não está implementado.
- Sem faturação/subscrições automáticas, recuperação por email, MFA, backups automáticos nem migração de dados nesta fase.
- SQLite local validado por teste automatizado; ligação PostgreSQL/Docker ainda a validar num servidor com esses serviços. Antes do lançamento, validar configuração HTTPS, isolamento, segurança, backups e recuperação.

## Testes
`node --test --test-isolation=none` — testa autenticação, isolamento multiempresa, permissões e autorização/ativação de módulos com base local temporária.

O projeto anterior Azotrace v7 não é utilizado para executar esta aplicação. Apenas os logótipos foram reutilizados como referência visual.

