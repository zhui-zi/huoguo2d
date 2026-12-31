import { defineConfig } from 'vite'
export default defineConfig({
  plugins: [
    {
      name: 'prioritize-game-styles',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          // Let the loading screen paint before module preloads occupy each connection.
          const styles = /<link rel="stylesheet"[^>]*>/g
          return html
            .replace(styles, '')
            .replace('</title>', '</title>\n    ' + (html.match(styles) ?? []).join('\n    '))
        },
      },
    },
  ],
  build: {
    license: { fileName: 'third-party-licenses.txt' },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'renderer',
              test: /[/\\]node_modules[/\\]pixi\.js[/\\]/,
              minShareCount: 2,
              includeDependenciesRecursively: false,
            },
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
