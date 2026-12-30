import type { Page } from '@playwright/test'

/** Classes that set the same properties through shorthands, sides, natives, states and conditions. */
export const CLASSES = [
  'm-md', 'm(8)', 'mx-lg', 'mt(4)', 'ml(0)', '(margin:2px)', '(margin-top:9px)', 'mxs(10)',
  'p-sm', 'p-xl@xs', 'px(6)', 'pt(3)', '(padding:1px)', '(padding-left:5px)@media(width>=1px)',
  'b(2)', 'bt(0)', 'b-solid', 'b-red-60', '(border:1px_dotted_blue)', '(border-top-color:lime)',
  'r-md', 'pill', 'rtl(4)', '(border-radius:3px)', 'w(80)', 'w-full', '(width:50%)', 'size(20)', '(inline-size:30px)', 'min-w(10)',
  'text-sm', 'text-lg', 'font-bold', '(font:12px/2_serif)', 'leading(20)', '(line-height:3)', 'fg-red-60', 'fg-blue-60@xs', '(color:green)',
  'bg-gray-10', '(background:red)', '(background-color:blue)@supports(display:grid)', 'flex', 'grid', 'block', 'hidden@print', 'inline-flex@xs',
  'gap-md', 'gap(2)', 'col-gap(9)', '(row-gap:7px)', 'items-center', '(place-items:start)', 'justify-between', '(justify-content:end)',
  'truncate', 'whitespace-normal', '(overflow:visible)', '(overflow-x:auto)', 'fg-red-60:first-child', 'bg-gray-20:nth-child(2n)', '(color:teal)!',
  '(outline:1px_solid)', '(outline-color:red)', '(inset:1px)', '(top:3px)', 'abs', 'rel', 'animate-fade', '(animation-duration:9s)', '(all:unset)', '(--x:1)', 'opacity(.5)'
]

/** Paragraphs with random classes, the same for a seed. */
export function elements(count: number, seed: number) {
  let state = seed
  const next = (limit: number) => (state = (Math.imul(state, 1103515245) + 12345) >>> 0, (state >>> 8) % limit)
  return Array.from({ length: count }, (_, index) => {
    const classes = Array.from({ length: 5 }, () => CLASSES[next(CLASSES.length)])
    return `<p id="e${index}" class="${classes.join(' ').replaceAll('>', '&gt;')}">${index}</p>`
  })
}

/** Every computed property of the children of `<main>`. */
export async function computedStyles(page: Page) {
  return await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.cancel()
    return [...document.querySelectorAll('main > *')].map((element) => {
      const style = getComputedStyle(element)
      return Object.fromEntries([...style].map((name) => [name, style.getPropertyValue(name)]))
    })
  })
}
