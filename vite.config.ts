import { defineConfig } from 'vite'
export default defineConfig({
  build: {
    license: { fileName: 'third-party-licenses.txt' },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'kitchen-previews', test: /[/\\]\.generated[/\\]kitchen\.ts$/ },
            { name: 'city-stories', test: /[/\\]src[/\\]storylines\.json$/ },
            { name: 'recipe-catalog', test: /[/\\]src[/\\]catalog\.json$/ },
            { name: 'restaurant-data', test: /[/\\]src[/\\](?!storylines|catalog)[^/\\]+\.json$/ },
            { name: 'save-schema', test: /[/\\]node_modules[/\\]zod[/\\]/ },
          ],
        },
      },
    },
  },
})
