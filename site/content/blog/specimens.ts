/** A few lines each post is about, drawn under it on the index. A post with a cover shows its artwork instead. */
export const specimens: Record<string, { lang: string, code: string }> = {
  'master-css-v2-4': {
    lang: 'js',
    code: `// CSS from the build, and rules for what it never saw
masterCSS({ mode: 'static', backfill: true })`
  },
  'master-css-v2-3': {
    lang: 'html',
    code: `<nav class="md:flex rounded-lg"> <!-- [!code --] -->
<nav class="flex@md r-lg"> <!-- [!code ++] -->`
  },
  'master-css-v2-2': {
    lang: 'css',
    code: `@container card (--roomy), (--wide) {
  .card-body { display: grid; }
}`
  },
  'nextjs-progressive-rendering': {
    lang: 'html',
    code: `<style id="master-css">.fg-text-blue{…}</style>
<span class="fg-text-blue">New</span>`
  },
  'vite-css-generation': {
    lang: 'js',
    code: `const tones = { blue: 'bg-blue', neutral: 'bg-neutral' }
button.className = active ? tones.neutral : tones.blue`
  }
}
