import type { EditorialFigure } from '../figures.ts'

export const effects: Record<string, EditorialFigure> = {
  'animation': {
    after: 'paused-sample',
    en: ['Where a −2s delay puts the square', 'A sits midway between two dashed squares. Its left edge lines up with 2s and 60px on the scale.', 'The 4s tick marks the end of the 120px journey. The remaining 40px of track fits the square itself.'],
    tw: ['延遲 −2s 時，方塊在哪裡？', 'A 位在兩個虛線方塊的正中間。左緣對齊刻度上的 2s 和 60px。', '4s 的刻度標出移動 120px 的終點。軌道還有 40px，剛好放下方塊本身。'],
    cn: ['延迟 −2s 时，方块在哪里？', 'A 位于两个虚线方块的正中间。左边缘对齐刻度上的 2s 和 60px。', '4s 的刻度标出移动 120px 的终点。轨道还剩 40px，正好容纳方块本身。'],
    ja: ['遅延が −2s のときの位置', 'A は破線で描いた二つの正方形の真ん中にあり、左端が目盛りの 2s と 60px にそろいます。', '4s の目盛りは 120px 移動した地点です。その先の 40px に正方形がちょうど収まります。'],
    ko: ['지연 시간이 −2s일 때의 위치', 'A는 점선으로 그린 두 정사각형 사이의 정중앙에 있습니다. 왼쪽 끝이 눈금의 2s와 60px에 맞습니다.', '4s 눈금은 120px 이동한 지점입니다. 그 뒤에 남은 40px에 정사각형이 꼭 맞게 들어갑니다.'],
    th: ['เมื่อหน่วงเวลา −2s สี่เหลี่ยมอยู่ตรงไหน', 'A อยู่กึ่งกลางระหว่างสี่เหลี่ยมเส้นประสองรูป ขอบซ้ายตรงกับขีด 2s และ 60px', 'ขีด 4s คือจุดสิ้นสุดของระยะเคลื่อนที่ 120px พื้นที่อีก 40px ที่เหลือบนรางพอดีกับความกว้างของสี่เหลี่ยม']
  },
  'transition': {
    after: 'timing-list',
    en: ['How far has each transition progressed?', 'The dashed opacity line reaches 100% at 150ms. At the same instant the curved translate line is near 81%.', 'Both start together. The movement continues for 90ms after opacity settles. The percentages measure the change from each starting value to its target.'],
    tw: ['兩個轉場各自走到了哪裡？', '不透明度的虛線在 150ms 時到達 100%。同一刻，位移曲線來到約 81%。', '兩個轉場同時開始。不透明度穩定後，位移還會持續 90ms。百分比表示從各自的起始值到目標值已完成的比例。'],
    cn: ['两个过渡分别完成了多少？', '不透明度的虚线在 150ms 时达到 100%。同一时刻，位移曲线达到约 81%。', '两个过渡同时开始。不透明度稳定后，位移还会持续 90ms。百分比表示从各自的起始值到目标值已完成的比例。'],
    ja: ['二つのトランジションの進み具合', '150ms で不透明度の破線が 100% に達します。そのとき移動の曲線は約 81% の位置にあります。', '二つは同時に始まり、不透明度が目標値に達した後も移動は 90ms 続きます。縦軸はそれぞれの開始値から目標値までの進捗率です。'],
    ko: ['두 전환은 각각 얼마나 진행됐을까?', '150ms에 불투명도를 나타내는 점선은 100%에 도달합니다. 같은 시점에 이동을 나타내는 곡선은 약 81%에 이릅니다.', '두 전환은 동시에 시작합니다. 불투명도가 목표에 도달한 뒤에도 이동은 90ms 더 이어집니다. 백분율은 각각의 시작값에서 목표값까지 진행된 비율입니다.'],
    th: ['แต่ละการเปลี่ยนผ่านคืบหน้าไปเท่าไร', 'เส้นประแสดงความทึบถึง 100% ที่ 150ms ขณะเดียวกันเส้นโค้งแสดงการเลื่อนตำแหน่งอยู่ที่ประมาณ 81%', 'ทั้งสองเริ่มพร้อมกัน หลังจากความทึบถึงเป้าหมายแล้ว การเลื่อนตำแหน่งยังดำเนินต่ออีก 90ms เปอร์เซ็นต์บอกสัดส่วนที่เปลี่ยนจากค่าเริ่มต้นไปสู่ค่าเป้าหมายของแต่ละรายการ']
  },
  'transform': {
    after: 'function-order',
    en: ['Where does the center move?', 'The line from the hollow dot to the solid one measures 56px in both drawings. It runs horizontally on the left and diagonally on the right.', 'Each pair gives the horizontal and vertical offsets in that order. Turning the axes 45 degrees before translating gives the same offset in both directions.'],
    tw: ['中心點移到哪裡？', '兩圖中從空心點到實心點的線段都代表 56px。左圖水平向右，右圖斜向右下。', '括號裡依序列出水平和垂直位移。先旋轉座標軸 45 度再平移，兩個方向的位移量就會相等。'],
    cn: ['中心点移到哪里？', '两幅图中从空心点到实心点的线段都代表 56px。左图水平向右，右图斜向右下。', '括号里依次列出水平和垂直位移。先把坐标轴旋转 45 度再平移，两个方向的位移量就会相等。'],
    ja: ['中心はどこへ動くか', '白抜きの点から塗りつぶした点までの距離はどちらも 56px です。左図は真横に、右図は右下に移動します。', '括弧内は水平、垂直の順に移動量を示します。座標軸を先に 45 度回転してから移動すると、両方向の移動量が等しくなります。'],
    ko: ['중심점은 어디로 이동할까?', '빈 점에서 채운 점까지의 거리는 두 그림 모두 56px입니다. 왼쪽에서는 오른쪽으로, 오른쪽에서는 오른쪽 아래 대각선으로 이동합니다.', '괄호 안의 두 값은 가로 및 세로 이동량 순서입니다. 좌표축을 먼저 45도 돌린 뒤 이동하면 두 방향의 이동량이 같아집니다.'],
    th: ['จุดศูนย์กลางย้ายไปที่ไหน', 'เส้นจากจุดโปร่งถึงจุดทึบแทนระยะ 56px ทั้งสองภาพ ภาพซ้ายเลื่อนไปทางขวาในแนวนอน ส่วนภาพขวาเลื่อนเฉียงลงทางขวา', 'ตัวเลขในวงเล็บบอกระยะในแนวนอนและแนวตั้งตามลำดับ เมื่อหมุนแกน 45 องศาก่อนเลื่อน ระยะในสองแนวจะเท่ากัน']
  },
  'border': {
    after: 'single-dividers',
    en: ['Why a 1px border looks twice as thick', 'Each list has three files. Adjacent frames make 2px dividers on the left. The right list has one 1px line at each join.', 'Give the list its outer frame. With all three rows visible, li + li adds a top edge only to the second and third rows.'],
    tw: ['為什麼 1px 框線看起來有兩倍厚？', '兩份清單各有三個檔案。左圖相鄰的框線合起來有 2px 厚，右圖每處交界都只有一道 1px 細線。', '把外框畫在清單上。三列都顯示時，li + li 只會在第二、三列的上緣加線。'],
    cn: ['为什么 1px 边框看起来有两倍厚？', '两个列表各有三个文件。左图相邻的边框合起来有 2px 厚，右图每处交界都只有一条 1px 细线。', '把外框画在列表上。三行都显示时，li + li 只在第二、三行的上边缘加线。'],
    ja: ['1px の境界線が倍の太さに見える理由', 'どちらのリストもファイルは三つです。左は隣り合う枠の線が並んで 2px になり、右は各行の間に 1px の線が 1 本ずつ入ります。', '外枠をリストに付けます。3 行とも表示しているとき、li + li で上辺に線が付くのは 2 行目と 3 行目だけです。'],
    ko: ['1px 테두리가 두 배로 두꺼워 보이는 이유', '두 목록에 각각 파일이 세 개 있습니다. 왼쪽은 인접한 두 테두리가 맞닿아 2px이 되고 오른쪽은 행 사이에 1px 선이 하나씩만 있습니다.', '목록에 바깥 테두리를 두릅니다. 세 행이 모두 보일 때 li + li는 두 번째와 세 번째 행의 위쪽에만 선을 추가합니다.'],
    th: ['ทำไมเส้นขอบ 1px จึงดูหนาเป็นสองเท่า', 'แต่ละรายการมีสามไฟล์ ด้านซ้ายเส้นขอบที่ติดกันรวมเป็น 2px ด้านขวามีเส้น 1px เพียงเส้นเดียวระหว่างแถว', 'วาดกรอบนอกที่ตัวรายการ เมื่อแสดงครบทั้งสามแถว li + li จะเพิ่มเส้นขอบด้านบนเฉพาะแถวที่สองและสาม']
  },
  'border-radius': {
    after: 'overlap-reduction',
    en: ['Why the opposite corner shrinks too', 'At 96px tall the top corners use radii of 72px and 24px. At 80px tall they use 60px and 20px.', 'The two curves along the left edge need 96px in total. Reducing the height to 80px scales all four corners by 5/6, even on the right where there was room.'],
    tw: ['為什麼另一邊的圓角也變小了？', '高度為 96px 時，左上和右上的圓角半徑分別是 72px 和 24px。高度降到 80px 後，半徑變成 60px 和 20px。', '左側兩段圓弧合計需要 96px。高度改為 80px，四個圓角就一起縮成原來的 5/6，連空間足夠的右側也一樣。'],
    cn: ['为什么另一边的圆角也变小了？', '高度为 96px 时，左上和右上的圆角半径分别是 72px 和 24px。高度降到 80px 后，半径变成 60px 和 20px。', '左边两段圆弧合计需要 96px。高度改为 80px，四个圆角就一起缩到原来的 5/6，连空间足够的右边也一样。'],
    ja: ['反対側の角も小さくなる理由', '高さ 96px のとき、左上と右上の半径は 72px と 24px です。高さを 80px にすると 60px と 20px になります。', '左辺の二つの円弧に合計 96px 必要です。高さを 80px にすると四隅の半径が一律に 5/6 になり、余裕のある右側も縮みます。'],
    ko: ['반대쪽 모서리도 함께 작아지는 이유', '높이가 96px이면 왼쪽 위와 오른쪽 위의 반지름은 각각 72px과 24px입니다. 높이를 80px로 줄이면 60px과 20px이 됩니다.', '왼쪽 두 곡선에는 총 96px이 필요합니다. 높이를 80px로 줄이면 여유가 있는 오른쪽까지 네 모서리의 반지름이 모두 원래의 5/6로 줄어듭니다.'],
    th: ['ทำไมมุมอีกฝั่งจึงเล็กลงด้วย', 'เมื่อกล่องสูง 96px มุมซ้ายบนและขวาบนมีรัศมี 72px และ 24px ตามลำดับ เมื่อลดความสูงเหลือ 80px รัศมีจะเหลือ 60px และ 20px', 'ส่วนโค้งสองส่วนทางซ้ายต้องใช้พื้นที่รวม 96px เมื่อลดความสูงเหลือ 80px รัศมีทั้งสี่มุมจะลดเหลือ 5/6 ของเดิม แม้แต่ทางขวาที่ยังมีพื้นที่พอ']
  },
  'box-shadow': {
    after: 'spread-before-blur',
    en: ['How much shadow extends below the box?', 'Each dashed rectangle measures 100px by 60px. With a −4px spread the shadow shrinks to 92px by 52px. Its lower strip narrows from 8px to 4px.', 'The solid shapes show the shadows alone, before blur. Both shift down 8px. The bands below the dashed rectangles show how far the shadows extend past the boxes.'],
    tw: ['陰影往下多出多少？', '兩個虛線框都是 100px × 60px。擴張半徑設為 −4px 時，陰影縮成 92px × 52px，下方露出的部分從 8px 減為 4px。', '圖中只畫出模糊前的陰影。兩邊都往下移 8px，虛線框底邊下方的色帶就是陰影露出的部分。'],
    cn: ['阴影向下伸出多少？', '两个虚线框都是 100px × 60px。扩张半径设为 −4px 时，阴影缩为 92px × 52px，下方露出的部分从 8px 减为 4px。', '图中只画出模糊前的阴影。两边都往下移 8px，虚线框底边下方的色带就是阴影露出的部分。'],
    ja: ['影は下に何 px はみ出すか', '破線の枠はどちらも 100px × 60px です。広がりを −4px にすると影は 92px × 52px に縮み、下にはみ出す部分が 8px から 4px に減ります。', '図ではぼかしをかける前の影だけを示しています。どちらも下に 8px ずれており、破線の枠の下にある帯が、ボックスからはみ出す部分です。'],
    ko: ['그림자는 아래로 얼마나 튀어나올까?', '두 점선 사각형은 모두 100px × 60px입니다. 확산 반경이 −4px이면 그림자가 92px × 52px로 줄고 아래로 튀어나온 부분은 8px에서 4px로 줄어듭니다.', '흐림 효과를 적용하기 전의 그림자만 표시했습니다. 둘 다 아래로 8px 이동합니다. 점선 사각형 아래의 띠가 박스 밖으로 튀어나온 부분입니다.'],
    th: ['เงายื่นออกใต้กล่องเท่าไร', 'กรอบเส้นประทั้งสองมีขนาด 100px × 60px เมื่อกำหนดระยะแผ่เป็น −4px เงาจะหดเหลือ 92px × 52px ส่วนที่ยื่นด้านล่างลดจาก 8px เหลือ 4px', 'ภาพแสดงเฉพาะเงาก่อนเบลอ ทั้งสองเลื่อนลง 8px แถบสีใต้กรอบเส้นประคือส่วนที่ยื่นออกใต้กล่อง']
  },
  'clip-path': {
    after: 'space-beside-the-disc',
    en: ['What fills the 38px before B?', 'An 80px disc sits inside a dashed 140px rectangle. The highlighted strip outside the rectangle is the 8px flex gap.', 'The disc stops 30px before the end of the rectangle. The first item keeps that space even after clipping, so B starts 38px beyond the disc.'],
    tw: ['圓形與 B 之間的 38px 從哪裡來？', '直徑 80px 的圓形位於寬 140px 的虛線框內。框外標出的窄帶是 8px 的 Flex 間距。', '圓形右緣離框線還有 30px。裁切後第一個項目仍占用這段空間，所以 B 從距離圓形 38px 的地方開始。'],
    cn: ['圆形与 B 之间的 38px 从哪里来？', '直径 80px 的圆形位于宽 140px 的虚线框内。框外标出的窄条是 8px 的 Flex 间距。', '圆形右边缘离边框还有 30px。裁剪后第一个项目仍占用这段空间，所以 B 从距离圆形 38px 的位置开始。'],
    ja: ['円と B の間の 38px の内訳', '幅 140px の破線の枠内に直径 80px の円があります。枠の外の細い帯が 8px のフレックスアイテム間の隙間です。', '円の右端から枠までは 30px です。切り抜いた後も最初のアイテムがこの領域を占めるので、B は円から 38px 離れた位置で始まります。'],
    ko: ['원과 B 사이의 38px은 어디서 올까?', '너비 140px의 점선 사각형 안에 지름 80px의 원이 있습니다. 사각형 바깥의 좁은 띠가 8px짜리 플렉스 간격입니다.', '원의 오른쪽 끝에서 사각형 끝까지는 30px입니다. 잘라낸 뒤에도 첫 항목이 이 공간을 차지하므로 B는 원에서 38px 떨어진 곳에서 시작합니다.'],
    th: ['ระยะ 38px ระหว่างวงกลมกับ B มาจากไหน', 'วงกลมเส้นผ่านศูนย์กลาง 80px อยู่ในกรอบเส้นประกว้าง 140px แถบแคบนอกกรอบคือช่องว่าง 8px ระหว่างรายการในเฟล็กซ์', 'ขอบขวาของวงกลมห่างจากขอบกรอบ 30px รายการแรกยังครองพื้นที่นี้หลังตัดภาพ จึงทำให้ B เริ่มห่างจากวงกลม 38px']
  }
}
