// Testes de tela locais: a página é servida do disco no endereço real do GitHub Pages e o Supabase
// é respondido por page.route (simulador.js). Nenhuma requisição sai para a rede.
const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: '.',
  testMatch: '*.spec.js',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  retries: 0,
  reporter: [['list']],
  use: { channel: 'chrome', headless: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', acceptDownloads: true, trace: 'retain-on-failure' },
});
