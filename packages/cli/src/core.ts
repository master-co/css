import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Command, InvalidArgumentError, Option } from 'commander'
import { DEFAULT_SCAN_OUTPUT } from './constants'
import { parseMaxWarnings } from './options'
import type { GenerateOptions } from './generate'
import type { LintOptions } from './lint'
import type { InspectOptions } from './inspect'
import type { SuggestOptions } from './suggest'
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// Commander reports the error with the option's name and usage.
const maxWarnings = (value: string) => {
  try { return parseMaxWarnings(value) } catch (error) { throw new InvalidArgumentError((error as Error).message) }
}
const formatOption = () => new Option('--format <format>', 'Diagnostic output format: json or stylish.').choices(['json', 'stylish']).default('json')
const exitCodeOption = () => new Option('--exit-code <mode>', 'Exit code behavior: diagnostics or never.').choices(['diagnostics', 'never']).default('diagnostics')

const pkg = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8'))
export default async function runProgram(argv: string[] = process.argv) {
  const program = new Command()
  program
    .name('master-css')
    .description(pkg.description)
    .version(pkg.version || '0.0.0')
  program
    .command('generate')
    .description('Generate CSS from project source files.')
    .argument('[source paths...]', 'The glob pattern paths to scan sources')
    .option('-w, --watch', 'Watch file changes and generate CSS rules.')
    .option('-o, --output <path>', 'Specify your CSS file output path', DEFAULT_SCAN_OUTPUT)
    .option('-v, --verbose <level>', 'Verbose logging 0~N', '1')
    .addOption(new Option('--binding <binding>', 'Execution binding: auto, native, or wasm.').choices(['auto', 'native', 'wasm']).default('auto'))
    .option('--no-export', 'Print only CSS results.')
    .option('--strict', 'Fail CSS syntax or value validation before publishing any generated assets.')
    .option('--prune-native-css', 'Prune unused native CSS only in project-owned source files.')
    // Commander derives `pruneNativeCss` from the flag.
    .action(async (sourcePaths: string[], { pruneNativeCss: pruneNativeCSS, ...options }: GenerateOptions & { pruneNativeCss?: boolean }) => {
      const { default: runGenerate } = await import('./generate')
      return runGenerate(sourcePaths, { ...options, pruneNativeCSS })
    })
  program
    .command('lint')
    .description('Run machine-readable Master CSS diagnostics for source files.')
    .argument('[source paths...]', 'The glob pattern paths to lint sources')
    .option('--stdin', 'Read source content from stdin.')
    .option('--stdin-filepath <path>', 'File path used to infer the stdin source language.')
    .option('--fix', 'Apply safe class-list fixes to files.')
    .option('--fix-dry-run', 'Return fix proposals without writing files.')
    .addOption(formatOption())
    .option('--rules <rules>', 'Comma-separated lint rules, "recommended", or "all".')
    .addOption(exitCodeOption())
    .option('--max-warnings <number>', 'Exit with a non-zero status if warnings exceed this count.', maxWarnings)
    .action(async (sourcePaths: string[], options: LintOptions) => {
      const { default: runLint } = await import('./lint')
      await runLint(sourcePaths, options)
    })
  program
    .command('inspect')
    .description('Inspect scanner state, stylesheet entries, generated CSS, and missing CSS.')
    .argument('[source paths...]', 'The glob pattern paths to inspect; with --design-system, route and component stylesheets to add')
    .option('--classes <classes>', 'Whitespace-separated class names to verify in generated CSS.')
    .option('--include-css', 'Include generated CSS text in the JSON report.')
    .option('--design-system', 'Inspect token references, definition metadata, policy and collisions in managed and route stylesheets.')
    .option('--design-system-options <path>', 'JSON file containing version: 1, optional metadata and rawValuePolicy.')
    .option('--snapshot', 'Capture a resolved project snapshot as JSON.')
    .option('--compare <snapshot>', 'Compare a saved JSON snapshot with the current project.')
    .addOption(formatOption())
    .addOption(exitCodeOption())
    .option('--max-warnings <number>', 'Exit with a non-zero status if warnings exceed this count.', maxWarnings)
    .action(async (sourcePaths: string[], options: InspectOptions) => {
      const { default: runInspect } = await import('./inspect')
      await runInspect(sourcePaths, options)
    })
  program
    .command('suggest')
    .description('Suggest classes for a CSS declaration block without editing files.')
    .argument('[declarations]', 'A quoted CSS declaration block, without a selector or braces.')
    .option('--stdin', 'Read the declaration block from stdin instead of an argument.')
    .option('--cwd <path>', 'Project root used to load the active manifest.', '.')
    .action(async (declarations: string | undefined, options: SuggestOptions) => {
      const { default: runSuggest } = await import('./suggest')
      await runSuggest(declarations, options)
    })
  await program.parseAsync(argv)
  return program
}
