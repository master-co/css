// The two programs share the same content and constraints. The native example
// runs in a blank document. The class version assumes the public default preset.
export const examples = {
  position: {
    native: `<style>
  .card { position: relative; height: 96px; }
  .pin { position: absolute; top: 8px; right: 8px; }
</style>
<article class="card">A <span class="pin">B</span></article>`,
    markup: `<article class="relative h(96)">
  A <span class="absolute top(8) right(8)">B</span>
</article>`
  },
  sticky: {
    native: `<style>
  section { height: 144px; overflow: auto; }
  header { position: sticky; top: 0; background: white; color: black; }
  main { height: 320px; }
</style>
<section>
  <p>A</p>
  <header>B</header>
  <main>C</main>
</section>`,
    markup: `<section class="h(144) overflow-auto">
  <p>A</p>
  <header class="sticky top(0) (background:white) (color:black)">B</header>
  <main class="h(320)">C</main>
</section>`
  },
  'z-index': {
    native: `<style>
  .front, .back { position: relative; }
  .front { z-index: 3; }
  span { position: absolute; top: 1em; left: 0; z-index: 99; background: teal; }
  .back { z-index: 2; background: silver; }
</style>
<div class="front">A <span>B</span></div>
<div class="back">C</div>`,
    markup: `<div class="relative (z-index:3)">
  A <span class="absolute (top:1em) left(0) (z-index:99) (background:teal)">B</span>
</div>
<div class="relative (z-index:2) (background:silver)">C</div>`
  },
  overflow: {
    native: `<style>
  article { border-radius: 12px; box-shadow: 0 6px 16px #0004; }
  section { border-radius: inherit; overflow: hidden; }
  div { background: teal; height: 96px; }
</style>
<article><section><div>A</div></section></article>`,
    markup: `<article class="r(12) (box-shadow:0_6px_16px_#0004)">
  <section class="(border-radius:inherit) overflow-hidden">
    <div class="(background:teal) h(96)">A</div>
  </section>
</article>`
  },
  'auto-fit': {
    native: `<style>
  section {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(6rem, 1fr));
    gap: 8px;
  }
  div { background: silver; }
</style>
<section><div>A</div><div>B</div></section>`,
    markup: `<section class="grid (grid-template-columns:repeat(auto-fit,minmax(6rem,1fr))) gap(8)">
  <div class="(background:silver)">A</div>
  <div class="(background:silver)">B</div>
</section>`
  },
  gap: {
    native: `<style>
  section {
    display: flex;
    flex-wrap: wrap;
    width: 184px;
    height: 144px;
    align-content: flex-start;
    gap: 24px 8px;
  }
  div { width: 80px; height: 52px; background: silver; }
</style>
<section><div>A</div><div>B</div><div>C</div><div>D</div></section>`,
    markup: `<section class="flex flex-wrap w(184) h(144) content-start row-gap(24) col-gap(8)">
  <div class="w(80) h(52) (background:silver)">A</div>
  <div class="w(80) h(52) (background:silver)">B</div>
  <div class="w(80) h(52) (background:silver)">C</div>
  <div class="w(80) h(52) (background:silver)">D</div>
</section>`
  }
}

export type Lesson = keyof typeof examples

export function classesOf(lesson: Lesson) {
  return [...new Set([...examples[lesson].markup.matchAll(/class="([^"]+)"/g)].flatMap(match => match[1].split(' ')))]
}
