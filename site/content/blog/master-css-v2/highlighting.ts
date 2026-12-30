export const highlightingTitle = 'Read the parts of a class'
export const highlightingSource = `<h2 class="m(0) text-lg">Field notes</h2>
<a class="fg-blue-70:hover@sm" href="/journal">
  Read the journal
</a>`
export const highlightingCaption = 'Hover or Tab into a class value to reveal its syntax colors. Touch devices show them directly. This web demo uses Master CSS semantic analysis; VS Code follows the editor cursor.'
export const highlightingDescription = 'The first class list contains the numeric function m(0) and the text-lg token utility. The second combines fg-blue-70, the :hover selector and the @sm media condition. Highlighting distinguishes these parts without changing the generated CSS.'

export function highlightingMarkdown({ title, description, caption }: { title: string; description: string; caption: string }) {
  return `**${title}**\n\n\`\`\`html\n${highlightingSource}\n\`\`\`\n\n${description}\n\n${caption}`
}
