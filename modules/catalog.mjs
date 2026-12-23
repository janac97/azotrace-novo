export const MODULES = [
 ['producao','Produção','Registos e etapas de produção','production'],
 ['qualidade','Qualidade','Controlos, análises e avaliações','quality'],
 ['rastreabilidade','Rastreabilidade','Origem e histórico dos lotes','trace'],
 ['logistica','Logística','Envios, receções e entregas','truck'],
 ['blockchain','Blockchain','Verificação da integridade dos registos','chain'],
 ['stocks','Stocks','Matérias-primas, produtos e movimentações','box'],
 ['gestao','Gestão e rentabilidade','Custos, receitas e margens','wallet'],
 ['estatisticas','Estatísticas','Indicadores e relatórios','chart'],
 ['qr','Gerar QR Code','Etiquetas e fichas públicas dos lotes','qr'],
 ['website','Website','Páginas públicas personalizadas dos produtos','globe']
].map(([id,name,description,icon])=>({id,name,description,icon}));
export const PERMISSIONS = {businesses:'Gerir negócios',users:'Gerir utilizadores',modules:'Ativar módulos',settings:'Gerir empresa',audit:'Consultar histórico',production:'Registar produção',production_setup:'Configurar etapas e campos de produção',quality:'Gerir controlos de qualidade',website:'Publicar páginas de produto',qr:'Criar e guardar etiquetas QR',logistics:'Gerir expedições e entregas',management:'Consultar e registar custos e vendas'};
export const ROLES = {superadmin:'Super Administrador',admin:'Administrador',operator:'Operador',viewer:'Consulta'};
export function defaults(role){return role==='admin'?Object.keys(PERMISSIONS):[];}
export function allowed(user,permission){return user.role==='superadmin'||user.role==='admin'||user.permissions.includes(permission);}
