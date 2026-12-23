/**
 * What an agent needs before its first class, whether or not it has the skill. Clients cut long instructions
 * off (Claude Code at 2 KB), so the grammar comes first and each line has to prevent a mistake agents make.
 */
export const serverInstructions = `Master CSS class names are not Tailwind's. A wrong name generates no CSS and no build reports it, so check what you write.

Grammar: name, then :state, then @condition, then !
- Named utilities: flex, grid, items-center, justify-between, w-full, truncate
- Tokens: p-md, gap-sm, r-lg, bg-blue-60, fg-gray-50, text-sm, font-bold
- Pixels, without a unit: p(16), w(320), b(1); columns: grid-cols(3)
- Any other declaration: (width:50%), (z-index:10), (border:1px_solid_red); _ is a space
- States and conditions follow the name: bg-blue-60:hover, grid-cols(3)@md, flex:hover@md, flex@dark
Not hover:bg-blue-500, md:flex, p-4, rounded-lg, w-[50%] or w(50%).
Color steps run from 0 (lightest) to 100, so gray-50 is a middle gray. Preset breakpoints: xs 768px, sm 834px, md 1024px, lg 1280px.
Text color is fg-*, text size is text-*. With the preset, surface, line and text roles (bg-surface-raised, b-line-divider, fg-text-muted) follow light and dark, and a status label is bg-green/.1 fg-text-green.

Workflow:
1. Tokens differ per project: look names up with mastercss_manifest_query (kind "token", a namespace such as color or spacing).
2. With CSS in hand and no class in mind, call mastercss_suggest_classes.
3. If mastercss_contract_list returns contracts, search it for each component and read the ones you use with mastercss_contract_get before writing markup.
4. After writing, call mastercss_lint_content with the file. Fix diagnostics and every unrecognizedClasses entry that has suggestions. Check contract markup with mastercss_contract_check.
Use mastercss_inspect_class for one uncertain class and mastercss_workspace_info or mastercss_setup_audit when the project does not load. context "preset" ignores the project's tokens: use it only outside a project.`
