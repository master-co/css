import type { Language } from '../language.ts'

export const tutorials: Record<string, Record<Language, string>> = {
  'position': {
    en: 'which CSS position should I use', tw: 'CSS 定位怎麼選',
    cn: 'CSS 定位怎么选', ja: 'position の使い分け',
    ko: 'position 차이', th: 'เลือก position อย่างไร'
  },
  'sticky': {
    en: 'why is my sticky header not sticking', tw: '為什麼 sticky 沒有貼在頂端',
    cn: 'sticky 为什么不生效', ja: 'sticky が効かない',
    ko: 'sticky 안됨', th: 'ทำไม sticky ไม่ทำงาน'
  },
  'z-index': {
    en: 'why is my menu behind another element', tw: '為什麼 z-index 沒有效果',
    cn: 'z-index 为什么不生效', ja: 'z-index が効かない',
    ko: 'z-index 안됨', th: 'ทำไม z-index ไม่ทำงาน'
  },
  'overflow': {
    en: 'why is my box shadow clipped', tw: '圓角陰影被裁掉',
    cn: '圆角阴影被裁剪', ja: '影が切れる',
    ko: '그림자 잘림', th: 'เงาถูกตัด'
  },
  'auto-fit': {
    en: 'when to use auto-fit vs auto-fill', tw: 'auto-fit 和 auto-fill 的差別',
    cn: 'auto-fit 和 auto-fill 的区别', ja: 'auto-fit と auto-fill の違い',
    ko: 'auto-fit auto-fill 차이', th: 'auto-fit กับ auto-fill ต่างกันอย่างไร'
  },
  'gap': {
    en: 'how to space wrapped flex rows', tw: 'flex 換行間距',
    cn: 'flex 换行间距', ja: '折り返しの行間',
    ko: 'flex 줄바꿈 간격', th: 'ระยะห่างระหว่างบรรทัด flex'
  }
}
