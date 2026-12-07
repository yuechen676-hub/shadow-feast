// 画面风格（网址参数 ?style= 切换，用于对比）：
//   ink     墨水剪纸（纸色 + 墨线 + 平涂分层）
//   toon    卡通描边（明亮饱和配色 + 粗黑轮廓 + 平涂分层）
//   mv      纪念碑谷式平涂（粉彩配色 + 每个朝向一种纯色 + 渐变背景，无轮廓）
//   classic 原 Kenney 配色（写实材质）

export type ArtStyle = 'ink' | 'toon' | 'mv' | 'classic';

const STYLES: ArtStyle[] = ['ink', 'toon', 'mv', 'classic'];

function readStyle(): ArtStyle {
  if (typeof location === 'undefined') return 'ink';
  const q = new URLSearchParams(location.search).get('style') as ArtStyle | null;
  return q && STYLES.includes(q) ? q : 'ink';
}

export const STYLE: ArtStyle = readStyle();
export const INK = STYLE === 'ink';
/** 平涂分层明暗（MeshToonMaterial） */
export const TOON_SHADING = STYLE === 'ink' || STYLE === 'toon';
/** 反向外壳描边 */
export const OUTLINED = STYLE === 'ink' || STYLE === 'toon';
/** 每个面一种纯色（MeshLambertMaterial + flatShading） */
export const FLAT_FACES = STYLE === 'mv';
