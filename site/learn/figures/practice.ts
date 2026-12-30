import type { EditorialFigure } from '../figures.ts'

export const practice: Record<string, EditorialFigure> = {
  'box-model': {
    after: 'width-budget',
    en: ['Which span stays at 120px?', 'The two boxes share a left edge. The upper box is 152px wide with 120px of content. The lower one is 120px wide with 88px of content.', 'Each side needs 12px of padding and a 4px border. The same 32px goes outside the specified content width or inside the specified border box.'],
    tw: ['哪一段維持 120px？', '兩個盒子的左緣對齊。上方外寬 152px，內容寬 120px。下方外寬 120px，內容寬 88px。', '兩側各有 12px 內距和 4px 框線。指定內容寬度時，這 32px 往外加。指定框線盒寬度時，這 32px 從裡面扣。'],
    cn: ['哪一段保持 120px？', '两个盒子的左侧对齐。上方外宽 152px，内容宽 120px。下方外宽 120px，内容宽 88px。', '两侧各有 12px 内边距和 4px 边框。指定内容宽度时，这 32px 往外加。指定边框盒宽度时，这 32px 从里面扣。'],
    ja: ['120px のままなのはどの部分か', '二つのボックスの左端は同じ位置です。上は外幅が 152px で内容幅が 120px、下は外幅が 120px で内容幅が 88px です。', '左右それぞれにパディング 12px と境界線 4px が必要です。内容幅を指定すると合計 32px が外側に加わり、境界ボックスの幅を指定すると内側から引かれます。'],
    ko: ['어느 부분이 120px을 유지할까?', '두 박스는 왼쪽 끝이 나란합니다. 위쪽은 바깥 너비가 152px이고 콘텐츠가 120px입니다. 아래쪽은 바깥 너비가 120px이고 콘텐츠가 88px입니다.', '양쪽에 패딩 12px과 테두리 4px이 각각 필요합니다. 콘텐츠 너비를 지정하면 총 32px을 바깥에 더하고 테두리 박스 너비를 지정하면 안쪽에서 뺍니다.'],
    th: ['ส่วนไหนยังกว้าง 120px', 'ขอบซ้ายทั้งสองกล่องตรงกัน กล่องบนกว้างรวม 152px เนื้อหากว้าง 120px กล่องล่างกว้างรวม 120px เนื้อหากว้าง 88px', 'แต่ละข้างมีระยะขอบด้านใน 12px และเส้นขอบ 4px รวมเป็น 32px เมื่อระบุความกว้างเนื้อหาให้บวกส่วนนี้ด้านนอก เมื่อระบุความกว้างรวมเส้นขอบให้หักส่วนนี้ด้านใน']
  },
  'media-queries': {
    after: 'three-measurements',
    en: ['One more pixel changes the layout', 'In a 359px viewport, A sits above B. At 360px the same two labels occupy a single row inside a grid that stays 120px wide.', 'The query tests the viewport width of each preview. Each track on the right gets 56px after subtracting the 8px gap.'],
    tw: ['多一個像素就換了排法', '檢視區寬 359px 時，A 在 B 上方。寬度來到 360px，兩個標籤就會並排。兩邊的 Grid 都是 120px 寬。', '查詢量的是各自預覽的檢視區寬度。右圖扣除 8px 間距後，每欄分到 56px。'],
    cn: ['多一个像素就改变布局', '视口宽 359px 时，A 在 B 上方。宽度达到 360px 后，两个标签并排。两边的网格宽度都是 120px。', '查询测量的是各个预览的视口宽度。右图扣除 8px 间距后，每列分到 56px。'],
    ja: ['1 ピクセルで変わる配置', 'ビューポートが 359px のときは A が B の上にあり、360px では横に並びます。どちらのグリッドも幅は 120px です。', 'クエリーは各プレビューのビューポート幅を調べます。右側は 8px の溝を引くと各列が 56px になります。'],
    ko: ['1픽셀로 달라지는 배치', '뷰포트가 359px이면 A가 B 위에 있고 360px이면 나란히 놓입니다. 두 그리드의 너비는 모두 120px입니다.', '쿼리는 각 미리 보기의 뷰포트 너비를 확인합니다. 오른쪽은 간격 8px을 빼고 나면 각 열이 56px입니다.'],
    th: ['เพิ่มเพียงหนึ่งพิกเซลก็เปลี่ยนรูปแบบ', 'เมื่อวิวพอร์ตกว้าง 359px ตัว A อยู่เหนือ B พอกว้าง 360px ทั้งสองตัวจะอยู่ในแถวเดียวกัน กริดทั้งสองยังคงกว้าง 120px', 'คิวรีวัดความกว้างวิวพอร์ตของแต่ละตัวอย่าง ด้านขวาเมื่อหักช่องว่าง 8px แล้ว แต่ละคอลัมน์จะกว้าง 56px']
  },
  'container-queries': {
    after: 'units-find-their-own-container',
    en: ['One condition, two measuring boxes', 'The named page container spans 600px and passes the 400px test. Inside the page a second container is 240px wide. A bar fills 144px inside that smaller box.', 'The query names the page. The length uses the nearest eligible container for the inline axis. Multiply 240px by 0.6 to get 144px.'],
    tw: ['一條規則，兩個測量基準', '名為 page 的容器寬 600px，超過 400px 門檻。頁面裡還有一個寬 240px 的容器，長條在其中占了 144px。', '條件指定了 page。60cqi 則依能提供行內尺寸的最近祖先容器換算。240px 乘以 0.6 得到 144px。'],
    cn: ['一条规则，两个测量基准', '名为 page 的容器宽 600px，超过 400px 阈值。页面内还有一个宽 240px 的容器，长条在其中占了 144px。', '条件指定了 page。60cqi 则按能提供行内尺寸的最近祖先容器换算。240px 乘以 0.6 得到 144px。'],
    ja: ['一つのルールに二つの基準', 'page という名前のコンテナーは幅 600px で、400px の条件を満たします。その中に幅 240px のコンテナーがあり、棒はそのうち 144px を占めます。', '条件は page を指定していますが、長さはインライン軸で最も近い対象を探します。240px に 0.6 を掛けると 144px です。'],
    ko: ['규칙 하나에 두 가지 측정 기준', '이름이 page인 컨테이너는 폭이 600px이라 400px 조건을 충족합니다. 그 안의 두 번째 컨테이너는 240px이고 막대는 이 중 144px을 차지합니다.', '조건은 page를 지정하지만 길이는 인라인 축에 맞는 가장 가까운 컨테이너를 찾습니다. 240px에 0.6을 곱하면 144px입니다.'],
    th: ['กฎเดียวใช้ฐานวัดสองกล่อง', 'คอนเทนเนอร์ชื่อ page กว้าง 600px จึงผ่านเกณฑ์ 400px ภายในมีคอนเทนเนอร์กว้าง 240px และมีแถบยาว 144px อยู่ในกล่องเล็กนี้', 'เงื่อนไขระบุชื่อ page แต่หน่วยความยาวหาคอนเทนเนอร์ที่ใกล้ที่สุดที่ใช้วัดแกนอินไลน์ได้ นำ 240px คูณ 0.6 จะได้ 144px']
  },
  'specificity': {
    after: 'three-columns',
    en: ['Read the first column that differs', 'The selector weights are 0-0-0, 0-1-0 and 1-0-0. A has an 8px border and B a 5px border.', 'Both elements match the class. Only B matches the ID in :is(), so the first column settles B before the class column is compared.'],
    tw: ['先看第一個不同的欄位', '三個選擇器的權重依序是 0-0-0、0-1-0、1-0-0。A 的框線厚 8px，B 的厚 5px。', '兩個元素都符合類別，只有 B 符合 :is() 裡的 ID。第一欄已決定 B 的結果，不必再比較類別那一欄。'],
    cn: ['从左到右比较各列', '三个选择器的优先级依次是 0-0-0、0-1-0、1-0-0。A 的边框厚 8px，B 的厚 5px。', '两个元素都匹配类，只有 B 匹配 :is() 中的 ID。第一列已经决定了 B 的结果，无须再比较类所在的列。'],
    ja: ['最初に異なる列を見る', '詳細度は順に 0-0-0、0-1-0、1-0-0 です。A の境界線は 8px、B は 5px です。', '両方ともクラスに一致します。:is() の中の ID に一致するのは B だけなので、クラスの列を比べる前に最初の列で B の結果が決まります。'],
    ko: ['처음으로 값이 다른 열 보기', '명시도는 차례로 0-0-0, 0-1-0, 1-0-0입니다. A의 테두리는 8px, B의 테두리는 5px입니다.', '두 요소 모두 클래스에 일치합니다. :is() 안의 ID에는 B만 일치하므로 클래스 열을 비교하기 전에 첫 열에서 B의 결과가 정해집니다.'],
    th: ['ดูคอลัมน์แรกที่ค่าต่างกัน', 'ความเจาะจงตามลำดับคือ 0-0-0, 0-1-0 และ 1-0-0 เส้นขอบของ A หนา 8px และของ B หนา 5px', 'ทั้งสององค์ประกอบตรงกับคลาส มีเพียง B ที่ตรงกับ ID ใน :is() จึงตัดสินผลของ B ได้ตั้งแต่คอลัมน์แรกก่อนเทียบคอลัมน์คลาส']
  },
  'cascade-order': {
    after: 'layer-sequence',
    en: ['Which layer supplies the color?', 'With reset first, the class in app supplies teal. Reversing the layer list lets the ID in reset supply purple.', 'Both declarations are normal author styles. The last layer in each list wins, even though the two selectors and their positions in the file are unchanged.'],
    tw: ['哪個串接層決定顏色？', '先列出 reset 時，由 app 的類別提供 teal。對調順序後，改由 reset 的 ID 提供 purple。', '兩個都是作者樣式中的一般宣告。兩條選擇器和檔案內的規則位置都沒變，決定結果的是清單中最後一層。'],
    cn: ['哪个层叠层决定颜色？', '先列出 reset 时，由 app 的类提供 teal。对调顺序后，改由 reset 的 ID 提供 purple。', '两条都是作者样式中的普通声明。选择器和规则在文件中的位置都没变，决定结果的是列表中的最后一层。'],
    ja: ['どのレイヤーが色を決めるか', 'reset を先に書くと app のクラスが teal を指定します。順序を逆にすると reset の ID が purple を指定します。', 'どちらも作成者スタイルの通常宣言です。セレクターもファイル内のルールの位置も変わりませんが、各リストの最後のレイヤーが優先されます。'],
    ko: ['어떤 레이어가 색을 정할까?', 'reset이 앞에 오면 app의 클래스가 teal을 지정합니다. 순서를 바꾸면 reset의 ID가 purple을 지정합니다.', '두 선언 모두 작성자 스타일의 일반 선언입니다. 선택자와 파일 안의 규칙 위치는 그대로지만 각 목록의 마지막 레이어가 우선합니다.'],
    th: ['เลเยอร์ไหนกำหนดสี', 'เมื่อวาง reset ก่อน คลาสใน app จะให้สี teal เมื่อสลับลำดับ ID ใน reset จะให้สี purple', 'ทั้งคู่เป็นการประกาศปกติของผู้เขียน แม้ซีเล็กเตอร์และตำแหน่งกฎในไฟล์จะเหมือนเดิม เลเยอร์สุดท้ายของแต่ละรายการจะมีผล']
  },
  'custom-property-fallback': {
    after: 'fallback-chain',
    en: ['Follow the missing names', 'The card can supply olive, the page can supply purple and the final fallback is teal. Each downward arrow marks an absent value.', 'In this example ∅ means no value was supplied. A defined length such as 2px stops the lookup even though it cannot be used as a color.'],
    tw: ['沿著缺值的分支往下找', '卡片可提供 olive，頁面可提供 purple，最後的備援值是 teal。向下的箭頭表示這一層沒有提供值。', '這個範例用 ∅ 表示沒有提供值。只要已經定義了 2px 這樣的長度，查找就會停止，即使它無法當成顏色。'],
    cn: ['沿着缺值的分支往下找', '卡片可提供 olive，页面可提供 purple，最后的回退值是 teal。向下的箭头表示这一层没有提供值。', '这个示例用 ∅ 表示没有提供值。只要已经定义了 2px 这样的长度，查找就会停止，即使它无法用作颜色。'],
    ja: ['値がなければ次の名前へ', 'カードは olive、ページは purple を指定でき、最後のフォールバック値は teal です。下向きの矢印は値がないことを表します。', 'この例で ∅ は値が指定されていないことを表します。2px のような長さでも、定義されていれば色として使えなくてもそこで探索は終わります。'],
    ko: ['값이 없으면 다음 이름으로', '카드는 olive, 페이지는 purple을 지정할 수 있으며 마지막 폴백 값은 teal입니다. 아래 화살표는 값이 없음을 나타냅니다.', '이 예제에서 ∅는 값이 주어지지 않았다는 뜻입니다. 2px 같은 길이가 정의되어 있으면 색으로 쓸 수 없어도 거기서 조회가 끝납니다.'],
    th: ['เมื่อไม่มีค่าให้ดูชื่อถัดไป', 'การ์ดอาจให้ค่า olive หน้าอาจให้ค่า purple และค่าสำรองสุดท้ายคือ teal ลูกศรชี้ลงหมายถึงไม่มีค่าที่จุดนั้น', 'ในตัวอย่างนี้ ∅ หมายถึงยังไม่ได้กำหนดค่า หากกำหนดความยาวเช่น 2px ไว้แล้ว การค้นหาจะหยุดแม้ความยาวจะใช้เป็นสีไม่ได้']
  }
}
