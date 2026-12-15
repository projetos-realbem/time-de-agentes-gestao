// Configuração pública da página de gestão. Nada aqui é segredo: o endereço do
// projeto Supabase (labdame) e a chave pública (anon), a mesma que o site do
// Lab Dame já publica. Nunca coloque aqui a chave secreta (service_role / sb_secret_).
// Ao trocar para a chave nova (sb_publishable_...), mude só a linha "chave".
window.TA_CONFIG = Object.freeze({
  url: 'https://gcdrjkqexfbuenpkvovo.supabase.co',
  chave: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdjZHJqa3FleGZidWVucGt2b3ZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM1NzU2MjksImV4cCI6MjA5OTE1MTYyOX0.vDjZxPxjsBEMk-UPEboV3uzE4wpqSvfl-XoaEw5x37Y',
  schema: 'time_agentes_api',
  storageKey: 'ta-gestao'
});
