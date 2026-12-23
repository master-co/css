export default defineNuxtConfig({
  css: ['~/app.css'],
  experimental: { componentIslands: true },
  modules: [
    ['../../../src/module', {
      mode: 'static'
    }]
  ],
})
