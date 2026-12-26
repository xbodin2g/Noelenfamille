export type TextSizeKey = 'small' | 'normal' | 'large' | 'xlarge' | 'huge';
export type TextMode = 'subtitle' | 'scroll';

export interface TextCue {
  text: string;
  start: number;
  end: number | null;
}

export interface PageEffect {
  type: 'snow' | 'halo' | 'sparkles';
  enabled?: boolean;
  density?: number;
  speed?: number;
  size?: number;
  opacity?: number;
  count?: number;
  x?: number;
  y?: number;
  radius?: number;
  color?: string;
  pulse?: boolean;
}

export interface PageFx2 {
  type: 'stars' | 'dust' | 'bubbles' | 'shooting' | 'candle';
  enabled?: boolean;
  density?: number;
  speed?: number;
  size?: number;
  opacity?: number;
  intensity?: number;
  count?: number;
  frequency?: number;
  x?: number;
  y?: number;
  zone?: number;
  color?: string;
}

export interface BookPage {
  id: string;
  image: string;
  audio: string | null;
  name: string;
  textCues: TextCue[];
  chapterTitle: string;
  effects: PageEffect[];
  fx2: PageFx2[];
}

export interface BookData {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pages: BookPage[];
  globalAudio: string | null;
  chapterMarks: number[] | null;
  textCues: TextCue[];
}

export interface PlayerSettings {
  syncTextEnabled: boolean;
  textMode: TextMode;
  textSize: TextSizeKey;
  fxEnabled: boolean;
  autoAdvance: boolean;
}
