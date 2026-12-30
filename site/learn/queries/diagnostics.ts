import type { Language } from '../language.ts'

export const diagnostics: Record<string, Record<Language, string>> = {
  'margin-auto-no-center': {
    en: 'margin auto not centering', tw: 'margin auto 無法置中',
    cn: 'margin auto 无法居中', ja: 'margin auto で中央に寄らない',
    ko: 'margin auto 가운데 정렬 안됨', th: 'margin auto ไม่อยู่ตรงกลาง'
  },
  'percent-height-zero': {
    en: 'height 100% not working', tw: '高度 100% 沒有效果',
    cn: '高度 100% 不生效', ja: 'height 100% が効かない',
    ko: 'height 100% 안됨', th: 'height 100% ไม่ทำงาน'
  },
  'width-breaks-padding': {
    en: 'padding makes width exceed 100%', tw: '加內距後超出寬度',
    cn: '加内边距后宽度溢出', ja: 'padding で幅がはみ出す',
    ko: '패딩 때문에 너비가 넘침', th: 'เพิ่ม padding แล้วกว้างเกิน'
  },
  'flex-overflow': {
    en: 'why does my flex item not shrink', tw: 'Flex 項目為什麼縮不下去',
    cn: 'Flex 项目为什么无法缩小', ja: 'Flex アイテムが縮まない',
    ko: '플렉스 항목이 줄어들지 않음', th: 'ทำไมรายการ flex ไม่ยอมหด'
  },
  'flex-scroll-child': {
    en: 'flex child overflow auto not scrolling', tw: 'Flex 子元素無法捲動',
    cn: 'Flex 子元素无法滚动', ja: 'Flex の子要素がスクロールしない',
    ko: 'flex 자식 스크롤 안됨', th: 'ลูกใน flex เลื่อนไม่ได้'
  },
  'flex-wrap-early': {
    en: 'flex gap forces wrap', tw: 'Flex 加上 gap 就換行',
    cn: 'Flex 加上 gap 就换行', ja: 'Flex で gap を入れると折り返す',
    ko: 'flex gap 때문에 줄바꿈', th: 'ใส่ gap แล้ว flex ขึ้นบรรทัดใหม่'
  },
  'flex-grow-unequal': {
    en: 'flex items not equal width', tw: 'Flex 寬度不一樣',
    cn: 'Flex 宽度不一致', ja: 'Flex で均等幅にならない',
    ko: 'flex 너비 균등 분할 안됨', th: 'flex กว้างไม่เท่ากัน'
  },
  'grid-track-overflow': {
    en: 'grid child overflow', tw: 'Grid 子元素溢出',
    cn: 'Grid 子元素溢出', ja: 'Grid の子要素がはみ出す',
    ko: '그리드 자식이 넘침', th: 'ลูกใน grid ล้นคอลัมน์'
  },
  'grid-column-overlap': {
    en: 'grid items overlapping', tw: 'Grid 項目重疊',
    cn: 'Grid 项目重叠', ja: 'グリッドの項目が重なる',
    ko: '그리드 항목 겹침', th: 'รายการ grid ทับกัน'
  },
  'dense-reading-order': {
    en: 'grid tab order wrong', tw: 'Grid 鍵盤順序錯亂',
    cn: 'Grid 键盘顺序错乱', ja: 'グリッドのタブ順がおかしい',
    ko: '그리드 탭 순서 오류', th: 'ลำดับ Tab ในกริดผิด'
  },
  'grid-stretched-images': {
    en: 'grid stretches images', tw: 'Grid 把圖片拉高',
    cn: 'Grid 把图片拉高', ja: 'グリッドで画像が縦に伸びる',
    ko: '그리드 이미지 세로 늘어남', th: 'ภาพในกริดยืดในแนวตั้ง'
  },
  'grid-gaps-too-wide': {
    en: 'grid gap too large', tw: 'Grid 間距太大',
    cn: 'Grid 间距太大', ja: 'グリッドの間隔が広すぎる',
    ko: '그리드 간격이 너무 넓음', th: 'ช่องว่างในกริดกว้างเกินไป'
  },
  'inline-width-ignored': {
    en: 'span width not working', tw: 'span 寬度無效',
    cn: 'span 宽度无效', ja: 'span に幅が効かない',
    ko: 'span 너비 적용 안됨', th: 'ตั้งความกว้าง span ไม่ได้'
  },
  'empty-block-gap': {
    en: 'extra space between rows', tw: '空元素多出間距',
    cn: '空元素多出间距', ja: '空要素に余分な隙間ができる',
    ko: '빈 요소의 불필요한 간격', th: 'ช่องว่างเกินจากองค์ประกอบว่าง'
  },
  'baseline-image-gap': {
    en: 'gap below image', tw: '圖片底部空隙',
    cn: '图片底部空隙', ja: '画像の下に隙間ができる',
    ko: '이미지 아래 여백', th: 'ช่องว่างใต้รูปภาพ'
  },
  'float-parent-collapse': {
    en: 'clearfix', tw: '浮動造成父層高度塌陷',
    cn: '浮动导致父元素高度塌陷', ja: 'float で親の高さが消える',
    ko: 'float 부모 높이 사라짐', th: 'float ทำให้กล่องแม่ไม่มีความสูง'
  },
  'fixed-inside-transform': {
    en: 'position fixed scrolling with parent', tw: 'fixed 跟著父層捲動',
    cn: 'fixed 跟着父元素滚动', ja: 'fixed が親と一緒に動く',
    ko: 'fixed가 부모와 같이 스크롤됨', th: 'fixed เลื่อนตามกล่องแม่'
  },
  'absolute-lost-center': {
    en: 'absolute center with transform', tw: '絕對定位偏離中心',
    cn: '绝对定位没有居中', ja: '絶対配置が中央からずれる',
    ko: '절대 위치 가운데 정렬 어긋남', th: 'จัด absolute แล้วไม่ตรงกลาง'
  },
  'clip-sticky-scroll': {
    en: 'sticky not working with overflow hidden', tw: 'overflow hidden 讓 sticky 失效',
    cn: 'overflow hidden 让 sticky 失效', ja: 'overflow hidden で sticky が効かない',
    ko: 'overflow hidden에서 sticky 안됨', th: 'sticky ไม่ทำงานเมื่อใช้ overflow hidden'
  },
  'dropdown-clipped': {
    en: 'dropdown cut off by overflow', tw: '下拉選單被裁掉',
    cn: '下拉菜单被裁剪', ja: 'ドロップダウンが切れる',
    ko: '드롭다운 메뉴 잘림', th: 'เมนูดรอปดาวน์ถูกตัด'
  },
  'important-layer-order': {
    en: 'important layer priority', tw: 'important 串接層順序反轉',
    cn: 'important 层叠层顺序反转', ja: 'important でレイヤー順が逆になる',
    ko: 'important 레이어 순서 반전', th: 'important ทำให้ลำดับเลเยอร์กลับด้าน'
  },
  'container-query-inactive': {
    en: 'container query not working', tw: '容器查詢沒生效',
    cn: '容器查询不生效', ja: 'コンテナークエリーが効かない',
    ko: '컨테이너 쿼리 적용 안됨', th: 'คอนเทนเนอร์คิวรีไม่ทำงาน'
  },
  'print-page-split': {
    en: 'avoid page break inside', tw: '列印時避免內容跨頁',
    cn: '打印时避免内容跨页', ja: '印刷で途中の改ページを防ぐ',
    ko: '인쇄할 때 페이지 나눔 방지', th: 'ป้องกันเนื้อหาขาดตอนเมื่อพิมพ์'
  },
  'anchor-under-header': {
    en: 'anchor hidden behind fixed header', tw: '跳到錨點後標題被遮住',
    cn: '跳转后标题被遮住', ja: 'ページ内リンクの見出しが隠れる',
    ko: '앵커 이동 시 제목 가려짐', th: 'หัวข้อถูกบังเมื่อกดลิงก์'
  },
  'transition-no-start': {
    en: 'CSS transition not working', tw: '過場沒有效果',
    cn: '过渡不生效', ja: 'トランジションが効かない',
    ko: 'CSS 전환 안됨', th: 'transition ไม่ทำงาน'
  },
  'transition-display-none': {
    en: 'CSS transition display none', tw: 'display none 淡出',
    cn: 'display none 淡出', ja: 'display none でフェードアウト',
    ko: 'display none 페이드아웃', th: 'ทำให้จางก่อน display none'
  },
  'animation-restarts': {
    en: 'resume paused animation', tw: '繼續播放暫停的動畫',
    cn: '继续播放暂停的动画', ja: '一時停止したアニメーションを再開',
    ko: '일시 정지한 애니메이션 이어 재생', th: 'เล่นแอนิเมชันต่อจากจุดที่หยุด'
  },
  'transform-overwritten': {
    en: 'translate and rotate together', tw: '旋轉和平移一起用',
    cn: '旋转和平移一起用', ja: '移動と回転を同時に指定',
    ko: '이동과 회전 동시에 적용', th: 'เลื่อนและหมุนพร้อมกัน'
  },
  'reduced-motion': {
    en: 'prefers-reduced-motion not working', tw: '減少動態效果無效',
    cn: '减少动态效果无效', ja: '動きを減らす設定が効かない',
    ko: '동작 줄이기 적용 안됨', th: 'ตั้งค่าลดการเคลื่อนไหวแล้วไม่ทำงาน'
  },
  'variable-invalid-value': {
    en: 'CSS variable fallback not working', tw: 'CSS 變數備援值沒生效',
    cn: 'CSS 变量回退值无效', ja: 'CSS 変数のフォールバックが効かない',
    ko: 'CSS 변수 대체값 적용 안됨', th: 'ค่าสำรองของตัวแปร CSS ไม่ทำงาน'
  },
  'selector-not-matching': {
    en: 'child selector not working', tw: '子選擇器沒選到',
    cn: '子选择器未匹配', ja: '子セレクターが一致しない',
    ko: '자식 선택자 적용 안됨', th: 'ซีเล็กเตอร์ลูกไม่ตรง'
  },
  'specificity-id': {
    en: 'override ID selector', tw: '覆寫 ID 選擇器',
    cn: '覆盖 ID 选择器', ja: 'ID セレクターを上書き',
    ko: 'ID 선택자 덮어쓰기', th: 'เขียนทับซีเล็กเตอร์ ID'
  },
  'horizontal-scroll-vw': {
    en: '100vw horizontal scrollbar', tw: '100vw 出現橫向捲軸',
    cn: '100vw 出现横向滚动条', ja: '100vw で横スクロールが出る',
    ko: '100vw 가로 스크롤 생김', th: '100vw ทำให้มีแถบเลื่อนแนวนอน'
  },
  'mobile-toolbar-height': {
    en: '100vh mobile browser address bar', tw: '手機網址列擋住按鈕',
    cn: '手机地址栏挡住按钮', ja: 'スマホのアドレスバーでボタンが隠れる',
    ko: '모바일 주소창에 버튼 가려짐', th: 'แถบที่อยู่บนมือถือบังปุ่ม'
  },
  'scrollbar-layout-shift': {
    en: 'prevent scrollbar layout shift', tw: '捲軸出現時版面跳動',
    cn: '出现滚动条时布局跳动', ja: 'スクロールバーでレイアウトがずれる',
    ko: '스크롤바 때문에 레이아웃 밀림', th: 'หน้าเว็บขยับเมื่อแถบเลื่อนปรากฏ'
  },
  'click-through-overlay': {
    en: 'click through overlay', tw: '點擊穿透遮罩',
    cn: '点击穿透遮罩', ja: 'オーバーレイをクリックして背面を操作',
    ko: '오버레이 클릭 통과', th: 'คลิกทะลุเลเยอร์ที่บังอยู่'
  },
  'hidden-still-focusable': {
    en: 'hidden element still gets focus', tw: '隱藏後仍能取得焦點',
    cn: '隐藏后仍能获得焦点', ja: '非表示のボタンにフォーカスが移る',
    ko: '숨긴 요소에 초점이 감', th: 'องค์ประกอบที่ซ่อนยังรับโฟกัส'
  },
  'disabled-looking-button': {
    en: 'disabled button still clickable', tw: '停用按鈕仍可點擊',
    cn: '禁用按钮仍能点击', ja: '無効なボタンを押せてしまう',
    ko: '비활성 버튼이 눌림', th: 'ปุ่มที่ปิดไว้ยังกดได้'
  },
  'lost-focus-ring': {
    en: 'keyboard focus outline missing', tw: '鍵盤焦點框消失',
    cn: '键盘焦点框消失', ja: 'キーボードのフォーカス枠が消えた',
    ko: '키보드 초점 테두리 사라짐', th: 'กรอบโฟกัสแป้นพิมพ์หาย'
  },
  'hover-stuck': {
    en: 'hover stuck on mobile', tw: '手機點完一直 hover',
    cn: '手机点击后一直 hover', ja: 'スマホでホバーが残る',
    ko: '모바일 hover 상태가 남음', th: 'hover ค้างบนมือถือ'
  },
  'touch-target-size': {
    en: 'minimum tap target size', tw: '觸控目標最小尺寸',
    cn: '触控目标最小尺寸', ja: 'タップ領域の最小サイズ',
    ko: '터치 대상 최소 크기', th: 'ขนาดขั้นต่ำของพื้นที่แตะ'
  },
  'image-distortion': {
    en: 'image stretched out of proportion', tw: '圖片被拉伸變形',
    cn: '图片拉伸变形', ja: '画像の縦横比が崩れる',
    ko: '이미지 비율 깨짐', th: 'สัดส่วนรูปภาพเพี้ยน'
  },
  'background-size-crop': {
    en: 'background image cut off', tw: '背景圖片被裁切',
    cn: '背景图片被裁剪', ja: '背景画像が切れる',
    ko: '배경 이미지 잘림', th: 'ภาพพื้นหลังถูกตัด'
  },
  'transparent-gradient-fringe': {
    en: 'white edge on transparent gradient', tw: '透明漸層有白邊',
    cn: '透明渐变有白边', ja: '透明グラデーションに白い縁が出る',
    ko: '투명 그라데이션 흰 테두리', th: 'ไล่สีเป็นโปร่งใสแล้วมีขอบขาว'
  },
  'border-not-showing': {
    en: 'border not visible', tw: '框線不顯示',
    cn: '边框不显示', ja: '境界線が表示されない',
    ko: '테두리가 안 보임', th: 'เส้นขอบไม่แสดง'
  },
  'rounded-image-leak': {
    en: 'border radius not clipping image', tw: '圓角無法裁切圖片',
    cn: '圆角无法裁剪图片', ja: '角丸から画像がはみ出す',
    ko: '둥근 모서리 밖으로 이미지가 나옴', th: 'รูปภาพล้นมุมมน'
  },
  'box-shadow-scroll-cut': {
    en: 'shadow clipped by scroll container', tw: '陰影被捲動容器裁掉',
    cn: '阴影被滚动容器裁剪', ja: 'スクロール領域で影が切れる',
    ko: '스크롤 영역에서 그림자 잘림', th: 'กล่องเลื่อนตัดเงา'
  },
  'opacity-fades-children': {
    en: 'transparent background opaque text', tw: '背景透明文字不透明',
    cn: '背景透明文字不透明', ja: '背景だけを半透明にする',
    ko: '글자 빼고 배경만 투명하게', th: 'พื้นหลังโปร่งใสแต่ข้อความทึบ'
  },
  'svg-icon-color': {
    en: 'change SVG color with CSS', tw: '用 CSS 改 SVG 顏色',
    cn: '用 CSS 改 SVG 颜色', ja: 'CSS で SVG の色を変える',
    ko: 'CSS로 SVG 색상 변경', th: 'เปลี่ยนสี SVG ด้วย CSS'
  },
  'scroll-snap-skips': {
    en: 'scroll snap skipping slides', tw: '捲動跳過一頁',
    cn: '滚动跳过一页', ja: 'スクロールでスライドを飛ばす',
    ko: '스크롤 스냅 건너뜀', th: 'เลื่อนแล้วข้ามสไลด์'
  },
  'unbreakable-url': {
    en: 'long URL won\'t wrap', tw: '長網址不換行',
    cn: '长网址不换行', ja: '長い URL が折り返されない',
    ko: '긴 URL 줄바꿈 안됨', th: 'URL ยาวไม่ตัดบรรทัด'
  },
  'ellipsis-missing': {
    en: 'text overflow ellipsis not working in flex', tw: 'Flex 省略號不見了',
    cn: 'Flex 省略号不显示', ja: 'Flex で三点リーダーが出ない',
    ko: 'flex 말줄임표 안 나옴', th: 'จุดไข่ปลาไม่แสดงใน flex'
  },
  'multiline-cutoff': {
    en: 'last line of text cut off', tw: '最後一行被切掉',
    cn: '最后一行被截断', ja: '最後の行が切れる',
    ko: '텍스트 마지막 줄 잘림', th: 'ข้อความบรรทัดสุดท้ายถูกตัด'
  },
  'font-fallback-shift': {
    en: 'layout shift when font loads', tw: '字型載入時版面跳動',
    cn: '字体加载时布局跳动', ja: 'フォント読み込みでレイアウトがずれる',
    ko: '글꼴 로드 후 레이아웃 이동', th: 'หน้าเว็บขยับเมื่อฟอนต์โหลด'
  },
  'line-height-inheritance': {
    en: 'inherited line height too small', tw: '繼承行高太小',
    cn: '继承行高太小', ja: '継承した行間が狭すぎる',
    ko: '상속된 줄 높이가 너무 작음', th: 'ความสูงบรรทัดที่สืบทอดเล็กเกินไป'
  },
  'spaces-disappear': {
    en: 'preserve spaces in HTML', tw: '保留連續空白',
    cn: '保留连续空格', ja: '連続する空白を残す',
    ko: '연속 공백 유지', th: 'เก็บช่องว่างหลายตัวติดกัน'
  },
  'rtl-punctuation': {
    en: 'RTL punctuation on wrong side', tw: '由右至左標點位置錯誤',
    cn: '从右到左标点位置错误', ja: '右から左の文で句読点の位置がおかしい',
    ko: 'RTL 문장 부호 위치가 반대', th: 'เครื่องหมายวรรคตอนผิดด้านในข้อความขวาไปซ้าย'
  },
  'underline-collision': {
    en: 'underline touches text', tw: '底線碰到文字',
    cn: '下划线碰到文字', ja: '下線が文字と重なる',
    ko: '밑줄이 글자와 겹침', th: 'เส้นใต้ทับตัวอักษร'
  },
  'font-weight-unchanged': {
    en: 'font weight not changing', tw: '字重沒變',
    cn: '字重没变化', ja: 'フォントの太さが変わらない',
    ko: '글꼴 굵기 안 바뀜', th: 'น้ำหนักฟอนต์ไม่เปลี่ยน'
  }
}
