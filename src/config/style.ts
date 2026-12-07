// 画面风格：'ink' 墨水剪纸（默认） / 'classic' 原 Kenney 配色。用 ?style=classic 切换对比。

export type ArtStyle = 'ink' | 'classic';

function readStyle(): ArtStyle {
  if (typeof location === 'undefined') return 'ink';
  return new URLSearchParams(location.search).get('style') === 'classic' ? 'classic' : 'ink';
}

export const STYLE: ArtStyle = readStyle();
export const INK = STYLE === 'ink';

/** 墨水剪纸配色 */
export const INK_PALETTE = {
  /** 纸（背景 / 墙 / 地板） */
  paperBg: '#E6DCC6',
  wall: '#EFE6D3',
  floor: '#DDCFB3',
  trim: '#CDBD9C',
  /** 墨（描边 / 影子） */
  ink: '#211D29',
  shadow: '#1E1B26',
  /** 夜色纸 */
  nightBg: '#23212F',
  /** 唯一的点缀色：朱砂（印章红），只用于少量强调 */
  accent: '#B5523B',
} as const;
