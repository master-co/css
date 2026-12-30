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
  .front, .back { position: relative; height: 84px; }
  .front { z-index: 3; width: 144px; background: whitesmoke; }
  .front > span {
    position: absolute;
    top: 48px;
    left: 24px;
    width: 112px;
    height: 80px;
    z-index: 99;
    background: teal;
    color: white;
  }
  .back {
    z-index: 2;
    width: 192px;
    margin-left: 48px;
    background: silver;
    text-align: right;
  }
</style>
<div class="front">A <span>B</span></div>
<div class="back">C</div>`,
    markup: `<div class="relative (z-index:3) h(84) w(144) (background:whitesmoke)">
  A
  <span class="absolute left(24) top(48) (z-index:99) h(80) w(112) (background:teal) (color:white)">B</span>
</div>
<div class="relative (z-index:2) h(84) w(192) ml(48) (background:silver) text-right">C</div>`
  },
  overflow: {
    native: `<style>
  article {
    color-scheme: light dark;
    width: 192px;
    border-radius: 12px;
    box-shadow: 0 6px 16px light-dark(#0004, #000b);
  }
  section { border-radius: inherit; overflow: hidden; }
  div { background: teal; color: white; height: 120px; text-align: center; }
</style>
<article><section><div>A</div></section></article>`,
    markup: `<article class="w(192) r(12) (color-scheme:light_dark) (box-shadow:0_6px_16px_light-dark(#0004,#000b))">
  <section class="(border-radius:inherit) overflow-hidden">
    <div class="h(120) (background:teal) (color:white) text-center">A</div>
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
