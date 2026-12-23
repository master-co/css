import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import * as z from 'zod/v4'
import MasterCSSMCPContext, { type MasterCSSMCPContextOptions } from './context'
import { getWorkspaceInfo, loadWorkspaceManifest } from './project'
import { inspectClass, previewGeneratedCSS, renderCSS, scanProject } from './scan'
import { suggestSyntax } from './language'
import { lintContent, lintProject, previewLintFixes } from './lint'
import { auditSetup } from './setup'
import { inspectDirectives } from './directives'
import { extractClasses, traceClass } from './classes'
import { queryManifest } from './manifest-query'
import { previewDirectiveFormat } from './format'
import { compareCSS } from './compare'
import { serverInstructions } from './instructions'
import { limitScan } from './report-limits'
import { jsonResourceResult, executeTool } from './result'
import { toolOutputSchema } from './output-schema'
import { projectSnapshot } from './project-comparison-schema'
import { designSystemOptions } from './design-system-schema'
import { suggestClasses } from './suggest'
import { checkContracts, getContract, listContracts, MAX_CHECK_CONTENT_LENGTH } from './contracts'

class MasterCSSMCPServer {
  readonly #server: McpServer
  readonly #context: MasterCSSMCPContext
  #disposed = false

  constructor(server: McpServer, context: MasterCSSMCPContext) {
    this.#server = server
    this.#context = context
  }

  connect(transport: Parameters<McpServer['connect']>[0]) {
    return this.#server.connect(transport)
  }

  async dispose() {
    if (this.#disposed) return
    this.#disposed = true
    this.#context.dispose()
    await this.#server.close()
  }

  [Symbol.asyncDispose]() {
    return this.dispose()
  }
}

function readPackageVersion() {
  const directory = dirname(fileURLToPath(import.meta.url))
  try {
    const pkg = JSON.parse(readFileSync(resolve(directory, '../package.json'), 'utf8')) as { version?: string }
    return pkg.version || '0.0.0'
  } catch {
    return '0.0.0'
  }
}

function registerResources(server: McpServer, context: MasterCSSMCPContext) {
  server.registerResource(
    'mastercss-workspace-manifest',
    'mastercss://workspace/manifest',
    {
      title: 'Master CSS Workspace Manifest',
      description: 'Loaded Master CSS project manifest status and entries.',
      mimeType: 'application/json'
    },
    async (uri) => jsonResourceResult(uri, await loadWorkspaceManifest(context))
  )
  server.registerResource(
    'mastercss-workspace-entries',
    'mastercss://workspace/entries',
    {
      title: 'Master CSS Workspace Entries',
      description: 'Discovered Master CSS manifest entry files.',
      mimeType: 'application/json'
    },
    async (uri) => {
      const manifest = await loadWorkspaceManifest(context)
      return jsonResourceResult(uri, {
        root: context.root,
        entries: manifest.entries
      })
    }
  )
  server.registerResource(
    'mastercss-workspace-packages',
    'mastercss://workspace/packages',
    {
      title: 'Master CSS Workspace Packages',
      description: 'Resolved Master CSS package locations for this workspace.',
      mimeType: 'application/json'
    },
    async (uri) => {
      const info = await getWorkspaceInfo(context)
      return jsonResourceResult(uri, info.packages)
    }
  )
}

function registerPrompts(server: McpServer) {
  server.registerPrompt(
    'debug-missing-css',
    {
      title: 'Debug Missing CSS',
      description: 'Guide an assistant through debugging classes that are not producing CSS.'
    },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: 'Use the Master CSS MCP tools to find out why a class has no effect. Call mastercss_inspect_class first: a class that does not match, or whose CSS browsers drop, comes with the spelling to use instead. For a valid class call mastercss_trace_class, then identify whether the issue is extraction, manifest loading, native CSS pruning, stylesheet entry configuration, or a later rule that wins in the browser.'
          }
        }
      ]
    })
  )
  server.registerPrompt(
    'review-mastercss-classes',
    {
      title: 'Review Master CSS Classes',
      description: 'Review class lists for invalid, conflicting, non-canonical, or unsorted classes.'
    },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: 'Run mastercss_lint_project, or mastercss_lint_content for a buffer. Lead with bugs: diagnostics of severity error, then unrecognizedClasses that have suggestions, then conflicts. Say which unrecognized classes are hooks for scripts or other stylesheets instead of replacing them. Only propose write previews when fixes are safe and scoped to the workspace.'
          }
        }
      ]
    })
  )
  server.registerPrompt(
    'migrate-to-mastercss',
    {
      title: 'Migrate To Master CSS',
      description: 'Plan a conversion from an external styling system to current Master CSS.'
    },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              'Use the Master CSS MCP tools to plan a migration from CSS, CSS Modules, Sass, Tailwind CSS, CSS-in-JS, or component-library styling to current Master CSS before editing.',
              'This workflow accepts external styling systems only. A project whose only styling system is Master CSS is outside its scope. Do not propose Master CSS version upgrades or invoke a version-conversion command.',
              'Named tokens use hyphens; native declarations use a parenthesized (property:value) head with full native CSS properties and explicit var() references. Verify target syntax against the current project manifest, preserve cascade behavior, and leave uncertain dynamic or custom syntax for manual review.',
              'Inspect the workspace, identify the framework, package manager, current styling systems, stylesheet entries, source extraction coverage, existing theme tokens, component classes, and available validation commands.',
              'Produce a migration plan with the recommended rendering mode, the first reviewable migration batch, CSS output risks, manual visual checks, and the formatter, lint, type-check, test, or build commands to run.',
              'Define utility tokens as direct custom properties in top-level @theme, with optional static retention or inline substitution. Keep selectors and conditions in native CSS outside @theme. Native custom properties do not register utility names.',
              'Preserve CSS output unless a deliberate behavior change is requested, keep vendor or generated CSS in place, and use write previews only for safe, scoped changes.'
            ].join('\n')
          }
        }
      ]
    })
  )
}

const contextInput = z.enum(['project', 'preset']).optional()
  .describe('"project" by default. "preset" ignores the project\'s own tokens and utilities.')
const patternsInput = z.array(z.string()).optional().describe('Globs from the workspace root, such as "src/**/*.tsx". Every source file by default.')
const rulesInput = z.string().optional().describe('Comma-separated rule names to run instead of the defaults.')
const ttlInput = z.number().int().min(1000).max(60 * 60 * 1000).optional().describe('Milliseconds until the confirmation token expires. Five minutes by default.')
const position = (description: string) => z.object({
  line: z.number().int().min(0).describe('Zero-based line.'),
  character: z.number().int().min(0).describe('Zero-based UTF-16 column.')
}).describe(description)

function registerTools(server: McpServer, context: MasterCSSMCPContext) {
  server.registerTool(
    'mastercss_suggest_classes',
    {
      title: 'Suggest Master CSS Classes',
      description: 'Turn CSS declarations into this project\'s classes, such as "display:flex; padding:16px" into "flex p(16)". Use it when you know the CSS but not the class. Returns the classes, the CSS they generate, and in remainingCss what must stay in a stylesheet. Does not check the surrounding cascade or write files.',
      inputSchema: {
        declarations: z.string().max(32768).describe('A declaration block without a selector, such as "display:flex; align-items:center; gap:1rem".'),
        context: contextInput
      },
      outputSchema: toolOutputSchema('mastercss_suggest_classes'),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
    },
    async (input) => executeTool(() => suggestClasses(context, input))
  )

  const rangeSchema = z.object({ start: position('Where the range starts.'), end: position('Where the range ends.') })

  server.registerTool(
    'mastercss_workspace_info',
    {
      title: 'Master CSS Workspace Info',
      description: 'Report the workspace root, resolved Master CSS packages, stylesheet entries and whether the project manifest loads. Call it first when results look wrong or name another project.',
      outputSchema: toolOutputSchema('mastercss_workspace_info'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async () => executeTool(() => getWorkspaceInfo(context), { includeManifest: true })
  )

  server.registerTool(
    'mastercss_setup_audit',
    {
      title: 'Audit Master CSS Setup',
      description: 'Find why Master CSS is not set up or not loading: missing packages, no stylesheet entry, integration and package-resolution problems.',
      outputSchema: toolOutputSchema('mastercss_setup_audit'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async () => executeTool(() => auditSetup(context), { includeManifest: true })
  )

  server.registerTool(
    'mastercss_inspect_class',
    {
      title: 'Inspect Master CSS Class',
      description: 'Check one class: whether it matches, the CSS it generates, the tokens it reads, and in suggestions what to write instead when it generates nothing or invalid CSS. For a whole file use mastercss_lint_content.',
      inputSchema: {
        context: contextInput,
        className: z.string().min(1).describe('One class as it would appear in markup, such as "bg-blue-60:hover@md".'),
      },
      outputSchema: toolOutputSchema('mastercss_inspect_class'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => inspectClass(context, input))
  )

  server.registerTool(
    'mastercss_trace_class',
    {
      title: 'Trace Master CSS Class',
      description: 'Explain why a class is present in or missing from the project\'s CSS: the files it was found in, scanner state, stylesheet output and its inspection. Use it for a valid class that has no effect on the page.',
      inputSchema: {
        context: contextInput,
        className: z.string().min(1).describe('The class to trace.'),
        patterns: patternsInput,
        includeCss: z.boolean().optional().describe('Include the project\'s complete generated CSS, which can be large.'),
      },
      outputSchema: toolOutputSchema('mastercss_trace_class'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => traceClass(context, input))
  )

  server.registerTool(
    'mastercss_extract_classes',
    {
      title: 'Extract Master CSS Classes',
      description: 'List the class tokens the scanner reads from a source buffer or project files, with their positions and statuses. Use it when a class in the source is not picked up.',
      inputSchema: {
        context: contextInput,
        content: z.string().optional().describe('Source text to read instead of project files.'),
        filePath: z.string().optional().describe('The path content has or will have; its extension selects the parser. index.html by default.'),
        patterns: patternsInput,
        includeRules: z.boolean().optional().describe('Include each class\'s complete inspection with its generated rules.')
      },
      outputSchema: toolOutputSchema('mastercss_extract_classes'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => extractClasses(context, input))
  )

  server.registerTool(
    'mastercss_inspect_directives',
    {
      title: 'Inspect Master CSS Directives',
      description: 'Compile a stylesheet and report its directives (@theme, @utility, @mixin, @layer and others), the manifest entries they add, dependencies, warnings and CSS. Pass content or entryPath.',
      inputSchema: {
        context: contextInput,
        content: z.string().optional().describe('CSS text to compile.'),
        filePath: z.string().optional().describe('The path content resolves its imports from.'),
        entryPath: z.string().optional().describe('A stylesheet of the workspace to compile instead of content.'),
        preserveNativeCSS: z.boolean().optional().describe('Keep native rules in the CSS output.')
      },
      outputSchema: toolOutputSchema('mastercss_inspect_directives'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => inspectDirectives(context, input))
  )

  server.registerTool(
    'mastercss_render_css',
    {
      title: 'Render Master CSS',
      description: 'Generate the CSS of a class list or HTML fragment. Lists the classes that generate nothing in invalid, with the spelling to use instead in inspections.',
      inputSchema: {
        context: contextInput,
        html: z.string().optional().describe('An HTML fragment whose classes to render.'),
        classList: z.string().optional().describe('Classes separated by spaces, such as "flex gap-sm p(16)".')
      },
      outputSchema: toolOutputSchema('mastercss_render_css'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => renderCSS(context, input))
  )

  server.registerTool(
    'mastercss_scan_project',
    {
      title: 'Scan Master CSS Project',
      description: 'Scan source files and stylesheet entries. Set includeSnapshot to capture a resolved project state for later impact comparison. Pass designSystem to inspect stylesheet token references and design policies; add routeStylesheets globs for stylesheets imported from JavaScript. In a large project the lists are shortened; omitted and scanner.counts say by how much.',
      inputSchema: {
        context: contextInput,
        patterns: patternsInput,
        classes: z.array(z.string()).optional().describe('Classes to look for in the project\'s CSS; missing ones are reported with a reason.'),
        includeCss: z.boolean().optional().describe('Include the project\'s complete generated CSS, which can be large.'),
        includeSnapshot: z.boolean().optional().describe('Return a snapshot to pass to mastercss_css_compare after an edit.'),
        designSystem: designSystemOptions.optional(),
        routeStylesheets: z.array(z.string()).optional().describe('Globs of stylesheets imported from JavaScript. Requires designSystem.')
      },
      outputSchema: toolOutputSchema('mastercss_scan_project'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(async () => limitScan(await scanProject(context, input)))
  )

  server.registerTool(
    'mastercss_manifest_query',
    {
      title: 'Query Master CSS Manifest',
      description: 'Look up what this project defines before naming it in a class: tokens and their values, utilities and their declarations, mixins, breakpoints (custom-media) and containers. Exact names come first. Without a query it returns a few of each kind and, in available, every token namespace.',
      inputSchema: {
        context: contextInput,
        query: z.string().optional().describe('Text to find in names, keys and values, such as "brand", "sm" or "1rem".'),
        kind: z.enum(['all', 'token', 'utility', 'mixin', 'custom-media', 'custom-container', 'family']).optional().describe('What to return. "token" for values, "utility" for class names, "custom-media" for breakpoints, "family" for which prefix takes which token namespace.'),
        namespace: z.string().optional().describe('A token namespace without dashes, such as "color", "spacing", "radius" or "font-size".'),
        limit: z.number().int().min(1).max(500).optional().describe('Results per kind. 50 by default, 5 when nothing narrows the query.')
      },
      outputSchema: toolOutputSchema('mastercss_manifest_query'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => queryManifest(context, input))
  )

  server.registerTool(
    'mastercss_css_compare',
    {
      title: 'Compare Master CSS Output',
      description: 'Compare class lists or source buffers under one manifest, or pass beforeSnapshot and afterSnapshot to compare resolved projects, including changed definitions and known consumers. Does not verify browser rendering.',
      inputSchema: {
        context: contextInput,
        beforeClassList: z.string().optional().describe('Classes separated by spaces. Pair it with afterClassList.'),
        afterClassList: z.string().optional(),
        beforeHtml: z.string().optional().describe('An HTML fragment. Pair it with afterHtml.'),
        afterHtml: z.string().optional(),
        beforeContent: z.string().optional().describe('Source text in the language of filePath. Pair it with afterContent.'),
        afterContent: z.string().optional(),
        beforeSnapshot: projectSnapshot.optional().describe('The snapshot mastercss_scan_project returned before the edit.'),
        afterSnapshot: projectSnapshot.optional().describe('The snapshot it returned after the edit.'),
        filePath: z.string().optional().describe('The path the content has; its extension selects the parser.')
      },
      outputSchema: toolOutputSchema('mastercss_css_compare'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => compareCSS(context, input))
  )

  server.registerTool(
    'mastercss_lint_project',
    {
      title: 'Lint Master CSS Project',
      description: 'Lint the classes of project files. Reports invalid values, conflicts and order in files, and in unrecognizedClasses every class that generates no CSS and that no loaded project stylesheet defines, with the spelling to use instead. Does not write files.',
      inputSchema: {
        context: contextInput,
        patterns: patternsInput,
        rules: rulesInput
      },
      outputSchema: toolOutputSchema('mastercss_lint_project'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => lintProject(context, input))
  )

  server.registerTool(
    'mastercss_lint_content',
    {
      title: 'Lint Master CSS Content',
      description: 'Lint the classes of a file you are writing, before or after saving it. Reports invalid values, conflicts and order in files, and in unrecognizedClasses every class that generates no CSS and that no loaded project stylesheet defines, with the spelling to use instead. Does not write files.',
      inputSchema: {
        context: contextInput,
        content: z.string().describe('The complete source text of the file.'),
        filePath: z.string().describe('The path it has or will have; its extension selects the parser.'),
        rules: rulesInput
      },
      outputSchema: toolOutputSchema('mastercss_lint_content'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => lintContent(context, input))
  )

  server.registerTool(
    'mastercss_suggest_syntax',
    {
      title: 'Suggest Master CSS Syntax',
      description: 'Return editor completions and hover information at a cursor position. To find a name use mastercss_manifest_query; to convert CSS use mastercss_suggest_classes.',
      inputSchema: {
        context: contextInput,
        content: z.string().describe('The complete source text.'),
        filePath: z.string().describe('Its path; the extension selects the language.'),
        position: position('Where the cursor is.'),
        triggerCharacter: z.string().optional().describe('The character just typed, as an editor reports it.'),
        limit: z.number().int().min(1).max(200).optional().describe('Completions to return. 50 by default.')
      },
      outputSchema: toolOutputSchema('mastercss_suggest_syntax'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => suggestSyntax(context, input))
  )

  server.registerTool(
    'mastercss_contract_list',
    {
      title: 'List Design System Contracts',
      description: 'Find the design-system components this workspace can use, from the contracts its dependencies declare in "masterCSS.contracts" and the project\'s own. Search with query before building a component by hand. Returns each contract\'s name, category and when to use it; read the markup with mastercss_contract_get. An empty list has a note that says whether nothing matches or nothing declares contracts.',
      inputSchema: {
        query: z.string().optional().describe('Words for the component, such as "dropdown menu" or "date picker". Best matches come first; when nothing answers every word, the nearest contracts are returned with a note.'),
        tier: z.string().optional().describe('Only contracts of this tier; summary.tiers lists them.'),
        category: z.string().optional().describe('Only contracts of this category; summary.categories lists them.')
      },
      outputSchema: toolOutputSchema('mastercss_contract_list'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => listContracts(context, input))
  )

  server.registerTool(
    'mastercss_contract_get',
    {
      title: 'Get Design System Contract',
      description: 'Read the contracts of the components you are about to write: their classes and where each goes, states, properties and a correct example. Pass every one a screen needs in names. A name is a contract or any class it defines.',
      inputSchema: {
        name: z.string().min(1).optional().describe('One contract or class name, such as "button" or "btn-primary".'),
        names: z.array(z.string().min(1)).max(20).optional().describe('Several at once.'),
        fields: z.array(z.string().min(1)).optional().describe('Contract fields to return instead of the ones the library calls essential; ["*"] returns all. omittedFields names what was left out.')
      },
      outputSchema: toolOutputSchema('mastercss_contract_get'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => getContract(context, input))
  )

  server.registerTool(
    'mastercss_contract_check',
    {
      title: 'Check Markup Against Contracts',
      description: 'Check markup against the contracts it uses: missing base classes, misplaced parts, missing accessible names and classes nothing defines. Pass the content you are writing, or patterns for project files. Runs the checker a design-system dependency, or the workspace package itself, declares in "masterCSS.check", in a worker thread with a time and memory limit. Does not write files; reports when no library provides a checker.',
      inputSchema: {
        content: z.string().max(MAX_CHECK_CONTENT_LENGTH).optional().describe('The complete source text to check.'),
        filePath: z.string().optional().describe('The path content has or will have. index.html by default.'),
        patterns: z.array(z.string()).optional().describe('Globs of project files to check instead of content. Omit both to check the whole project.')
      },
      outputSchema: toolOutputSchema('mastercss_contract_check'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => checkContracts(context, input))
  )

  server.registerTool(
    'mastercss_preview_fixes',
    {
      title: 'Preview Master CSS Fixes',
      description: 'Preview automatic lint fixes, or the project\'s CSS written to a file, as a diff with a confirmation token for mastercss_apply_preview. remaining lists what the fixes leave for you. Fixes sort classes and remove overridden ones; they do not replace unrecognized classes.',
      inputSchema: {
        context: contextInput,
        mode: z.enum(['lint-fixes', 'generated-css']).optional().describe('"lint-fixes" by default.'),
        patterns: patternsInput,
        rules: rulesInput,
        outputPath: z.string().optional().describe('The .css file to write. Required by "generated-css".'),
        ttlMs: ttlInput
      },
      outputSchema: toolOutputSchema('mastercss_preview_fixes'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => {
      if (input.mode !== 'generated-css') return previewLintFixes(context, input)
      if (!input.outputPath) throw Object.assign(new Error('outputPath is required when mode is "generated-css".'), { code: 'OUTPUT_PATH_REQUIRED' })
      return previewGeneratedCSS(context, {
        context: input.context,
        patterns: input.patterns,
        includeCss: true,
        outputPath: input.outputPath,
        ttlMs: input.ttlMs
      })
    })
  )

  server.registerTool(
    'mastercss_preview_directive_format',
    {
      title: 'Preview Master CSS Directive Format',
      description: 'Format the Master CSS directives of a stylesheet: returns the text for content, or a diff preview with a confirmation token for files. Does not write files.',
      inputSchema: {
        context: contextInput,
        content: z.string().optional().describe('CSS text to format.'),
        filePath: z.string().optional().describe('The path content has, or one file to preview.'),
        patterns: patternsInput,
        range: rangeSchema.optional().describe('Format only this part of content.'),
        ttlMs: ttlInput
      },
      outputSchema: toolOutputSchema('mastercss_preview_directive_format'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => previewDirectiveFormat(context, input))
  )

  server.registerTool(
    'mastercss_apply_preview',
    {
      title: 'Apply Master CSS Preview',
      description: 'Write the changes of a preview to the workspace. Refuses when a file changed since the preview or the token expired.',
      inputSchema: {
        confirmToken: z.string().min(1).describe('The confirmToken a preview returned.')
      },
      outputSchema: toolOutputSchema('mastercss_apply_preview'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false
      }
    },
    async (input) => executeTool(() => context.applyPreview(input.confirmToken))
  )
}

export function createMasterCSSMCPServer(options: MasterCSSMCPContextOptions = {}) {
  const context = new MasterCSSMCPContext(options)
  const server = new McpServer({
    name: '@master/css-mcp',
    version: readPackageVersion()
  }, { instructions: serverInstructions })
  registerResources(server, context)
  registerPrompts(server)
  registerTools(server, context)
  return new MasterCSSMCPServer(server, context)
}

export async function startMasterCSSMCPStdioServer(options: MasterCSSMCPContextOptions = {}) {
  const server = createMasterCSSMCPServer(options)
  const transport = new StdioServerTransport()
  await server.connect(transport)
  return server
}
