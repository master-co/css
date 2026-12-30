import type { EditorialFigure } from '../figures.ts'

export const layout: Record<string, EditorialFigure> = {
  'display': {
    after: 'inline-status',
    en: ['The badge inside a sentence', 'With inline-flex the dot and “online” sit between two text runs. With flex the badge gets its own line. Both keep 8px between the dot and the word.', 'The gray bars represent the surrounding words. The badge changes where they wrap, while the dot and the label stay together.'],
    tw: ['句子裡的狀態標籤', '使用 inline-flex 時，圓點與 online 夾在兩段文字之間。改用 flex 後，標籤獨占一行。兩種寫法都讓圓點和單字相隔 8px。', '灰色長條代表前後的文字。標籤的外部顯示類型決定文字在哪裡換行，內部的圓點和單字仍然並排。'],
    cn: ['句子里的状态标签', '使用 inline-flex 时，圆点和 online 夹在两段文字之间。改用 flex 后，标签独占一行。两种写法都让圆点和单词相隔 8px。', '灰色长条代表前后的文字。标签的外部显示类型决定文字在哪里换行，内部的圆点和单词仍然并排。'],
    ja: ['文の中に置くステータス表示', 'inline-flex では丸印と online が前後の文に挟まれています。flex にすると表示が 1 行を占めます。丸印と単語の間隔はどちらも 8px です。', '灰色の帯は前後の文を表します。外側の表示形式に応じて文の改行位置が変わっても、内側では丸印とラベルが横に並びます。'],
    ko: ['문장 안에 있는 상태 표시', 'inline-flex일 때는 점과 online이 두 텍스트 사이에 놓입니다. flex로 바꾸면 상태 표시가 한 줄을 차지합니다. 점과 단어 사이의 간격은 둘 다 8px입니다.', '회색 막대는 앞뒤의 글자를 나타냅니다. 바깥쪽 표시 유형에 따라 줄이 바뀌는 위치가 달라져도 안쪽의 점과 글자는 나란히 놓입니다.'],
    th: ['ป้ายสถานะในประโยค', 'เมื่อใช้ inline-flex จุดกลมกับคำว่า online อยู่ระหว่างข้อความสองช่วง เมื่อใช้ flex ป้ายจะอยู่แยกหนึ่งบรรทัด ทั้งสองแบบเว้นระยะจากจุดถึงคำ 8px', 'แถบสีเทาแทนข้อความก่อนและหลังป้าย รูปแบบการแสดงผลด้านนอกทำให้ตำแหน่งขึ้นบรรทัดใหม่เปลี่ยนไป ส่วนจุดและคำในป้ายยังคงอยู่ข้างกัน']
  },
  'flex': {
    after: 'measure-the-frame',
    en: ['How A takes the remaining 76px', 'With flex: none, A spans 72px and B spans 52px, leaving 76px. With flex: 1 1 0px, A spans 148px and B still spans 52px.', 'The inner labels give the content widths. Include 6px of padding on each side when comparing them with the rulers below.'],
    tw: ['A 如何用掉剩下的 76px', '設為 flex: none 時，A 寬 72px，B 寬 52px，還剩 76px。改為 flex: 1 1 0px 後，A 增至 148px，B 仍為 52px。', '內框標出內容寬度。和下方的尺規比對時，記得把左右各 6px 的內距加回去。'],
    cn: ['A 如何用完剩下的 76px', '设为 flex: none 时，A 宽 72px，B 宽 52px，还剩 76px。改为 flex: 1 1 0px 后，A 增至 148px，B 仍为 52px。', '内框标出内容宽度。与下方的标尺比较时，记得加上左右各 6px 的内边距。'],
    ja: ['幅 200px の行で A が余白を埋める仕組み', 'flex: none では A が 72px、B が 52px で、76px 余ります。flex: 1 1 0px に変えると A は 148px に広がり、B は 52px のままです。', '内側の枠がコンテンツの幅を示します。下の寸法と比べるときは、左右に 6px ずつパディングを足します。'],
    ko: ['200px 행에서 A가 남는 공간을 채우는 방식', 'flex: none일 때 A는 72px, B는 52px이고 76px이 남습니다. flex: 1 1 0px로 바꾸면 A는 148px로 늘어나고 B는 52px을 유지합니다.', '안쪽 상자의 숫자는 콘텐츠 너비입니다. 아래 눈금과 비교할 때는 양쪽 안쪽 여백을 각각 6px씩 더하세요.'],
    th: ['วิธีที่ A เติมพื้นที่ว่างในแถวกว้าง 200px', 'เมื่อใช้ flex: none กล่อง A กว้าง 72px และ B กว้าง 52px เหลือที่ว่าง 76px เมื่อเปลี่ยนเป็น flex: 1 1 0px กล่อง A ขยายเป็น 148px ส่วน B ยังกว้าง 52px', 'ตัวเลขในกรอบด้านในแสดงความกว้างของเนื้อหา เมื่อเทียบกับเส้นวัดด้านล่าง ให้บวกพื้นที่ว่างด้านในซ้ายและขวาอีกข้างละ 6px']
  },
  'flex-grow': {
    after: 'maximum-redirects',
    en: ['Where the last 30px go', 'The three tiles start at 60px each. With growth factors of 2, 1 and 1, they reach 120px, 90px and 90px. Capping A at 90px leaves 105px each for B and C.', 'The colored ends show the extra width. Once A hits its limit, B and C each take 15px more. Both gaps stay at 10px.'],
    tw: ['剩下的 30px 去了哪裡？', '三個項目的起始寬度都是 60px。成長係數依序為 2、1、1，分配後各寬 120px、90px、90px。把 A 的上限設為 90px 後，B 和 C 各寬 105px。', '每格末端的色塊表示增加的寬度。A 達到上限後，B 和 C 各多分到 15px，兩道間距仍各為 10px。'],
    cn: ['剩下的 30px 去了哪里？', '三个项目的起始宽度都是 60px。增长系数依次为 2、1、1，分配后各宽 120px、90px、90px。把 A 的上限设为 90px 后，B 和 C 各宽 105px。', '每格末端的色块表示增加的宽度。A 达到上限后，B 和 C 各多分到 15px，两处间距仍各为 10px。'],
    ja: ['残った 30px の行き先', '3 つの項目の初期幅はそれぞれ 60px です。伸長係数を 2、1、1 とすると幅は順に 120px、90px、90px になります。A の上限を 90px にすると B と C はそれぞれ 105px になります。', '各項目の末尾の色付き部分は増えた幅です。A が上限に達すると B と C にさらに 15px ずつ配分されます。2 か所の間隔はどちらも 10px のままです。'],
    ko: ['남은 30px은 어디로 갈까요?', '세 항목의 시작 너비는 각각 60px입니다. 증가 계수가 2, 1, 1이면 너비는 120px, 90px, 90px이 됩니다. A의 최대 너비를 90px로 제한하면 B와 C의 너비가 각각 105px이 됩니다.', '각 항목 끝의 색칠한 부분은 늘어난 너비입니다. A가 한도에 이르면 B와 C에 각각 15px씩 더 돌아갑니다. 두 간격은 모두 10px을 유지합니다.'],
    th: ['พื้นที่ที่เหลือ 30px ไปอยู่ที่ไหน', 'ทั้งสามช่องเริ่มที่ความกว้างช่องละ 60px เมื่อกำหนดตัวคูณการขยายเป็น 2, 1 และ 1 จะได้ความกว้าง 120px, 90px และ 90px ตามลำดับ เมื่อจำกัด A ไว้ที่ 90px ทั้ง B และ C จะกว้างช่องละ 105px', 'แถบสีท้ายแต่ละช่องแสดงความกว้างที่เพิ่มขึ้น เมื่อ A ถึงขีดจำกัด B และ C จะได้พื้นที่เพิ่มอีกช่องละ 15px ส่วนช่องว่างทั้งสองจุดยังกว้างจุดละ 10px']
  },
  'flex-basis': {
    after: 'percentage-or-length',
    en: ['Two zero bases in a column', 'With auto height, A has a 0% basis and occupies one 24px line. B starts at 0px and has zero height. With a 100px container both boxes collapse at the top.', 'Follow the edges of the boxes. An overflowing letter can remain visible even when its box has no height.'],
    tw: ['直向排列的兩種零基準', '容器高度為 auto 時，基準為 0% 的 A 占一行，高 24px。基準為 0px 的 B 高度為零。容器高度設為 100px 後，兩個盒子都縮到頂端，高度為零。', '請看盒子的邊界。即使盒子高度為零，溢出的字母仍可能看得見。'],
    cn: ['纵向排列的两种零基准', '容器高度为 auto 时，基准为 0% 的 A 占一行，高 24px。基准为 0px 的 B 高度为零。容器高度设为 100px 后，两个盒子都缩到顶端，高度为零。', '观察盒子的边界。即使盒子高度为零，溢出的字母也可能依然可见。'],
    ja: ['縦に並べたときの 2 種類のゼロ', 'コンテナーの高さが auto のとき、基準が 0% の A は 1 行分の 24px、0px の B は高さゼロです。コンテナーの高さを 100px にすると両方とも上端で高さゼロになります。', 'ボックスの端に注目します。高さがゼロでも、はみ出した文字が見えることがあります。'],
    ko: ['세로 배치에서 기준 크기가 0인 두 경우', '컨테이너 높이가 auto일 때 기준 크기가 0%인 A는 한 줄 높이인 24px을 차지하며, 0px인 B의 높이는 0입니다. 높이를 100px로 지정하면 두 상자 모두 맨 위에서 높이가 0이 됩니다.', '상자 경계를 살펴보세요. 높이가 0이어도 밖으로 넘친 글자는 보일 수 있습니다.'],
    th: ['ค่าฐานเป็นศูนย์สองแบบในแนวตั้ง', 'เมื่อความสูงของกล่องแม่เป็น auto กล่อง A ที่มีค่าฐาน 0% สูงหนึ่งบรรทัดหรือ 24px ส่วน B ที่มีค่าฐาน 0px สูงเป็นศูนย์ เมื่อกำหนดความสูงกล่องแม่เป็น 100px ทั้งสองกล่องจะสูงเป็นศูนย์ที่ขอบบน', 'สังเกตขอบกล่อง แม้กล่องจะมีความสูงเป็นศูนย์ก็อาจเห็นตัวอักษรที่ล้นออกมา']
  },
  'align-items': {
    after: 'price-line',
    en: ['Which line shares the price’s baseline?', 'The billing period wraps onto two lines. With baseline the digits of $24 line up with “per member”. With last baseline they line up with “per month”.', 'Follow the dashed line through the price. The two boxes stay in the same flex line even as the words inside the second box wrap.'],
    tw: ['價格和哪一行共用基線？', '計費說明分成兩行。使用 baseline 時，$24 的數字與第一行 per member 對齊。改用 last baseline 後，數字與第二行 per month 對齊。', '沿著價格下方的虛線看過去。即使第二個盒子裡的文字換行，兩個盒子仍在同一條 Flex 行上。'],
    cn: ['价格和哪一行共用基线？', '计费说明分成两行。使用 baseline 时，$24 的数字与第一行 per member 对齐。改为 last baseline 后，数字与第二行 per month 对齐。', '沿着价格下方的虚线看过去。即使第二个盒子里的文字换行，两个盒子仍在同一条 Flex 行上。'],
    ja: ['価格とベースラインをそろえる行', '料金の単位が 2 行に折り返されています。baseline では $24 の数字が 1 行目の per member とそろい、last baseline では 2 行目の per month とそろいます。', '価格の下を通る破線をたどってください。2 つ目のボックス内でテキストが折り返しても、両方のボックスは同じフレックス行に残ります。'],
    ko: ['가격과 기준선을 맞출 줄', '요금 설명은 두 줄입니다. baseline을 쓰면 $24의 숫자가 첫 줄인 per member와 나란히 놓입니다. last baseline을 쓰면 둘째 줄인 per month와 맞춰집니다.', '가격 아래의 점선을 따라가 보세요. 두 번째 상자 안에서 글이 줄바꿈되어도 두 상자는 같은 플렉스 줄에 있습니다.'],
    th: ['ราคาตรงกับเส้นฐานของบรรทัดใด', 'คำอธิบายค่าบริการแบ่งเป็นสองบรรทัด เมื่อใช้ baseline ตัวเลข $24 จะตรงกับ per member ในบรรทัดแรก เมื่อใช้ last baseline ตัวเลขจะตรงกับ per month ในบรรทัดที่สอง', 'ลองไล่ตามเส้นประใต้ราคา แม้ข้อความในกล่องที่สองจะขึ้นบรรทัดใหม่ แต่ทั้งสองกล่องก็ยังอยู่ในแถวเฟล็กซ์เดียวกัน']
  },
  'justify-content': {
    after: 'fixed-gap',
    en: ['Where the 80px of free space go', 'Three 40px labels fit in a 200px row. Space-between leaves 40px between neighbors. Space-evenly gives all four spaces 20px. Adding an 8px gap changes those spaces to 16, 24, 24 and 16px.', 'The numbers measure the full intervals in pixels. In the last row each inner interval combines the shaded 8px gutter and 16px from alignment.'],
    tw: ['80px 的剩餘空間如何分配？', '在 200px 的一行裡放入三個各寬 40px 的標籤。space-between 讓相鄰標籤相隔 40px。space-evenly 讓四處留白各占 20px。加入 8px 間距後，四處留白依序變成 16、24、24、16px。', '數字表示每一段留白的總像素數。最後一行的兩段內側留白都包含色塊標出的 8px 間距，以及對齊時分到的 16px。'],
    cn: ['80px 的剩余空间如何分配？', '在 200px 的一行里放入三个各宽 40px 的标签。space-between 让相邻标签相隔 40px。space-evenly 让四处留白各占 20px。加入 8px 间距后，四处留白依次变成 16、24、24、16px。', '数字表示每一段留白的总像素数。最后一行的两段内侧留白都包含色块标出的 8px 间距，以及对齐时分到的 16px。'],
    ja: ['余った 80px の配分', '幅 200px の行に幅 40px のラベルが 3 つあります。space-between ではラベル間が 40px、space-evenly では 4 か所の空きがそれぞれ 20px です。8px の gap を加えると順に 16、24、24、16px になります。', '数値は各区間の合計をピクセルで表しています。最下段の内側 2 か所は、色を付けた 8px の溝と配置で分けた 16px を合わせた幅です。'],
    ko: ['남은 80px이 나뉘는 방식', '200px 행에 너비가 40px인 레이블 세 개를 둡니다. space-between이면 레이블 사이가 40px입니다. space-evenly이면 네 곳의 여백이 각각 20px입니다. 간격을 8px 더하면 차례로 16, 24, 24, 16px이 됩니다.', '숫자는 각 여백의 전체 픽셀 수입니다. 마지막 행에서 레이블 사이의 두 공간에는 각각 색으로 표시한 8px 간격과 정렬로 배분한 16px이 포함됩니다.'],
    th: ['การแบ่งพื้นที่ว่าง 80px', 'แถวกว้าง 200px มีป้ายกว้างป้ายละ 40px สามป้าย เมื่อใช้ space-between ป้ายจะห่างกัน 40px ส่วน space-evenly เว้นว่างทั้งสี่จุดจุดละ 20px เมื่อเพิ่ม gap อีก 8px ระยะจะกลายเป็น 16, 24, 24 และ 16px ตามลำดับ', 'ตัวเลขบอกระยะเต็มของแต่ละช่องเป็นพิกเซล ในแถวสุดท้ายช่องว่างด้านในแต่ละจุดรวมระยะ 8px ที่ระบายสีไว้กับอีก 16px จากการจัดแนว']
  },
  'grid': {
    after: 'item-four-and-five',
    en: ['Where does the fifth item land?', 'In row flow E starts a third row. The tracks and gaps use 116px in height. In column flow E starts a third column. This brings the width to 248px in a 200px frame.', 'Trace A through E in both grids. The dashed line crosses E where the frame ends, leaving 48px of the new column beyond the edge.'],
    tw: ['第五個項目落在哪裡？', '逐列排列時，E 開啟第三列，軌道和間距共高 116px。逐欄排列時，E 開啟第三欄，總寬達 248px，超出 200px 的框。', '依序找出兩張網格裡的 A 到 E。虛線穿過 E，標出外框的邊界。新欄有 48px 落在框外。'],
    cn: ['第五个项目落在哪里？', '逐行排列时，E 开启第三行，轨道和间距共高 116px。逐列排列时，E 开启第三列，总宽达 248px，超出 200px 的框。', '依次找出两张网格里的 A 到 E。虚线穿过 E，标出外框的边界。新列有 48px 落在框外。'],
    ja: ['5 つ目の項目はどこに入るか', '行方向に並べると E は 3 行目の先頭に入り、溝を含む高さは 116px です。列方向に並べると E で 3 列目が始まり、幅 200px の枠に対して全体の幅が 248px になります。', '両方のグリッドで A から E までたどります。E を通る破線が枠の端です。新しい列のうち 48px が枠の外に出ます。'],
    ko: ['다섯 번째 항목은 어디에 놓일까요?', '행을 따라 배치하면 E가 셋째 행에 들어가고 간격을 포함한 높이는 116px입니다. 열을 따라 배치하면 E가 셋째 열에 들어가고 전체 너비는 248px이 되어 200px 틀을 넘어갑니다.', '두 그리드에서 A부터 E까지 따라가 보세요. E를 가로지르는 점선은 틀의 끝입니다. 새 열에서 48px이 틀 밖으로 나옵니다.'],
    th: ['รายการที่ห้าอยู่ตรงไหน', 'เมื่อเรียงตามแถว E จะเริ่มแถวที่สาม แทร็กรวมช่องว่างสูง 116px เมื่อเรียงตามคอลัมน์ E จะเริ่มคอลัมน์ที่สาม ทำให้มีความกว้างรวม 248px ในกรอบกว้าง 200px', 'ไล่ตาม A ถึง E ในกริดทั้งสอง เส้นประที่ตัดผ่าน E คือขอบกรอบ คอลัมน์ใหม่มีส่วนที่ยื่นพ้นขอบ 48px']
  },
  'grid-template-columns': {
    after: 'calculate-a-fraction',
    en: ['When 2fr is less than twice 1fr', 'After a 96px image and two 16px gaps, 504px remain. The 1fr and 2fr tracks get 168px and 336px. A 216px minimum on the name changes the pair to 216px and 288px.', 'The dashed line inside the top 2fr track divides it into equal shares. Below, the name takes 48px more, leaving 48px less for the description.'],
    tw: ['2fr 何時會小於 1fr 的兩倍？', '扣掉 96px 的圖片和兩道 16px 的間距後，剩下 504px。1fr 和 2fr 分到 168px 和 336px。把名稱的最小寬度設為 216px 後，兩欄變成 216px 和 288px。', '上圖中，虛線把 2fr 欄分成兩等份。下圖的名稱多占了 48px，說明就少了 48px。'],
    cn: ['2fr 何时会小于 1fr 的两倍？', '扣掉 96px 的图片和两处 16px 的间距后，剩下 504px。1fr 和 2fr 分到 168px 和 336px。把名称的最小宽度设为 216px 后，两列变成 216px 和 288px。', '上图中，虚线把 2fr 列分成两等份。下图的名称多占了 48px，说明就少了 48px。'],
    ja: ['2fr が 1fr の 2 倍より狭くなる場合', '画像の 96px と 16px の溝 2 つを引くと、504px 残ります。1fr と 2fr の列幅は 168px と 336px です。名前の最小幅を 216px にすると 216px と 288px になります。', '上の図では破線が 2fr の列を等分しています。下の図では名前が 48px 広がり、説明が 48px 狭くなっています。'],
    ko: ['2fr이 1fr의 두 배보다 좁아지는 경우', '이미지 96px과 간격 16px 두 개를 빼면 504px이 남습니다. 1fr과 2fr 열에 168px과 336px이 돌아갑니다. 이름의 최소 너비를 216px로 설정하면 각각 216px과 288px이 됩니다.', '위 그림에서 점선은 2fr 열을 반으로 나눕니다. 아래에서는 이름이 48px을 더 차지해 설명이 48px 줄어듭니다.'],
    th: ['เมื่อ 2fr กว้างไม่ถึงสองเท่าของ 1fr', 'เมื่อหักรูปภาพ 96px และช่องว่าง 16px สองช่องจะเหลือ 504px แทร็ก 1fr และ 2fr ได้รับ 168px และ 336px เมื่อกำหนดความกว้างขั้นต่ำของชื่อเป็น 216px ทั้งคู่จะกว้าง 216px และ 288px', 'เส้นประในแทร็ก 2fr ด้านบนแบ่งแทร็กออกเป็นสองส่วนเท่า ๆ กัน ด้านล่างชื่อกินที่เพิ่ม 48px คำอธิบายจึงมีพื้นที่น้อยลง 48px']
  },
  'width': {
    after: 'fit-content-in-three-frames',
    en: ['One ticket in three frames', 'FAST TICKET occupies 11ch in a 14ch frame. At 9ch it wraps and fills the frame. In a 4ch frame the unbroken word TICKET keeps the label 6ch wide.', 'The dashed outline marks the frame. The solid edge belongs to the label. In the last example the last two letters extend beyond the frame.'],
    tw: ['把同一張票放進三種寬度的框', 'FAST TICKET 在 14ch 的框裡占 11ch。框寬 9ch 時，文字換行，標籤剛好填滿框。框寬 4ch 時，TICKET 無法從中斷開，標籤仍寬 6ch。', '虛線標出外框，實線是標籤的右邊界。最後一例有兩個字母伸到框外。'],
    cn: ['把同一张票放进三种宽度的框', 'FAST TICKET 在 14ch 的框里占 11ch。框宽 9ch 时，文字换行，标签刚好填满框。框宽 4ch 时，TICKET 无法从中断开，标签仍宽 6ch。', '虚线标出外框，实线是标签的右边界。最后一例有两个字母伸到框外。'],
    ja: ['同じチケットを 3 種類の枠に入れる', '14ch の枠では FAST TICKET が 11ch を使います。9ch では折り返して枠いっぱいになります。4ch では TICKET の途中で改行できないのでラベルの幅は 6ch になります。', '破線が枠、実線がラベルの右端です。最後の例では末尾の 2 文字が枠からはみ出します。'],
    ko: ['너비가 다른 세 틀에 같은 티켓 넣기', '14ch 틀에서는 FAST TICKET이 11ch을 차지합니다. 9ch에서는 글이 두 줄로 나뉘고 레이블이 틀을 채웁니다. 4ch에서는 TICKET을 중간에 나눌 수 없어 레이블 너비가 6ch이 됩니다.', '점선은 틀을, 실선은 레이블의 오른쪽 끝을 나타냅니다. 마지막 예시에서는 끝의 두 글자가 틀을 벗어납니다.'],
    th: ['ตั๋วใบเดียวกันในกรอบสามขนาด', 'ในกรอบกว้าง 14ch คำว่า FAST TICKET ใช้พื้นที่ 11ch เมื่อกรอบกว้าง 9ch ข้อความจะขึ้นบรรทัดใหม่และป้ายเต็มกรอบพอดี เมื่อกรอบกว้าง 4ch ป้ายยังกว้าง 6ch เพราะแบ่งคำว่า TICKET ไม่ได้', 'เส้นประคือขอบกรอบ เส้นทึบคือขอบขวาของป้าย ในตัวอย่างสุดท้ายตัวอักษรสองตัวท้ายยื่นพ้นกรอบ']
  },
  'height': {
    after: 'percentage-chain',
    en: ['Half the height of which box?', 'Each panel is 240px tall. With an auto-height wrapper the empty graph has zero height. At 100% the wrapper is 240px tall, so the graph’s 50% gives 120px.', 'The panels have the same outline. The wrapper in between determines whether the graph has a definite height to measure against.'],
    tw: ['一半指的是哪個盒子的高度？', '兩個面板都高 240px。中間容器的高度為 auto 時，空白圖表的高度為零。改用 100% 後，中間容器高 240px，圖表的 50% 就是 120px。', '兩個面板的外框相同。圖表能不能取得明確的高度來計算百分比，取決於中間那層容器。'],
    cn: ['一半指的是哪个盒子的高度？', '两个面板都高 240px。中间容器的高度为 auto 时，空白图表的高度为零。改用 100% 后，中间容器高 240px，图表的 50% 就是 120px。', '两个面板的外框相同。图表能否获得明确的高度来计算百分比，取决于中间那层容器。'],
    ja: ['どのボックスの高さの半分か', 'パネルの高さはどちらも 240px です。ラッパーが高さ auto のとき、空のグラフの高さはゼロです。100% にするとラッパーは 240px になり、グラフの 50% は 120px になります。', 'パネルの外枠は同じです。グラフのパーセント値の基準となる高さが確定するかどうかは、間にあるラッパーで決まります。'],
    ko: ['어느 상자 높이의 절반일까요?', '두 패널 모두 높이가 240px입니다. 중간 상자 높이가 auto이면 빈 그래프의 높이는 0입니다. 100%로 바꾸면 중간 상자 높이가 240px이 되므로 그래프의 50%는 120px입니다.', '두 패널의 테두리는 같습니다. 그래프의 백분율을 계산할 기준 높이가 확정되는지는 중간 상자에 달려 있습니다.'],
    th: ['ครึ่งหนึ่งของความสูงกล่องไหน', 'ทั้งสองแผงสูง 240px เมื่อกล่องครอบมีความสูง auto กราฟเปล่าจะสูงเป็นศูนย์ เมื่อปรับเป็น 100% กล่องครอบจะสูง 240px ดังนั้น 50% ของกราฟจึงเท่ากับ 120px', 'ขอบนอกของทั้งสองแผงเท่ากัน กล่องครอบที่อยู่ตรงกลางเป็นตัวกำหนดว่ากราฟมีความสูงอ้างอิงที่แน่นอนสำหรับคำนวณเปอร์เซ็นต์หรือไม่']
  },
  'padding': {
    after: 'percent-of-what',
    en: ['What does 10% measure?', 'The outer box spans 320px. Its own padding takes 40px on each side, leaving 240px for the child’s containing block. All four child insets measure 24px.', 'Follow the 240px ruler to the edges of the parent’s content. The child’s 120px of content grows to 168px with padding.'],
    tw: ['10% 是用哪個寬度算的？', '外層盒子寬 320px，左右內距各占 40px，子元素的包含塊寬 240px。子元素四邊的內距都是 24px。', '沿著 240px 的尺規找到父元素的內容邊界。子元素的內容寬 120px，加上內距後總寬為 168px。'],
    cn: ['10% 是用哪个宽度算的？', '外层盒子宽 320px，左右内边距各占 40px，子元素的包含块宽 240px。子元素四边的内边距都是 24px。', '沿着 240px 的标尺找到父元素的内容边界。子元素的内容宽 120px，加上内边距后总宽为 168px。'],
    ja: ['10% の基準になる幅', '外側のボックスは幅 320px です。左右のパディングが 40px ずつあるので、子の包含ブロックは幅 240px です。子のパディングは 4 辺とも 24px になります。', '240px の目盛りの両端が親のコンテンツの端です。子のコンテンツ幅は 120px で、パディングを含めると 168px になります。'],
    ko: ['10%의 기준이 되는 너비', '바깥 상자의 너비는 320px입니다. 양쪽 안쪽 여백이 각각 40px이므로 자식의 컨테이닝 블록 너비는 240px입니다. 자식의 네 방향 안쪽 여백은 모두 24px입니다.', '240px 눈금 양 끝이 부모 콘텐츠의 경계입니다. 자식의 콘텐츠 너비는 120px이고 안쪽 여백을 포함하면 168px입니다.'],
    th: ['10% คิดจากความกว้างใด', 'กล่องนอกกว้าง 320px มีพื้นที่ว่างด้านในซ้ายและขวาข้างละ 40px บล็อกที่ครอบลูกจึงกว้าง 240px ระยะขอบด้านในทั้งสี่ด้านของลูกเท่ากับ 24px', 'ปลายทั้งสองของเส้นวัด 240px ตรงกับขอบเนื้อหาของกล่องแม่ เนื้อหาของลูกกว้าง 120px เมื่อรวมระยะขอบด้านในแล้วจะกว้าง 168px']
  },
  'margin': {
    after: 'collapsing-siblings',
    en: ['Three outcomes when margins collapse', 'A paragraph’s bottom margin meets a heading’s top margin. With 16px and 24px the gap is 24px. With 16px and −10px it is 6px. With −6px and −10px the boxes overlap by 10px.', 'Read the distance between the two painted edges. In the third pair the heading starts above the paragraph’s bottom edge.'],
    tw: ['外距折疊的三種結果', '段落下外距和標題上外距相接。16px 和 24px 折疊後相隔 24px，16px 和 −10px 折疊後相隔 6px，−6px 和 −10px 則讓兩個盒子重疊 10px。', '量兩塊背景邊緣之間的距離。第三組的標題從段落下緣上方開始。'],
    cn: ['外边距折叠的三种结果', '段落下外边距和标题上外边距相接。16px 和 24px 折叠后相隔 24px，16px 和 −10px 折叠后相隔 6px，−6px 和 −10px 则让两个盒子重叠 10px。', '测量两块背景边缘之间的距离。第三组的标题从段落下边缘上方开始。'],
    ja: ['マージンの相殺で生じる 3 通りの間隔', '段落の下マージンと見出しの上マージンが接しています。16px と 24px なら間隔は 24px、16px と −10px なら 6px です。−6px と −10px ならボックスが 10px 重なります。', '背景の端と端の距離を読んでください。3 組目では段落の下端より上から見出しが始まります。'],
    ko: ['바깥 여백이 상쇄될 때 나타나는 세 가지 결과', '문단 아래쪽 바깥 여백과 제목 위쪽 바깥 여백이 만납니다. 16px과 24px이면 간격은 24px, 16px과 −10px이면 6px입니다. −6px과 −10px이면 두 상자가 10px 겹칩니다.', '배경이 칠해진 두 경계 사이의 거리를 보세요. 세 번째 쌍에서는 문단의 아래쪽 끝보다 위에서 제목이 시작됩니다.'],
    th: ['ผลลัพธ์สามแบบเมื่อระยะขอบนอกยุบรวมกัน', 'ระยะขอบนอกด้านล่างของย่อหน้ากับด้านบนของหัวข้อมาเจอกัน ค่า 16px กับ 24px จะเว้นระยะ 24px ส่วน 16px กับ −10px จะเว้นระยะ 6px เมื่อเป็น −6px กับ −10px กล่องจะซ้อนกัน 10px', 'ดูระยะระหว่างขอบของพื้นหลังทั้งสอง ในคู่ที่สามหัวข้อเริ่มเหนือขอบล่างของย่อหน้า']
  },
  'aspect-ratio': {
    after: 'ratio-of-which-box',
    en: ['Which rectangle stays at 16:9?', 'With content-box the content measures 160 by 90px and the tile spans 180 by 110px. With border-box the tile spans 160 by 90px and the content measures 140 by 70px.', 'Look for the 160 × 90 rectangle. The 8px padding and 2px border sit outside it on the left and inside it on the right.'],
    tw: ['哪個長方形維持 16:9？', '用 content-box 時，內容尺寸為 160 × 90px，整個方塊為 180 × 110px。用 border-box 時，方塊尺寸為 160 × 90px，內容為 140 × 70px。', '找出 160 × 90 的長方形。8px 內距和 2px 邊框在左圖位於它的外側，在右圖則位於內側。'],
    cn: ['哪个长方形保持 16:9？', '用 content-box 时，内容尺寸为 160 × 90px，整个方块为 180 × 110px。用 border-box 时，方块尺寸为 160 × 90px，内容为 140 × 70px。', '找出 160 × 90 的长方形。8px 内边距和 2px 边框在左图位于它的外侧，在右图则位于内侧。'],
    ja: ['16:9 を保つのはどの長方形か', 'content-box ではコンテンツが 160 × 90px、タイル全体が 180 × 110px です。border-box ではタイル全体が 160 × 90px、コンテンツが 140 × 70px です。', '160 × 90 の長方形を探します。8px のパディングと 2px の境界線は左の図ではその外側、右の図では内側にあります。'],
    ko: ['어떤 사각형이 16:9를 유지할까요?', 'content-box에서는 콘텐츠가 160 × 90px이고 타일 전체는 180 × 110px입니다. border-box에서는 타일 전체가 160 × 90px이고 콘텐츠는 140 × 70px입니다.', '160 × 90 사각형을 찾으세요. 8px 안쪽 여백과 2px 테두리가 왼쪽 그림에서는 그 바깥에, 오른쪽 그림에서는 그 안에 있습니다.'],
    th: ['สี่เหลี่ยมใดรักษาสัดส่วน 16:9', 'เมื่อใช้ content-box เนื้อหามีขนาด 160 × 90px และกล่องเต็มใบมีขนาด 180 × 110px เมื่อใช้ border-box กล่องเต็มใบมีขนาด 160 × 90px และเนื้อหามีขนาด 140 × 70px', 'มองหาสี่เหลี่ยมขนาด 160 × 90 ในภาพซ้ายระยะขอบด้านใน 8px และเส้นขอบ 2px อยู่ด้านนอกสี่เหลี่ยมนั้น ส่วนภาพขวาอยู่ด้านใน']
  }
}
