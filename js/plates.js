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
mado-2b | .50 .60 | .72 .42 | 部屋の中から見た大きな窓。ガラスごしに外の木々。人影はない | in
mado-3a | .25 .70 | .62 .42 | 窓ぎわの椅子に座って、外を見ている子ども。窓の外に細い枝 | in
mado-4a | .56 .68 | .30 .35 | 窓ガラスに両手をついて外を見る子ども。若葉の緑と、明るい光
mado-4b | .66 .65 | .30 .48 | 窓から若葉の枝へ手をのばす子ども。緑があふれる
mado-5b | .45 .80 | .30 .40 | 外に立って、花の咲く木を見上げる子ども。淡い桃色の空
haguruma-1a | .28 .42 | .72 .30 | にごった川と中州。遠くに、煙をはく工場の煙突
haguruma-1b | .60 .42 | .25 .28 | 茶色くにごった川。むこう岸に、煙突のならぶ工場
haguruma-2a | .72 .55 | .40 .35 | 水につかった、葉のない林。枯れた木が立ちつくす
haguruma-2b | .40 .50 | .72 .25 | 霧の中の、葉のない木々。水面にうつる細い影
haguruma-3a | .35 .60 | .30 .30 | 工場のれんがの橋と煙突。橋の下を、にごった水が流れる
haguruma-3b | .55 .60 | .25 .30 | 工場の壁と高い煙突にはさまれた水路。赤茶けた水
haguruma-4a | .58 .56 | .30 .20 | 工場の中の、大きな歯車の群れ。さびた茶色と、青い影 | in
haguruma-4b | .52 .50 | .25 .18 | 壁いっぱいに組みあわさった歯車。うす暗い機械室 | in
sudachi-1a | .50 .58 | .50 .53 | 枝のうえの巣。夜明けの桃色の空と、淡い朝日
sudachi-1b | .49 .63 | .49 .585 | 細い木のてっぺんの巣。桃色ににじむ空
sudachi-2a | .50 .62 | .30 .25 | 木のうえから見おろした、霧の谷。谷底に細い道
sudachi-2b | .62 .72 | .30 .22 | 霧の谷を見おろす。細い道に、小さな人影がひとつ
sudachi-3a | .50 .55 | .30 .32 | 霧の晴れた丘のつらなりと、ひろい朝の空
sudachi-3b | .50 .35 | .30 .10 | どこまでもつづく丘。金色と青の朝
haguruma-5a | .63 .57 | .30 .25 | 閉じた門と、緑のもどった川べり
haguruma-5b | .45 .60 | .75 .25 | 閉じた門。遠くに止まった工場、澄んだ川
eki-1a | .45 .75 | .78 .40 | 朝のホームに立つ人びと。屋根と、遠くの木
eki-1b | .30 .72 | .72 .38 | 屋根の下で、うつむいて立つ人びと
eki-2a | .50 .70 | .50 .30 | 線路のあいだのホームを歩く人びと
eki-2b | .30 .75 | .55 .30 | ホームの人びとと、入ってくる電車
eki-3a | .50 .80 | .45 .50 | 霧のなかの線路と、架線
eki-3b | .68 .58 | .35 .50 | 線路のむこうに見える、向かいのホーム
eki-4a | .50 .68 | .28 .35 | 光のほうへのぼっていく階段
eki-4b | .50 .72 | .72 .35 | 光へつづく、線路の上の通路
eki-5a | .56 .65 | .30 .35 | 朝の光のなかを、ならんで歩いていくふたり
eki-5b | .50 .70 | .50 .40 | 改札のアーチをぬけて歩いていくふたり
tane-1a | .45 .72 | .60 .35 | 何もない空き地。土に、赤い点
tane-1b | .50 .68 | .30 .35 | 町はずれの空き地。遠くに家
tane-2a | .50 .70 | .25 .45 | 雨あがりの土から出た、細い芽
tane-2b | .30 .58 | .70 .30 | ぬれた野原に、小さな芽
tane-3a | .58 .55 | .25 .40 | 細い若木と、じょうろ
tane-3b | .47 .55 | .75 .35 | 若木のまわりに石をならべる子ども
tane-4a | .60 .60 | .25 .30 | 大きな木と、木かげのベンチ
tane-4b | .50 .60 | .25 .28 | 広場の大きな木と、ベンチ
tane-5a | .45 .55 | .70 .35 | 赤い実をつけた大きな木
tane-5b | .45 .55 | .72 .32 | 赤い実がなった木
tsubuyaki-1a | .30 .82 | .60 .32 | 夜の部屋。ベッドと、小さな灯り | in
tsubuyaki-2a | .50 .65 | .22 .16 | 夜の街。たくさんの窓
tsubuyaki-2b | .55 .50 | .30 .12 | ビルの壁にならぶ窓
tsubuyaki-3a | .65 .60 | .22 .35 | 窓のならぶ高い壁と、夜空
tsubuyaki-3b | .45 .50 | .85 .28 | ひとつの大きな窓の格子
tsubuyaki-4a | .62 .62 | .30 .30 | 窓ぎわで、ひざをかかえて画面を見る人 | in
tsubuyaki-4b | .70 .68 | .22 .40 | 窓のある部屋。すみの寝床 | in
tsubuyaki-5a | .55 .55 | .40 .30 | 朝の窓。カーテンのむこうの街 | in
tsubuyaki-5b | .50 .60 | .68 .30 | 朝の窓と、引かれたカーテン | in
wakuchin-1a | .50 .60 | .50 .25 | 夜の街。灯りのまばらな、暗い窓
wakuchin-1b | .55 .80 | .45 .20 | 静まりかえった夜の通り
wakuchin-2a | .58 .52 | .78 .30 | 窓の明るい部屋。机のうえの小さな瓶 | in
wakuchin-2b | .35 .70 | .68 .32 | 朝の光がさす病室のベッド | in
wakuchin-3a | .50 .55 | .50 .25 | 上から見た、海と陸
wakuchin-3b | .60 .65 | .40 .22 | 海をはさんだ街と街
wakuchin-4a | .72 .52 | .22 .30 | 雪にとざされた山の村
wakuchin-4b | .68 .50 | .30 .28 | 雪の坂の上の家と、のぼっていく人
wakuchin-5a | .50 .70 | .68 .22 | 春の街。通りと、ならぶ窓
wakuchin-5b | .52 .68 | .35 .18 | 春の広場と、教会の塔
kokkyo-1a | .50 .56 | .30 .40 | 野原をわける長い線と、遠くの見張りの柱
kokkyo-1b | .68 .42 | .47 .44 | 野原のまんなかの壁と、見張りの塔
kokkyo-2a | .65 .58 | .30 .60 | 雪の野をよこぎる柵と針金
kokkyo-2b | .55 .65 | .30 .40 | 雪の丘をこえていく長い柵
kokkyo-3a | .50 .65 | .50 .25 | 壁のむこうの家なみ。夕ぐれの空
kokkyo-3b | .55 .78 | .40 .28 | 同じような屋根がならぶ村
kokkyo-4a | .50 .45 | .40 .60 | 夜の針金の柵。雪と、遠い灯り
kokkyo-4b | .85 .60 | .35 .52 | 夜の柵と、むこうがわの灯り
kokkyo-5a | .50 .65 | .25 .25 | 壁に絵をかく子ども。壁に、赤い花
kokkyo-5b | .47 .65 | .75 .25 | 壁に手をあてて、絵をかく子ども
kodama-1a | .25 .62 | .68 .52 | 夜の部屋。机と、うつむいて座る人 | in
kodama-1b | .76 .66 | .50 .68 | 夜の窓のそばで、机に向かう人 | in
kodama-2a | .45 .62 | .30 .25 | 灯りの下の机。カップと、ひらいた本 | in
kodama-2b | .70 .58 | .25 .22 | 灯りの下の机。カップと、ノートとペン | in
kodama-3a | .62 .55 | .30 .38 | 朝の部屋。机と、窓ぎわの鉢植え | in
kodama-3b | .55 .58 | .25 .30 | 窓ぎわの机に、鉢植えがならぶ | in
kodama-4a | .62 .52 | .25 .28 | 灯りの下で、手紙を書く人 | in
kodama-4b | .40 .55 | .25 .22 | 便せんに向かって、ペンをとる人 | in
kodama-5a | .65 .55 | .30 .25 | あいた扉と、朝の光。だれもいない部屋 | in
kodama-5b | .42 .50 | .60 .25 | あいた扉から、朝の光がさす部屋 | in
todai-1a | .75 .30 | .69 .165 | 嵐の岬。灯の消えた灯台と、荒れた海
todai-1b | .47 .35 | .61 .285 | 岩の岬に立つ、灯の消えた灯台
todai-2b | .55 .60 | .28 .35 | 窓のむこうの、ランプの灯り
todai-3a | .50 .76 | .60 .40 | 夜の海と、遠い岬
todai-3b | .45 .45 | .62 .25 | 暗い沖の水平線
todai-4a | .66 .52 | .55 .455 | 灯のともった灯台と、もどる船
todai-4b | .45 .42 | .57 .31 | 灯台の光が、海にのびる
todai-4c | .40 .50 | .70 .36 | 灯のともった灯室と、手すり
todai-5a | .45 .58 | .32 .31 | 朝の港。白い灯台と小舟
todai-5b | .50 .62 | .72 .47 | 朝の港につながれた船
hyo-1b | .30 .72 | .82 .30 | 窓のそばの机と、白い紙 | in
hyo-2a | .60 .60 | .45 .22 | 朝の通りと、遠くの建物
hyo-2b | .55 .70 | .50 .25 | 木のならぶ、朝の道
hyo-3a | .50 .65 | .50 .28 | 並木の通り。朝のもや
hyo-3b | .62 .68 | .55 .25 | 同じほうへ歩いていく人びと
hyo-4a | .50 .75 | .35 .28 | 夜の体育館。ならんだ机 | in
hyo-4b | .60 .75 | .70 .25 | 机のうえに積まれた紙 | in
hyo-5a | .40 .80 | .55 .35 | 朝の森の入り口。小道
hyo-5b | .42 .80 | .50 .30 | 森へつづく道
watari-1a | .37 .68 | .70 .35 | 雪の残る川べりの木と、人かげ
watari-1b | .50 .72 | .64 .30 | 雪どけの川と、はだかの木
watari-2a | .45 .62 | .18 .20 | 窓ぎわの机と、ひらいたノート | in
watari-2b | .55 .68 | .82 .32 | 古い部屋の机と、ノート | in
watari-3a | .32 .66 | .40 .30 | 教室の大きな窓。紙に線をひく子ども | in
watari-3b | .50 .72 | .27 .30 | 窓ぎわの机で、線をひく子ども | in
watari-4a | .38 .52 | .72 .25 | 夕ぐれの公民館。窓の灯
watari-4b | .40 .58 | .22 .28 | 灯のともる建物と、冬の木
watari-5a | .60 .88 | .30 .35 | 春の川べり。木の下のふたり
watari-5b | .55 .90 | .28 .35 | 芽ぶいた木と、見上げるふたり
su-1a | .50 .75 | .55 .35 | 道ばたの枯れ草と、落ちた小枝
su-1b | .55 .80 | .35 .35 | 道ばたに落ちた、小枝と紙きれ
su-2a | .50 .45 | .35 .20 | 町の屋根を、上から見る
su-2b | .50 .45 | .60 .16 | かさなる屋根と、遠い空
su-3a | .50 .40 | .80 .17 | 木よりも大きくなった巣
su-3b | .50 .50 | .22 .22 | 木の上の、大きな巣
su-4a | .50 .52 | .25 .22 | 小枝と紙きれで編んだ巣
su-4b | .52 .50 | .22 .16 | 編まれた巣の、まんなか
su-5a | .50 .88 | .62 .40 | 大きな木の根もとで、書く人
su-5b | .50 .88 | .22 .42 | 木の下にすわって、紙に書く人
shirabe-1a | .75 .60 | .40 .30 | だれもいない通りと、たるんだ電線
shirabe-1b | .45 .65 | .50 .30 | 灰色の街。古い壁のあいだの道
shirabe-2a | .72 .72 | .69 .36 | 地下室の小さな窓と、バイオリン | in
shirabe-3a | .57 .80 | .40 .36 | 窓の光と、バイオリン | in
shirabe-4a | .60 .55 | .30 .20 | 古い建物のならぶ、せまい通り
shirabe-4b | .50 .60 | .76 .20 | 通りの窓と戸口
shirabe-5a | .40 .88 | .50 .30 | 朝の広場に集まる人びと
shirabe-5b | .55 .85 | .45 .25 | 広場へ歩いてくる人びと
sky-dawna | .5 .5 | .5 .45 | 夜明けの空
sky-dawnb | .5 .5 | .5 .45 | 夜明けの空
sky-daya | .5 .5 | .5 .45 | 昼の空
sky-dayb | .5 .5 | .5 .45 | 昼の空
sky-greya | .5 .5 | .5 .45 | くもり空
sky-greyb | .5 .5 | .5 .45 | くもり空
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
  const [id, subject, perch, desc, where] = row.split('|').map((c) => c.trim());
  if (!id) continue;
  const [sx, sy] = num(subject), [px, py] = num(perch);
  // indoor: 部屋の中の絵。雨や雪の重ね層は使わない（室内に降って見えるため）
  PLATES.set(id, { id, subject: { x: sx, y: sy }, perch: { x: px, y: py }, desc, indoor: where === 'in', src: `img/plates/${id}.jpg` });
}

export const plateById = (id) => PLATES.get(id);

/** その場面で使える下絵 */
export function platesFor(railId, beatIdx) {
  const prefix = `${railId}-${beatIdx + 1}`;
  const list = [...PLATES.values()].filter((p) => p.id.startsWith(prefix));
  if (list.length) return list;
  const any = [...PLATES.values()].filter((p) => p.id.startsWith(`${railId}-`));
  if (any.length) return any;
  // まだ下絵のないレールは、空の絵で代える
  const sky = [...PLATES.values()].filter((p) => p.id.startsWith('sky-'));
  return sky.length ? sky : [...PLATES.values()].slice(0, 1);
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
