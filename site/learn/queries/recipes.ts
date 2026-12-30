import type { Language } from '../language.ts'

export const recipes: Record<string, Record<Language, string>> = {
  'focus-within-field': {
    en: 'highlight input wrapper on focus', tw: '輸入框取得焦點時標示整組欄位',
    cn: '输入框获得焦点时高亮整个字段组', ja: 'フォーカス時に入力欄の親を強調',
    ko: '입력란에 포커스가 있을 때 부모 요소 강조', th: 'เน้นกรอบช่องกรอกเมื่อมีโฟกัส'
  },
  'checklist-state': {
    en: 'style checked list items', tw: '標示已勾選的項目',
    cn: '标出已选中的项目', ja: 'チェック済み項目の見た目を変える',
    ko: '체크한 항목 꾸미기', th: 'เปลี่ยนสไตล์รายการที่เลือก'
  },
  'disclosure-marker': {
    en: 'custom details arrow', tw: '自訂展開箭頭',
    cn: '自定义展开箭头', ja: '開閉の矢印を変える',
    ko: '펼침 화살표 바꾸기', th: 'ปรับลูกศรเปิดปิด'
  },
  'skip-link': {
    en: 'skip to main content', tw: '跳到主要內容',
    cn: '跳到主要内容', ja: '本文にスキップ',
    ko: '본문 바로가기', th: 'ข้ามไปเนื้อหาหลัก'
  },
  'visually-hidden': {
    en: 'screen reader only text', tw: '只讓螢幕閱讀器讀到',
    cn: '仅供屏幕阅读器读取', ja: 'スクリーンリーダー専用テキスト',
    ko: '스크린 리더 전용 텍스트', th: 'ข้อความสำหรับโปรแกรมอ่านหน้าจอเท่านั้น'
  },
  'horizontal-gallery': {
    en: 'horizontal scrolling image gallery', tw: '橫向捲動相簿',
    cn: '横向滚动相册', ja: '横スクロールのギャラリー',
    ko: '가로 스크롤 갤러리', th: 'แกลเลอรีเลื่อนแนวนอน'
  },
  'striped-table': {
    en: 'zebra stripes on table rows', tw: '表格隔列上色',
    cn: '表格隔行变色', ja: '表の行を交互に色分け',
    ko: '표 행에 번갈아 색 넣기', th: 'สลับสีแต่ละแถวของตาราง'
  },
  'pinned-table-column': {
    en: 'freeze first column of table', tw: '固定表格第一欄',
    cn: '固定表格第一列', ja: '表の先頭列を固定',
    ko: '표 첫 열 고정', th: 'ตรึงคอลัมน์แรกของตาราง'
  },
  'loading-dots': {
    en: 'three dot loading animation', tw: '三個點的載入動畫',
    cn: '三个点的加载动画', ja: '三つの点の読み込みアニメーション',
    ko: '점 세 개 로딩 애니메이션', th: 'แอนิเมชันโหลดแบบสามจุด'
  },
  'print-link-urls': {
    en: 'print link addresses', tw: '列印時顯示網址',
    cn: '打印时显示网址', ja: '印刷時にリンク先を表示',
    ko: '인쇄할 때 링크 주소 표시', th: 'แสดงที่อยู่ลิงก์เมื่อพิมพ์'
  },
  'avatar-stack': {
    en: 'overlapping avatars', tw: '大頭貼重疊排列',
    cn: '头像重叠排列', ja: 'アバターを重ねる',
    ko: '프로필 사진 겹치기', th: 'เรียงรูปโปรไฟล์ซ้อนกัน'
  },
  'notification-dot': {
    en: 'red dot on icon', tw: '圖示右上角紅點',
    cn: '图标右上角红点', ja: 'アイコンの右上に赤い点',
    ko: '아이콘 오른쪽 위 빨간 점', th: 'จุดแดงมุมขวาบนของไอคอน'
  },
  'status-pill': {
    en: 'rounded status label', tw: '圓角狀態標籤',
    cn: '圆角状态标签', ja: '角丸のステータスラベル',
    ko: '둥근 상태 레이블', th: 'ป้ายสถานะมุมมน'
  },
  'progress-meter': {
    en: 'CSS progress bar', tw: 'CSS 進度條',
    cn: 'CSS 进度条', ja: 'CSS の進捗バー',
    ko: 'CSS 진행률 표시줄', th: 'แถบความคืบหน้าด้วย CSS'
  },
  'star-rating': {
    en: 'half star rating', tw: '半顆星評分',
    cn: '半颗星评分', ja: '星半分の評価',
    ko: '별 반 개 평점', th: 'คะแนนครึ่งดาว'
  },
  'aspect-video': {
    en: 'responsive video aspect ratio', tw: '影片等比例縮放',
    cn: '视频等比缩放', ja: '動画の縦横比を保つ',
    ko: '동영상 비율 유지', th: 'รักษาสัดส่วนวิดีโอ'
  },
  'cover-caption': {
    en: 'text over a cover image', tw: '封面圖片上加文字',
    cn: '封面图片上加文字', ja: 'カバー画像に文字を重ねる',
    ko: '표지 이미지에 텍스트 겹치기', th: 'วางข้อความบนภาพปก'
  },
  'gradient-text': {
    en: 'CSS text gradient', tw: '漸層文字',
    cn: '渐变文字', ja: 'グラデーション文字',
    ko: '그라데이션 텍스트', th: 'ข้อความไล่สี'
  },
  'striped-surface': {
    en: 'diagonal striped background', tw: '斜條紋背景',
    cn: '斜条纹背景', ja: '斜めストライプの背景',
    ko: '사선 줄무늬 배경', th: 'พื้นหลังลายทางทแยง'
  },
  'speech-bubble': {
    en: 'chat bubble with triangle', tw: '對話框小三角形',
    cn: '对话气泡小三角形', ja: '三角の付いた吹き出し',
    ko: '삼각형 꼬리 말풍선', th: 'กล่องข้อความมีหางสามเหลี่ยม'
  },
  'intrinsic-card-grid': {
    en: 'responsive card grid without media queries', tw: '不用媒體查詢的卡片網格',
    cn: '不用媒体查询的卡片网格', ja: 'メディアクエリー不要のカード配置',
    ko: '미디어 쿼리 없이 카드 그리드 만들기', th: 'กริดการ์ดที่ไม่ต้องใช้มีเดียคิวรี'
  },
  'full-bleed-band': {
    en: 'full width section inside container', tw: '背景延伸到容器兩側',
    cn: '背景延伸到容器两侧', ja: '背景だけをコンテナーの幅いっぱいに広げる',
    ko: '배경만 컨테이너 너비로 확장', th: 'ขยายพื้นหลังจนสุดขอบคอนเทนเนอร์'
  },
  'center-dialog': {
    en: 'center modal horizontally and vertically', tw: '對話框水平垂直置中',
    cn: '对话框水平垂直居中', ja: 'ダイアログを上下左右中央に配置',
    ko: '대화 상자 가로 세로 가운데 정렬', th: 'จัดกล่องโต้ตอบให้อยู่กลางทั้งสองแกน'
  },
  'split-toolbar': {
    en: 'push toolbar buttons to the right', tw: '工具列按鈕靠右',
    cn: '工具栏按钮靠右', ja: 'ツールバーのボタンを右寄せ',
    ko: '도구 모음 버튼 오른쪽 정렬', th: 'จัดปุ่มแถบเครื่องมือชิดขวา'
  },
  'responsive-sidebar': {
    en: 'stack sidebar above content on small screens', tw: '窄螢幕側欄排在正文上方',
    cn: '窄屏侧栏排在正文上方', ja: '狭い画面でサイドバーを本文の上に配置',
    ko: '좁은 화면에서 사이드바를 본문 위에 배치', th: 'วางแถบด้านข้างเหนือเนื้อหาเมื่อจอแคบ'
  },
  'sticky-footer': {
    en: 'footer at bottom of short page', tw: '內容不足時頁尾置底',
    cn: '内容不足时页脚置底', ja: '内容が少ないときもフッターを下端に置く',
    ko: '짧은 페이지 하단에 바닥글 배치', th: 'วางท้ายหน้าไว้ล่างสุดเมื่อเนื้อหาสั้น'
  },
  'media-object': {
    en: 'avatar next to message', tw: '頭像和訊息並排',
    cn: '头像和消息并排', ja: 'アイコンとメッセージを横に並べる',
    ko: '프로필 사진과 메시지 나란히 배치', th: 'วางรูปโปรไฟล์ข้างข้อความ'
  },
  'equal-card-actions': {
    en: 'align buttons at bottom of cards', tw: '卡片底部按鈕對齊',
    cn: '卡片底部按钮对齐', ja: 'カード下部のボタンを揃える',
    ko: '카드 아래쪽 버튼 정렬', th: 'จัดปุ่มท้ายการ์ดให้ตรงกัน'
  },
  'holy-grail-layout': {
    en: 'three column layout', tw: '三欄式版面',
    cn: '三栏布局', ja: '3 カラムレイアウト',
    ko: '3열 레이아웃', th: 'เลย์เอาต์สามคอลัมน์'
  },
  'masonry-columns': {
    en: 'masonry layout with columns', tw: '多欄瀑布流排版',
    cn: '多列瀑布流布局', ja: '段組みで石積み風に並べる',
    ko: '다단으로 벽돌식 배치', th: 'เรียงการ์ดแบบก่ออิฐด้วยคอลัมน์'
  },
  'subgrid-pricing': {
    en: 'align pricing table rows', tw: '方案價格對齊',
    cn: '套餐价格对齐', ja: '料金表の行を揃える',
    ko: '요금표 행 맞추기', th: 'จัดแถวราคาให้ตรงกัน'
  },
  'responsive-nav': {
    en: 'navigation links wrap on small screens', tw: '小螢幕導覽列換行',
    cn: '小屏幕导航栏换行', ja: '狭い画面でナビを折り返す',
    ko: '작은 화면에서 탐색 메뉴 줄바꿈', th: 'ขึ้นบรรทัดใหม่ในแถบนำทางบนจอเล็ก'
  },
  'breadcrumb-trail': {
    en: 'breadcrumb separator', tw: '麵包屑分隔符號',
    cn: '面包屑分隔符', ja: 'パンくずリストの区切り',
    ko: '경로 탐색 구분 기호', th: 'ตัวคั่นเส้นทางนำทาง'
  },
  'fluid-type-scale': {
    en: 'responsive font size with clamp', tw: '字級隨螢幕縮放',
    cn: '字号随屏幕缩放', ja: '画面幅に合わせて文字サイズを変える',
    ko: '화면 너비에 맞춰 글자 크기 조절', th: 'ปรับขนาดตัวอักษรตามความกว้างหน้าจอ'
  },
  'reading-measure': {
    en: 'limit paragraph line length', tw: '限制段落行寬',
    cn: '限制段落行宽', ja: '段落の行幅を制限する',
    ko: '문단 한 줄 길이 제한', th: 'จำกัดความยาวบรรทัดในย่อหน้า'
  },
  'hanging-list': {
    en: 'hanging indent for lists', tw: '清單凸排',
    cn: '列表悬挂缩进', ja: 'リストのぶら下げインデント',
    ko: '목록 내어쓰기', th: 'ย่อหน้าห้อยในรายการ'
  },
  'numbered-headings': {
    en: 'automatic heading numbers', tw: '標題自動編號',
    cn: '标题自动编号', ja: '見出しの自動番号付け',
    ko: '제목 자동 번호 매기기', th: 'ใส่เลขหัวข้ออัตโนมัติ'
  },
  'balanced-heading': {
    en: 'balance line lengths in a heading', tw: '讓標題各行長度更平均',
    cn: '让标题各行长度更均匀', ja: '見出しの各行の長さを揃える',
    ko: '제목 각 줄의 길이 균형 맞추기', th: 'จัดความยาวแต่ละบรรทัดของหัวข้อให้สมดุล'
  },
  'code-scroll': {
    en: 'horizontal scroll in pre', tw: '程式碼區塊橫向捲動',
    cn: '代码块横向滚动', ja: 'コードブロックの横スクロール',
    ko: '코드 블록 가로 스크롤', th: 'เลื่อนบล็อกโค้ดในแนวนอน'
  },
  'quotation-mark': {
    en: 'hanging quotation marks', tw: '引號懸掛在段落外',
    cn: '引号悬挂在段落外', ja: '引用符を段落の外に出す',
    ko: '문단 밖으로 따옴표 내어쓰기', th: 'วางเครื่องหมายคำพูดนอกย่อหน้า'
  }
}
