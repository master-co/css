import type { Language } from '../language.ts'

// Search-only phrases. A reader may ask for transparency while the
// article and its controls correctly describe opacity.
const alternatives: Record<string, Record<Exclude<Language, 'en'>, string[]>> = {
  'place-items': { tw: ['水平垂直置中'], cn: ['水平垂直居中'], ja: ['縦横中央揃え'], ko: ['가로 세로 가운데 정렬'], th: ['จัดกึ่งกลางทั้งสองแกน'] },
  'object-fit': { tw: ['圖片裁切'], cn: ['图片裁剪'], ja: ['画像のトリミング'], ko: ['이미지 자르기'], th: ['ครอบตัดรูปภาพ'] },
  'grid-template-columns': { tw: ['網格欄寬'], cn: ['网格列宽'], ja: ['グリッドの列幅'], ko: ['그리드 열 너비'], th: ['ความกว้างคอลัมน์กริด'] },
  'font-size': { tw: ['字級', '字體大小'], cn: ['字体大小'], ja: ['文字サイズ'], ko: ['폰트 크기'], th: ['ขนาดฟอนต์'] },
  'text-overflow': { tw: ['省略號'], cn: ['省略号'], ja: ['三点リーダー'], ko: ['말줄임표'], th: ['จุดไข่ปลา'] },
  'multiline-cutoff': { tw: ['多行省略號', '多行省略'], cn: ['多行省略号', '多行省略'], ja: ['複数行の省略', '複数行の三点リーダー'], ko: ['여러 줄 말줄임표', '여러 줄 말줄임'], th: ['จุดไข่ปลาหลายบรรทัด', 'ตัดข้อความหลายบรรทัด'] },
  'font-weight': { tw: ['字型粗細', '粗體'], cn: ['字体粗细', '加粗'], ja: ['太字'], ko: ['폰트 굵기'], th: ['น้ำหนักฟอนต์'] },
  'line-height': { tw: ['行距'], cn: ['行间距'], ja: ['行間'], ko: ['행간'], th: ['ระยะห่างบรรทัด'] },
  'user-select': { tw: ['禁止選取'], cn: ['禁止选中'], ja: ['選択禁止'], ko: ['선택 방지'], th: ['ห้ามเลือกข้อความ'] },
  'text-decoration-line': { tw: ['刪除線'], cn: ['删除线'], ja: ['取り消し線'], ko: ['취소선'], th: ['ขีดฆ่า'] },
  'white-space': { tw: ['不換行'], cn: ['不换行'], ja: ['改行しない'], ko: ['줄바꿈 금지'], th: ['ไม่ขึ้นบรรทัดใหม่'] },
  'opacity': { tw: ['透明度'], cn: ['透明度'], ja: ['透明度'], ko: ['투명도'], th: ['ความโปร่งใส'] },
  'border': { tw: ['框線'], cn: ['边框线'], ja: ['ボーダー'], ko: ['경계선'], th: ['ขอบ'] },
  'border-radius': { tw: ['圓角'], cn: ['圆角'], ja: ['角の丸み'], ko: ['둥근 모서리'], th: ['มุมมน'] },
  'border-image': { tw: ['圖片邊框'], cn: ['图片边框'], ja: ['画像ボーダー'], ko: ['이미지 테두리'], th: ['เส้นขอบแบบภาพ'] },
  'border-spacing': { tw: ['表格間距'], cn: ['单元格间隔'], ja: ['セル間隔'], ko: ['셀 사이 간격'], th: ['ช่องว่างระหว่างเซลล์'] },
  'outline': { tw: ['輪廓'], cn: ['外轮廓'], ja: ['輪郭線'], ko: ['윤곽선'], th: ['เส้นรอบกรอบ'] },
  'box-shadow': { tw: ['區塊陰影'], cn: ['盒阴影'], ja: ['ボックスシャドウ'], ko: ['박스 그림자'], th: ['เงาของกล่อง'] },
  'shape-outside': { tw: ['文繞圖'], cn: ['图文环绕'], ja: ['文字の回り込み'], ko: ['글자 감싸기'], th: ['ข้อความล้อมภาพ'] },
  'clip-path': { tw: ['剪裁'], cn: ['裁切'], ja: ['切り抜き'], ko: ['오려내기'], th: ['การตัดภาพ'] },
  'backdrop-filter': { tw: ['毛玻璃'], cn: ['毛玻璃'], ja: ['すりガラス'], ko: ['배경 흐림'], th: ['กระจกฝ้า'] },
  'translate': { tw: ['位移'], cn: ['移动'], ja: ['移動'], ko: ['위치 이동'], th: ['เลื่อนกล่อง'] },
  'transform-origin': { tw: ['旋轉軸心'], cn: ['旋转中心'], ja: ['回転の支点'], ko: ['회전 중심'], th: ['จุดหมุน'] },
  'animation-duration': { tw: ['動畫持續時間'], cn: ['动画持续时间'], ja: ['アニメーションの長さ'], ko: ['애니메이션 지속 시간'], th: ['เวลาเล่นต่อรอบ'] },
  'animation-fill-mode': { tw: ['動畫前後樣式'], cn: ['动画前后样式'], ja: ['フィルモード'], ko: ['채우기 모드'], th: ['สไตล์นอกช่วงเล่น'] },
  'transition-duration': { tw: ['轉場持續時間'], cn: ['过渡时间'], ja: ['トランジション時間'], ko: ['전환 시간'], th: ['เวลาเปลี่ยนค่า'] }
}

export function otherTerms(id: string, locale: Language) {
  return locale === 'en' ? [] : alternatives[id]?.[locale] ?? []
}
