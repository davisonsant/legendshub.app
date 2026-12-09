export interface ThemePreset {
  id: 'padrao' | 'roxo' | 'rosa' | 'verde_oliva' | 'amarelo' | 'cinza';
  name: string;
  description: string;
  lightPrimary: string;
  darkPrimary: string;
  gradient: string;
  previewColors: [string, string, string]; // Primary, Secondary, Accent
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'padrao',
    name: 'Padrão',
    description: 'Azul Elétrico clássico original do GamingHub',
    lightPrimary: '#0058be',
    darkPrimary: '#4d8eff',
    gradient: 'from-blue-600 to-indigo-600',
    previewColors: ['#0058be', '#2170e4', '#4edea3']
  },
  {
    id: 'roxo',
    name: 'Roxo',
    description: 'Violeta e magenta neon para uma estética futurista',
    lightPrimary: '#7c3aed',
    darkPrimary: '#a855f7',
    gradient: 'from-purple-600 to-fuchsia-600',
    previewColors: ['#8b5cf6', '#a855f7', '#ec4899']
  },
  {
    id: 'rosa',
    name: 'Rosa',
    description: 'Rosa vibrante estilo magenta neon',
    lightPrimary: '#db2777',
    darkPrimary: '#f472b6',
    gradient: 'from-pink-600 to-rose-600',
    previewColors: ['#f43f5e', '#ec4899', '#f472b6']
  },
  {
    id: 'verde_oliva',
    name: 'Verde Oliva',
    description: 'Tons naturais de oliva e lima vibrante',
    lightPrimary: '#4d7c0f',
    darkPrimary: '#84cc16',
    gradient: 'from-lime-600 to-emerald-700',
    previewColors: ['#65a30d', '#84cc16', '#ca8a04']
  },
  {
    id: 'amarelo',
    name: 'Amarelo',
    description: 'Âmbar e dourado quente de alto contraste',
    lightPrimary: '#d97706',
    darkPrimary: '#fbbf24',
    gradient: 'from-amber-500 to-yellow-500',
    previewColors: ['#d97706', '#fbbf24', '#ea580c']
  },
  {
    id: 'cinza',
    name: 'Cinza',
    description: 'Grafite e ardósia minimalista com foco visual limpo',
    lightPrimary: '#475569',
    darkPrimary: '#94a3b8',
    gradient: 'from-slate-600 to-zinc-700',
    previewColors: ['#475569', '#94a3b8', '#64748b']
  }
];

export function applyColorThemeToDOM(colorThemeId: string = 'padrao') {
  const root = document.documentElement;
  root.setAttribute('data-color-theme', colorThemeId);
}
