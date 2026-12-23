// Shared by the planner and the command. This module has no imports, so the command's
// declarations can name these types without a value import of the package root.
export const FRAMEWORKS = ['none', 'vite', 'react', 'react-router', 'tanstack-start', 'vue', 'nextjs', 'svelte', 'nuxt', 'astro', 'webpack', 'rspack', 'rsbuild', 'laravel', 'lit', 'angular'] as const
export const PACKAGE_MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'] as const
