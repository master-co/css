import type { Language } from '../language.ts'

export const concepts: Record<string, Record<Language, string>> = {
  'cascade-order': {
    en: 'which CSS rule wins', tw: '哪一條 CSS 規則會生效',
    cn: '哪条 CSS 规则会生效', ja: 'どの CSS ルールが優先されるか',
    ko: '어떤 CSS 규칙이 우선할까', th: 'กฎ CSS ไหนมีผล'
  },
  'specificity': {
    en: 'calculate selector specificity', tw: '怎麼算選擇器權重',
    cn: '怎么计算选择器优先级', ja: 'セレクターの詳細度の計算',
    ko: '선택자 명시도 계산', th: 'คำนวณความเจาะจงของซีเล็กเตอร์'
  },
  'inheritance': {
    en: 'which CSS properties inherit', tw: '哪些 CSS 屬性會繼承',
    cn: '哪些 CSS 属性会继承', ja: '継承される CSS プロパティ',
    ko: '상속되는 CSS 속성', th: 'พร็อพเพอร์ตี CSS ที่สืบทอดได้'
  },
  'subgrid': {
    en: 'share grid tracks with children', tw: '子網格共用父層欄寬',
    cn: '子网格共用父级列宽', ja: '親グリッドの列幅を引き継ぐ',
    ko: '부모 그리드 열 너비 공유', th: 'ใช้ความกว้างคอลัมน์ร่วมกับกริดแม่'
  },
  'container-queries': {
    en: 'responsive to parent width', tw: '依父層寬度調整排版',
    cn: '根据父元素宽度调整布局', ja: '親要素の幅でレイアウトを変える',
    ko: '부모 너비에 따라 레이아웃 변경', th: 'ปรับเลย์เอาต์ตามความกว้างของกล่องแม่'
  },
  'media-queries': {
    en: 'CSS breakpoints', tw: '響應式斷點',
    cn: '响应式断点', ja: 'レスポンシブのブレークポイント',
    ko: '반응형 중단점', th: 'เบรกพอยต์ของ CSS'
  },
  'initial-unset-revert': {
    en: 'reset a CSS property', tw: '重設 CSS 屬性',
    cn: '重置 CSS 属性', ja: 'CSS プロパティをリセット',
    ko: 'CSS 속성 초기화', th: 'รีเซ็ตพร็อพเพอร์ตี CSS'
  },
  'cascade-layers': {
    en: 'CSS layer order', tw: '串接層順序',
    cn: '层叠层顺序', ja: 'カスケードレイヤーの順序',
    ko: '캐스케이드 레이어 순서', th: 'ลำดับคาสเคดเลเยอร์'
  },
  'custom-property-fallback': {
    en: 'CSS variable default value', tw: 'CSS 變數預設值',
    cn: 'CSS 变量默认值', ja: 'CSS 変数の既定値',
    ko: 'CSS 변수 기본값', th: 'ค่าเริ่มต้นของตัวแปร CSS'
  },
  'writing-axes': {
    en: 'block axis vs inline axis', tw: '區塊軸與行內軸',
    cn: '块轴与行内轴', ja: 'ブロック軸とインライン軸の違い',
    ko: '블록 축과 인라인 축 차이', th: 'แกนบล็อกกับแกนอินไลน์'
  },
  'bidi-isolation': {
    en: 'mix RTL and LTR text', tw: '混排左右書寫方向',
    cn: '混排左右书写方向', ja: '右書きと左書きの混在',
    ko: '양방향 텍스트 섞기', th: 'ผสมข้อความจากซ้ายและขวา'
  },
  'line-breaking': {
    en: 'pre-line vs pre-wrap', tw: 'pre-line 和 pre-wrap 的差別',
    cn: 'pre-line 和 pre-wrap 的区别', ja: 'pre-line と pre-wrap の違い',
    ko: 'pre-line pre-wrap 차이', th: 'pre-line กับ pre-wrap ต่างกันอย่างไร'
  },
  'flex-free-space': {
    en: 'how flex grow distributes space', tw: 'Flex 剩餘空間怎麼分',
    cn: 'Flex 剩余空间怎么分', ja: 'Flex の余りを分配する',
    ko: '플렉스 남는 공간 분배', th: 'การแบ่งพื้นที่เหลือใน flex'
  },
  'flex-negative-space': {
    en: 'how flex shrink is calculated', tw: 'Flex 縮小比例怎麼算',
    cn: 'Flex 收缩比例怎么算', ja: 'Flex の縮小量の計算',
    ko: '플렉스 축소량 계산', th: 'คำนวณขนาดที่หดใน flex'
  },
  'flex-cross-axis': {
    en: 'flex main axis and cross axis', tw: 'Flex 主軸與交叉軸',
    cn: 'Flex 主轴与交叉轴', ja: 'Flex の主軸と交差軸',
    ko: '플렉스 주축과 교차축', th: 'แกนหลักและแกนขวางของ flex'
  },
  'margin-collapse': {
    en: 'why vertical margins overlap', tw: '垂直外距重疊',
    cn: '垂直外边距折叠', ja: '上下のマージンが相殺される',
    ko: '세로 마진 상쇄', th: 'ระยะขอบนอกแนวตั้งยุบรวมกัน'
  },
  'formatting-context': {
    en: 'what is a BFC', tw: '區塊格式化上下文',
    cn: '块级格式化上下文', ja: 'ブロック整形コンテキスト',
    ko: '블록 서식 문맥', th: 'บริบทการจัดรูปแบบบล็อก'
  },
  'intrinsic-sizes': {
    en: 'min-content vs max-content', tw: '內容決定寬度',
    cn: '内容决定宽度', ja: '内容に応じて幅を決める',
    ko: '콘텐츠에 따른 너비', th: 'ความกว้างตามเนื้อหา'
  },
  'grid-fr': {
    en: 'what does 1fr mean', tw: '1fr 是多少',
    cn: '1fr 是多少', ja: '1fr の意味',
    ko: '1fr 뜻', th: '1fr คืออะไร'
  },
  'grid-auto-placement': {
    en: 'how grid items are placed', tw: 'Grid 自動排列順序',
    cn: 'Grid 自动排列顺序', ja: 'グリッドの自動配置順',
    ko: '그리드 자동 배치 순서', th: 'ลำดับการจัดวางอัตโนมัติในกริด'
  },
  'grid-line-names': {
    en: 'named grid lines', tw: '網格線命名',
    cn: '网格线命名', ja: 'グリッド線に名前を付ける',
    ko: '그리드 선 이름 지정', th: 'ตั้งชื่อเส้นกริด'
  },
  'replaced-elements': {
    en: 'what is a replaced element', tw: '什麼是替換元素',
    cn: '什么是替换元素', ja: '置換要素とは',
    ko: '대체 요소란', th: 'องค์ประกอบที่ถูกแทนที่คืออะไร'
  },
  'inline-formatting': {
    en: 'how line boxes work', tw: '行盒如何排版',
    cn: '行盒如何布局', ja: '行ボックスの仕組み',
    ko: '줄 상자의 원리', th: 'การจัดวางกล่องบรรทัด'
  },
  'baseline-alignment': {
    en: 'align text and icon baseline', tw: '圖示對齊文字基線',
    cn: '图标对齐文字基线', ja: 'アイコンと文字のベースラインを揃える',
    ko: '아이콘과 텍스트 기준선 정렬', th: 'จัดไอคอนตรงเส้นฐานข้อความ'
  },
  'alpha-compositing': {
    en: 'overlapping transparent colors', tw: '半透明色疊加',
    cn: '半透明颜色叠加', ja: '半透明の色を重ねる',
    ko: '반투명 색상 겹치기', th: 'ซ้อนสีโปร่งแสง'
  },
  'transform-order': {
    en: 'rotate then translate', tw: '先旋轉還是先平移',
    cn: '先旋转还是先平移', ja: '回転と移動の順序',
    ko: '회전과 이동 순서', th: 'ลำดับการหมุนและเลื่อน'
  },
  'motion-curves': {
    en: 'CSS easing functions', tw: '動畫緩動曲線',
    cn: '动画缓动曲线', ja: 'イージングの違い',
    ko: '애니메이션 가속 곡선', th: 'เส้นโค้งการเคลื่อนไหว'
  },
  'pseudo-elements': {
    en: 'before and after in CSS', tw: '偽元素產生內容',
    cn: '伪元素生成内容', ja: '擬似要素で内容を追加',
    ko: '의사 요소로 콘텐츠 추가', th: 'เพิ่มเนื้อหาด้วยองค์ประกอบเทียม'
  },
  'color-interpolation': {
    en: 'CSS color mixing', tw: 'CSS 混色',
    cn: 'CSS 混色', ja: 'CSS で色を混ぜる',
    ko: 'CSS로 색 섞기', th: 'ผสมสีด้วย CSS'
  },
  'currentcolor': {
    en: 'use text color for borders', tw: '框線沿用文字顏色',
    cn: '边框沿用文字颜色', ja: '枠線に文字色を使う',
    ko: '테두리에 글자색 사용', th: 'ใช้สีข้อความกับเส้นขอบ'
  },
  'feature-queries': {
    en: 'check CSS browser support', tw: '偵測瀏覽器支援',
    cn: '检测浏览器支持', ja: 'ブラウザーの CSS 対応を判定',
    ko: '브라우저 CSS 지원 확인', th: 'ตรวจว่าเบราว์เซอร์รองรับ CSS หรือไม่'
  },
  'structural-selectors': {
    en: 'nth-child vs nth-of-type', tw: '選取第幾個子元素',
    cn: '选择第几个子元素', ja: '何番目の子要素かで選ぶ',
    ko: '몇 번째 자식인지 선택하기', th: 'เลือกองค์ประกอบลูกตามลำดับ'
  },
  'relational-selectors': {
    en: 'CSS parent selector', tw: 'CSS 父層選擇器',
    cn: 'CSS 父元素选择器', ja: 'CSS の親セレクター',
    ko: 'CSS 부모 선택자', th: 'ซีเล็กเตอร์แม่ใน CSS'
  },
  'min-max-clamp': {
    en: 'clamp minimum and maximum', tw: '限制尺寸上下限',
    cn: '限制尺寸上下限', ja: 'サイズの上限と下限',
    ko: '크기 상한과 하한', th: 'จำกัดขนาดต่ำสุดและสูงสุด'
  },
  'calc-mixed-units': {
    en: 'subtract pixels from percentage', tw: '百分比減像素',
    cn: '百分比减像素', ja: 'パーセントからピクセルを引く',
    ko: '백분율에서 픽셀 빼기', th: 'ลบพิกเซลออกจากเปอร์เซ็นต์'
  },
  'box-model': {
    en: 'content-box vs border-box', tw: 'CSS 盒模型怎麼算',
    cn: 'CSS 盒模型怎么算', ja: 'ボックスモデルの計算',
    ko: '박스 모델 계산', th: 'คำนวณขนาดตามโมเดลกล่อง'
  },
  'relative-font-units': {
    en: 'em vs rem', tw: 'em 和 rem 的差別',
    cn: 'em 和 rem 的区别', ja: 'em と rem の違い',
    ko: 'em rem 차이', th: 'ความต่างของ em กับ rem'
  },
  'percentage-bases': {
    en: 'percentage relative to what', tw: '百分比以誰為基準',
    cn: '百分比相对谁计算', ja: 'パーセントの基準は何か',
    ko: '백분율의 기준', th: 'เปอร์เซ็นต์เทียบกับอะไร'
  },
  'viewport-units': {
    en: 'vw vs %', tw: 'vw 和百分比的差別',
    cn: 'vw 和百分比的区别', ja: 'vw とパーセントの違い',
    ko: 'vw와 퍼센트 차이', th: 'vw กับเปอร์เซ็นต์ต่างกันอย่างไร'
  }
}
