// 下絵（plates）: 事前に生成して同梱した、淡い水彩調の絵。
// 1つの場面につき2枚ずつあり、どちらを使うか・どう切り取るか・どんな色味にするかは毎回変わる。
// 生成のしかたは tools/plates.md を参照。
//
// 書式: id | 主役の位置 x y | 鳥がとまる位置 x y | 何が描かれているか（AIが下絵を選ぶ手がかり）
// 位置は、絵の左上を 0 0、右下を 1 1 とした割合。

const TABLE = `
mado-1a | .62 .62 | .35 .36 | 中庭の一本の裸木。奥の壁に、淡く光る窓と戸口。人影はない
mado-1b | .31 .76 | .60 .42 | 光る大きな窓の奥に、座っている子どもの小さな後ろ姿。右に裸木
mado-2a | .57 .72 | .30 .40 | 窓ぎわに、外を見る子どもの横顔。青い窓ガラス
mado-2b | .50 .60 | .72 .42 | 部屋の中から見た大きな窓。ガラスごしに外の木々。人影はない
mado-3a | .25 .70 | .62 .42 | 窓ぎわの椅子に座って、外を見ている子ども。窓の外に細い枝
mado-3b | .48 .72 | .30 .40 | 窓の前に立って、外を見ている子どもの後ろ姿。床に光
mado-4a | .56 .68 | .30 .35 | 窓ガラスに両手をついて外を見る子ども。若葉の緑と、明るい光
mado-4b | .66 .65 | .30 .48 | 窓から若葉の枝へ手をのばす子ども。緑があふれる
mado-5a | .47 .83 | .72 .42 | 戸口から外へ歩きだす子ども。花の咲く木と、春の光
mado-5b | .45 .80 | .30 .40 | 外に立って、花の咲く木を見上げる子ども。淡い桃色の空
haguruma-1a | .28 .42 | .72 .30 | にごった川と中州。遠くに、煙をはく工場の煙突
haguruma-1b | .60 .42 | .25 .28 | 茶色くにごった川。むこう岸に、煙突のならぶ工場
haguruma-2a | .72 .55 | .40 .35 | 水につかった、葉のない林。枯れた木が立ちつくす
haguruma-2b | .40 .50 | .72 .25 | 霧の中の、葉のない木々。水面にうつる細い影
haguruma-3a | .35 .60 | .30 .30 | 工場のれんがの橋と煙突。橋の下を、にごった水が流れる
haguruma-3b | .55 .60 | .25 .30 | 工場の壁と高い煙突にはさまれた水路。赤茶けた水
haguruma-4a | .58 .56 | .30 .20 | 工場の中の、大きな歯車の群れ。さびた茶色と、青い影
haguruma-4b | .52 .50 | .25 .18 | 壁いっぱいに組みあわさった歯車。うす暗い機械室
sudachi-1a | .50 .58 | .50 .53 | 枝のうえの巣。夜明けの桃色の空と、淡い朝日
sudachi-1b | .49 .63 | .49 .585 | 細い木のてっぺんの巣。桃色ににじむ空
sudachi-2a | .50 .62 | .30 .25 | 木のうえから見おろした、霧の谷。谷底に細い道
sudachi-2b | .62 .72 | .30 .22 | 霧の谷を見おろす。細い道に、小さな人影がひとつ
sudachi-3a | .50 .55 | .30 .32 | 霧の晴れた丘のつらなりと、ひろい朝の空
sudachi-3b | .50 .35 | .30 .10 | どこまでもつづく丘。金色と青の朝
sky-dawn-a | .5 .5 | .5 .45 | 夜明けの空
sky-day-a | .5 .5 | .5 .45 | 昼の空
sky-grey-a | .5 .5 | .5 .45 | くもり空
`;

export const TINTS = {
  none: 'saturate(.96)',
  warm: 'sepia(.16) saturate(1.08) brightness(1.03)',
  cool: 'saturate(.82) hue-rotate(-6deg) brightness(1.02)',
  pale: 'saturate(.7) brightness(1.07) contrast(.94)',
  dusk: 'sepia(.34) saturate(1.15) hue-rotate(-14deg) brightness(.95)',
  night: 'saturate(.6) hue-rotate(14deg) brightness(.72) contrast(1.05)',
  grey: 'saturate(.3) brightness(1.02) contrast(.97)',
};

const num = (s) => s.trim().split(/\s+/).map(Number);

export const PLATES = new Map();
for (const row of TABLE.trim().split('\n')) {
  const [id, subject, perch, desc] = row.split('|').map((c) => c.trim());
  if (!id) continue;
  const [sx, sy] = num(subject), [px, py] = num(perch);
  PLATES.set(id, { id, subject: { x: sx, y: sy }, perch: { x: px, y: py }, desc, src: `img/plates/${id}.jpg` });
}

export const plateById = (id) => PLATES.get(id);

/** その場面で使える下絵 */
export function platesFor(railId, beatIdx) {
  const prefix = `${railId}-${beatIdx + 1}`;
  const list = [...PLATES.values()].filter((p) => p.id.startsWith(prefix));
  if (list.length) return list;
  const any = [...PLATES.values()].filter((p) => p.id.startsWith(`${railId}-`));
  return any.length ? any : [...PLATES.values()].slice(0, 1);
}

/** 飛んでいるあいだの空。時刻で選ぶ */
export function skyPlate(hour = new Date().getHours()) {
  const kind = hour >= 5 && hour < 9 ? 'dawn' : hour >= 9 && hour < 16 ? 'day' : hour >= 16 && hour < 19 ? 'dawn' : 'grey';
  const list = [...PLATES.values()].filter((p) => p.id.startsWith(`sky-${kind}`));
  const pool = list.length ? list : [...PLATES.values()].filter((p) => p.id.startsWith('sky-'));
  return pool[Math.floor(Math.random() * pool.length)];
}
export const skyTint = (hour = new Date().getHours()) => (hour >= 19 || hour < 5 ? 'night' : hour >= 16 ? 'dusk' : 'none');

export function preload(id) {
  const p = PLATES.get(id);
  if (!p) return Promise.resolve();
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = img.onerror = () => resolve();
    img.src = p.src;
  });
}
