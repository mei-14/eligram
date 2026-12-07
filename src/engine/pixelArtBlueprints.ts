export type BlueprintCategory = 'fruit_food' | 'character' | 'object' | 'nature';
export type SceneBackdrop = 'sky' | 'sea' | 'meadow' | 'cozy' | 'dungeon';

export interface PixelArtColorway {
  /** [bgHex, primaryHex ('1'), secondaryHex ('2'), accentHex ('3')] */
  palette: [string, string, string, string];
  variantPrefix?: string;
}

export interface PixelBlueprint {
  id: string;
  title: string;
  category: BlueprintCategory;
  size: 5 | 6 | 8 | 10 | 12;
  /**
   * Rows of length `size` using characters:
   * '.' = empty (0)
   * '1' = primary fill (palette[1])
   * '2' = secondary fill (palette[2])
   * '3' = detail/highlight fill (palette[3])
   */
  rows: string[];
  backdrop: SceneBackdrop;
  canFlipX?: boolean;
  colorways: PixelArtColorway[];
}

export interface SingleIslandBlueprint {
  id: string;
  title: string;
  category: BlueprintCategory;
  size: 5 | 6 | 8 | 10 | 11 | 12;
  /** Strictly 1 orthogonal connected component and zero 2x2 solid blocks */
  rows: string[];
  canFlipX?: boolean;
  colorways: PixelArtColorway[];
}

// ============================================================================
// 1. NATIVE 5x5 & 6x6 COMPACT PIXEL ART (Gentle T1 / Small Dual & Fog Grids)
// ============================================================================
export const COMPACT_TINY_BLUEPRINTS: PixelBlueprint[] = [
  // --- 5x5 ---
  {
    id: 'tiny_cherry',
    title: 'Sweet Cherry',
    category: 'fruit_food',
    size: 5,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '..22.',
      '.2..2',
      '.11.1',
      '11311',
      '.11..',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#E11D48', '#15803D', '#FDA4AF'] },
      { palette: ['#0F172A', '#FB7185', '#4ADE80', '#FFE4E6'] },
    ],
  },
  {
    id: 'tiny_apple',
    title: 'Orchard Apple',
    category: 'fruit_food',
    size: 5,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '..22.',
      '.1111',
      '13111',
      '11111',
      '.1.1.',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#DC2626', '#16A34A', '#FCA5A5'] },
      { palette: ['#F7FEE7', '#65A30D', '#15803D', '#D9F99D'], variantPrefix: 'Crisp' },
    ],
  },
  {
    id: 'tiny_ghost',
    title: 'Pocket Ghost',
    category: 'character',
    size: 5,
    backdrop: 'dungeon',
    canFlipX: true,
    rows: [
      '.111.',
      '13131',
      '11111',
      '11211',
      '1.1.1',
    ],
    colorways: [
      { palette: ['#1E1B4B', '#F8FAFC', '#F472B6', '#38BDF8'] },
      { palette: ['#FAF5FF', '#7C3AED', '#F43F5E', '#FEF08A'] },
    ],
  },
  {
    id: 'tiny_cat',
    title: 'Little Kitty',
    category: 'character',
    size: 5,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '1...1',
      '11111',
      '13131',
      '12321',
      '.111.',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#EA580C', '#FED7AA', '#1E293B'] },
      { palette: ['#F8FAFC', '#334155', '#E2E8F0', '#10B981'] },
    ],
  },
  {
    id: 'tiny_crown',
    title: 'Golden Crown',
    category: 'object',
    size: 5,
    backdrop: 'dungeon',
    canFlipX: false,
    rows: [
      '1.1.1',
      '11111',
      '13231',
      '11111',
      '22222',
    ],
    colorways: [
      { palette: ['#18181B', '#FACC15', '#B45309', '#EF4444'] },
      { palette: ['#FAF8F5', '#D97706', '#78350F', '#0284C7'] },
    ],
  },
  {
    id: 'tiny_mug',
    title: 'Warm Cocoa',
    category: 'fruit_food',
    size: 5,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '.3.3.',
      '1111.',
      '12212',
      '11112',
      '1111.',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#0D9488', '#5EEAD4', '#94A3B8'] },
      { palette: ['#FFF7ED', '#C2410C', '#FDBA74', '#A8A29E'] },
    ],
  },
  {
    id: 'tiny_boat',
    title: 'Harbor Dinghy',
    category: 'object',
    size: 5,
    backdrop: 'sea',
    canFlipX: true,
    rows: [
      '..2..',
      '.22..',
      '2222.',
      '11111',
      '.333.',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#9A3412', '#F43F5E', '#0284C7'] },
      { palette: ['#0C4A6E', '#FBBF24', '#F8FAFC', '#38BDF8'] },
    ],
  },
  {
    id: 'tiny_mushroom',
    title: 'Red Toadstool',
    category: 'nature',
    size: 5,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '.111.',
      '13113',
      '11111',
      '.222.',
      '.222.',
    ],
    colorways: [
      { palette: ['#F0FDF4', '#DC2626', '#FDE68A', '#FFFFFF'] },
      { palette: ['#1E1B4B', '#8B5CF6', '#DDD6FE', '#FEF08A'] },
    ],
  },

  // --- 6x6 ---
  {
    id: 's6_strawberry',
    title: 'Garden Strawberry',
    category: 'fruit_food',
    size: 6,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '.2.22.',
      '222222',
      '113111',
      '131131',
      '.1131.',
      '..11..',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#E11D48', '#16A34A', '#FACC15'] },
      { palette: ['#FFF1F2', '#BE123C', '#15803D', '#FDE047'] },
    ],
  },
  {
    id: 's6_duck',
    title: 'Pond Duckling',
    category: 'character',
    size: 6,
    backdrop: 'sea',
    canFlipX: true,
    rows: [
      '.11...',
      '2131..',
      '.111.1',
      '.12211',
      '.1111.',
      '333333',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#FACC15', '#EA580C', '#0284C7'] },
      { palette: ['#F0F9FF', '#FDE047', '#F97316', '#0EA5E9'] },
    ],
  },
  {
    id: 's6_slime',
    title: 'Dewdrop Slime',
    category: 'character',
    size: 6,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '..11..',
      '.1311.',
      '131111',
      '121121',
      '112211',
      '.1111.',
    ],
    colorways: [
      { palette: ['#F0F9FF', '#0284C7', '#0F172A', '#BAE6FD'] },
      { palette: ['#ECFDF5', '#10B981', '#064E3B', '#A7F3D0'], variantPrefix: 'Emerald' },
    ],
  },
  {
    id: 's6_potion',
    title: 'Healing Flask',
    category: 'object',
    size: 6,
    backdrop: 'dungeon',
    canFlipX: true,
    rows: [
      '..22..',
      '.3223.',
      '..33..',
      '.1111.',
      '113111',
      '.1111.',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#E11D48', '#92400E', '#CBD5E1'] },
      { palette: ['#0F172A', '#38BDF8', '#D97706', '#E2E8F0'], variantPrefix: 'Mana' },
    ],
  },
  {
    id: 's6_house',
    title: 'Brick Cottage',
    category: 'object',
    size: 6,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '..11.3',
      '.11113',
      '111111',
      '.2322.',
      '.2232.',
      '.2232.',
    ],
    colorways: [
      { palette: ['#F8FAFC', '#DC2626', '#FEF3C7', '#78350F'] },
      { palette: ['#F0FDF4', '#0284C7', '#F1F5F9', '#B45309'] },
    ],
  },
  {
    id: 's6_icecream',
    title: 'Gelato Cone',
    category: 'fruit_food',
    size: 6,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '..33..',
      '.1111.',
      '113111',
      '222222',
      '.2222.',
      '..22..',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#F472B6', '#D97706', '#E11D48'] },
      { palette: ['#F0FDFA', '#2DD4BF', '#B45309', '#78350F'], variantPrefix: 'Mint' },
    ],
  },
  {
    id: 's6_key',
    title: 'Brass Key',
    category: 'object',
    size: 6,
    backdrop: 'dungeon',
    canFlipX: true,
    rows: [
      '.111..',
      '13.31.',
      '.111..',
      '..1...',
      '..122.',
      '..12..',
    ],
    colorways: [
      { palette: ['#18181B', '#FACC15', '#F59E0B', '#FEF08A'] },
      { palette: ['#FAF8F5', '#D97706', '#92400E', '#FDE68A'] },
    ],
  },
  {
    id: 's6_tulip',
    title: 'Spring Tulip',
    category: 'nature',
    size: 6,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '1.11.1',
      '113111',
      '.1111.',
      '..22..',
      '2.22.2',
      '.2222.',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#E11D48', '#16A34A', '#FDA4AF'] },
      { palette: ['#FAF5FF', '#9333EA', '#15803D', '#E9D5FF'] },
    ],
  },
  {
    id: 's6_fish',
    title: 'Coral Fish',
    category: 'character',
    size: 6,
    backdrop: 'sea',
    canFlipX: true,
    rows: [
      '..22..',
      '.11112',
      '131212',
      '111212',
      '.11112',
      '..22..',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#F97316', '#FACC15', '#0F172A'] },
      { palette: ['#0C4A6E', '#38BDF8', '#F472B6', '#F8FAFC'] },
    ],
  },
  {
    id: 's6_gift',
    title: 'Ribbon Gift',
    category: 'object',
    size: 6,
    backdrop: 'cozy',
    canFlipX: false,
    rows: [
      '.22.22',
      '..222.',
      '112211',
      '223322',
      '112211',
      '112211',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#0D9488', '#E11D48', '#FACC15'] },
      { palette: ['#FAF5FF', '#7C3AED', '#F59E0B', '#FEF08A'] },
    ],
  },
];

// ============================================================================
// 2. NATIVE 8x8 PIXEL ART (Clever T2 / Tricky T3 / Medium Hex, Torus, Dual)
// ============================================================================
export const MEDIUM_8_BLUEPRINTS: PixelBlueprint[] = [
  {
    id: 'm8_cherries',
    title: 'Twin Cherries',
    category: 'fruit_food',
    size: 8,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '....222.',
      '...2..22',
      '..2..2..',
      '.2..2...',
      '111.111.',
      '13111311',
      '111.1111',
      '.....11.',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#E11D48', '#15803D', '#FECDD3'] },
      { palette: ['#0F172A', '#FB7185', '#4ADE80', '#FFF1F2'] },
    ],
  },
  {
    id: 'm8_apple',
    title: 'Honeycrisp Apple',
    category: 'fruit_food',
    size: 8,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '....222.',
      '...3.22.',
      '.111311.',
      '11311111',
      '13111111',
      '11111111',
      '.111111.',
      '..11.11.',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#DC2626', '#16A34A', '#78350F'] },
      { palette: ['#F7FEE7', '#65A30D', '#15803D', '#713F12'], variantPrefix: 'Green' },
    ],
  },
  {
    id: 'm8_watermelon',
    title: 'Watermelon Slice',
    category: 'fruit_food',
    size: 8,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '...11...',
      '..1111..',
      '.113111.',
      '.131131.',
      '11113111',
      '33333333',
      '22222222',
      '.222222.',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#E11D48', '#15803D', '#1E293B'] },
      { palette: ['#FEFCE8', '#F43F5E', '#16A34A', '#334155'] },
    ],
  },
  {
    id: 'm8_banana',
    title: 'Golden Banana',
    category: 'fruit_food',
    size: 8,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '.....22.',
      '....112.',
      '....131.',
      '...1131.',
      '..1131..',
      '.1111...',
      '2111....',
      '.22.....',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#FACC15', '#78350F', '#FEF08A'] },
      { palette: ['#18181B', '#FDE047', '#A16207', '#FEF9C3'] },
    ],
  },
  {
    id: 'm8_pear',
    title: 'Bartlett Pear',
    category: 'fruit_food',
    size: 8,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '....322.',
      '...3.2..',
      '..111...',
      '..1311..',
      '.113111.',
      '1111111.',
      '1111111.',
      '.11111..',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#84CC16', '#15803D', '#78350F'] },
      { palette: ['#FFFBEB', '#EAB308', '#16A34A', '#713F12'], variantPrefix: 'Golden' },
    ],
  },
  {
    id: 'm8_cupcake',
    title: 'Berry Cupcake',
    category: 'fruit_food',
    size: 8,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '...33...',
      '..1111..',
      '.113111.',
      '11111311',
      '.232323.',
      '.232323.',
      '..2323..',
      '..2222..',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#F472B6', '#0D9488', '#E11D48'] },
      { palette: ['#FAF5FF', '#A855F7', '#D97706', '#FACC15'] },
    ],
  },
  {
    id: 'm8_onigiri',
    title: 'Onigiri Snack',
    category: 'fruit_food',
    size: 8,
    backdrop: 'cozy',
    canFlipX: false,
    rows: [
      '...11...',
      '..1111..',
      '.113311.',
      '.111111.',
      '11222211',
      '11222211',
      '11222211',
      '.122221.',
    ],
    colorways: [
      { palette: ['#FEF3C7', '#F8FAFC', '#1E293B', '#EF4444'] },
      { palette: ['#ECFDF5', '#FFFFFF', '#064E3B', '#F97316'] },
    ],
  },
  {
    id: 'm8_coffee',
    title: 'Morning Latte',
    category: 'fruit_food',
    size: 8,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '..3..3..',
      '.3..3...',
      '111111..',
      '12222133',
      '113311.3',
      '11111133',
      '.11111..',
      '2222222.',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#0D9488', '#99F6E4', '#94A3B8'] },
      { palette: ['#FFF7ED', '#C2410C', '#FED7AA', '#78716C'] },
    ],
  },
  {
    id: 'm8_cat',
    title: 'Tabby Cat',
    category: 'character',
    size: 8,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '11...11.',
      '1211121.',
      '1311131.',
      '11232111',
      '.11111.1',
      '.12211.1',
      '.1221111',
      '.11.11..',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#EA580C', '#FFEDD5', '#1E293B'] },
      { palette: ['#F8FAFC', '#334155', '#F1F5F9', '#10B981'], variantPrefix: 'Tuxedo' },
    ],
  },
  {
    id: 'm8_frog',
    title: 'Lilypad Frog',
    category: 'character',
    size: 8,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '.11..11.',
      '13211321',
      '11111111',
      '12222221',
      '.122221.',
      '11222211',
      '1.1111.1',
      '11....11',
    ],
    colorways: [
      { palette: ['#F0FDF4', '#16A34A', '#DCFCE7', '#0F172A'] },
      { palette: ['#ECFEFF', '#0D9488', '#CCFBF1', '#1E293B'] },
    ],
  },
  {
    id: 'm8_bee',
    title: 'Honeybee',
    category: 'character',
    size: 8,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '..33.33.',
      '.333333.',
      '..12121.',
      '21212131',
      '21212121',
      '..12121.',
      '...2.2..',
      '........',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#FACC15', '#1E293B', '#BAE6FD'] },
      { palette: ['#F0FDF4', '#F59E0B', '#18181B', '#E0F2FE'] },
    ],
  },
  {
    id: 'm8_chick',
    title: 'Spring Chick',
    category: 'character',
    size: 8,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '..1111..',
      '.111111.',
      '.131111.',
      '2211111.',
      '.1133111',
      '.113311.',
      '..1111..',
      '..2..2..',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#FACC15', '#EA580C', '#1E293B'] },
      { palette: ['#F0F9FF', '#FDE047', '#F97316', '#0F172A'] },
    ],
  },
  {
    id: 'm8_ghost',
    title: 'Lantern Ghost',
    category: 'character',
    size: 8,
    backdrop: 'dungeon',
    canFlipX: true,
    rows: [
      '..1111..',
      '.111111.',
      '11311311',
      '12111121',
      '11133111',
      '11111111',
      '11.11.11',
      '1..11..1',
    ],
    colorways: [
      { palette: ['#1E1B4B', '#F8FAFC', '#F472B6', '#0F172A'] },
      { palette: ['#FAF5FF', '#8B5CF6', '#FB7185', '#FEF08A'] },
    ],
  },
  {
    id: 'm8_invader',
    title: 'Arcade Critter',
    category: 'character',
    size: 8,
    backdrop: 'sky',
    canFlipX: false,
    rows: [
      '.2....2.',
      '..2..2..',
      '.111111.',
      '11311311',
      '11111111',
      '1.1111.1',
      '1.1..1.1',
      '..2..2..',
    ],
    colorways: [
      { palette: ['#090D16', '#2DD4BF', '#F472B6', '#FEF08A'] },
      { palette: ['#FAF8F5', '#7C3AED', '#EC4899', '#FACC15'] },
    ],
  },
  {
    id: 'm8_ladybug',
    title: 'Garden Ladybug',
    category: 'character',
    size: 8,
    backdrop: 'meadow',
    canFlipX: false,
    rows: [
      '..2..2..',
      '..2222..',
      '.232232.',
      '11122111',
      '12122121',
      '11122111',
      '12122121',
      '.111111.',
    ],
    colorways: [
      { palette: ['#F0FDF4', '#DC2626', '#1E293B', '#F8FAFC'] },
      { palette: ['#FFFBEB', '#EA580C', '#18181B', '#FEF08A'] },
    ],
  },
  {
    id: 'm8_sailboat',
    title: 'Harbor Sailboat',
    category: 'object',
    size: 8,
    backdrop: 'sea',
    canFlipX: true,
    rows: [
      '....2...',
      '...22...',
      '..222.2.',
      '.2222.22',
      '22222.22',
      '11111111',
      '.111111.',
      '33.33.33',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#9A3412', '#F43F5E', '#0284C7'] },
      { palette: ['#0C4A6E', '#F59E0B', '#F8FAFC', '#38BDF8'] },
    ],
  },
  {
    id: 'm8_crown',
    title: 'Jeweled Crown',
    category: 'object',
    size: 8,
    backdrop: 'dungeon',
    canFlipX: false,
    rows: [
      '3..3..3.',
      '1..1..1.',
      '11.11.11',
      '11111111',
      '12131211',
      '11111111',
      '22222222',
      '.111111.',
    ],
    colorways: [
      { palette: ['#18181B', '#FACC15', '#B45309', '#EF4444'] },
      { palette: ['#FAF8F5', '#D97706', '#78350F', '#0D9488'] },
    ],
  },
  {
    id: 'm8_diamond',
    title: 'Cut Diamond',
    category: 'object',
    size: 8,
    backdrop: 'dungeon',
    canFlipX: false,
    rows: [
      '.222222.',
      '23322112',
      '11331111',
      '.113111.',
      '..1111..',
      '..1211..',
      '...11...',
      '...2....',
    ],
    colorways: [
      { palette: ['#0F172A', '#38BDF8', '#0284C7', '#E0F2FE'] },
      { palette: ['#FAF5FF', '#EC4899', '#BE185D', '#FCE7F3'], variantPrefix: 'Ruby' },
    ],
  },
  {
    id: 'm8_lightbulb',
    title: 'Bright Idea',
    category: 'object',
    size: 8,
    backdrop: 'cozy',
    canFlipX: false,
    rows: [
      '..1111..',
      '.133111.',
      '13133111',
      '11133111',
      '.113311.',
      '..1111..',
      '..2222..',
      '...22...',
    ],
    colorways: [
      { palette: ['#1E293B', '#FACC15', '#94A3B8', '#FEF9C3'] },
      { palette: ['#FAF8F5', '#F59E0B', '#475569', '#FEF08A'] },
    ],
  },
  {
    id: 'm8_trophy',
    title: 'Champion Cup',
    category: 'object',
    size: 8,
    backdrop: 'cozy',
    canFlipX: false,
    rows: [
      '.111111.',
      '21311112',
      '21311112',
      '.211112.',
      '..1111..',
      '...11...',
      '..2222..',
      '.222222.',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#F59E0B', '#B45309', '#FEF08A'] },
      { palette: ['#0F172A', '#FACC15', '#D97706', '#FEF9C3'] },
    ],
  },
  {
    id: 'm8_music',
    title: 'Melody Notes',
    category: 'object',
    size: 8,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '..222222',
      '..222222',
      '..1....1',
      '..1....1',
      '..1..111',
      '111.1311',
      '131..11.',
      '.11.....',
    ],
    colorways: [
      { palette: ['#FAF5FF', '#7C3AED', '#EC4899', '#DDD6FE'] },
      { palette: ['#0F172A', '#38BDF8', '#F472B6', '#E0F2FE'] },
    ],
  },
  {
    id: 'm8_pinetree',
    title: 'Starry Evergreen',
    category: 'nature',
    size: 8,
    backdrop: 'meadow',
    canFlipX: false,
    rows: [
      '...33...',
      '..1111..',
      '.113111.',
      '..1111..',
      '.131131.',
      '11111111',
      '...22...',
      '..2222..',
    ],
    colorways: [
      { palette: ['#F0FDF4', '#15803D', '#78350F', '#FACC15'] },
      { palette: ['#0F172A', '#16A34A', '#92400E', '#FDE047'] },
    ],
  },
  {
    id: 'm8_acorn',
    title: 'Oak Acorn',
    category: 'nature',
    size: 8,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '....22..',
      '...22...',
      '.222222.',
      '23232322',
      '.111111.',
      '.131111.',
      '..1111..',
      '...11...',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#D97706', '#78350F', '#FDE68A'] },
      { palette: ['#FAF8F5', '#B45309', '#451A03', '#FCD34D'] },
    ],
  },
];

// ============================================================================
// 3. NATIVE 10x10 & 12x12 DETAILED PIXEL ART (Tricky T3 / Expert T4 / Grandmaster T5)
// ============================================================================
export const DETAILED_BLUEPRINTS: PixelBlueprint[] = [
  // --- Fruits, Treats & Food ---
  {
    id: 'd10_pineapple',
    title: 'Golden Pineapple',
    category: 'fruit_food',
    size: 10,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '..2..2..2.',
      '...22222..',
      '..2222222.',
      '...22222..',
      '..1131311.',
      '.131131131',
      '.113113111',
      '.131131131',
      '..1131311.',
      '...11111..',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#F59E0B', '#15803D', '#92400E'] },
      { palette: ['#0F172A', '#FACC15', '#22C55E', '#B45309'] },
    ],
  },
  {
    id: 'd10_grapes',
    title: 'Vineyard Grapes',
    category: 'fruit_food',
    size: 10,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '....3322..',
      '...3..222.',
      '..11.11.2.',
      '.13113111.',
      '.11111311.',
      '..131111..',
      '..111311..',
      '...1311...',
      '...1111...',
      '....11....',
    ],
    colorways: [
      { palette: ['#FAF5FF', '#7C3AED', '#16A34A', '#78350F'] },
      { palette: ['#FFF1F2', '#BE123C', '#15803D', '#713F12'], variantPrefix: 'Ruby' },
    ],
  },
  {
    id: 'd10_pizza',
    title: 'Pizza Slice',
    category: 'fruit_food',
    size: 10,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '.2222222..',
      '222222222.',
      '.113311122',
      '.113311112',
      '..1111331.',
      '..1331331.',
      '...11111..',
      '...1131...',
      '....11....',
      '....1.....',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#FACC15', '#B45309', '#DC2626'] },
      { palette: ['#18181B', '#FDE047', '#D97706', '#E11D48'] },
    ],
  },
  {
    id: 'd10_shortcake',
    title: 'Berry Shortcake',
    category: 'fruit_food',
    size: 10,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '....33....',
      '...3333...',
      '..222222..',
      '.22233222.',
      '1111111111',
      '1111111111',
      '2222222222',
      '1111111111',
      '1111111111',
      '.33333333.',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#FDE68A', '#F9A8D4', '#E11D48'] },
      { palette: ['#FAF5FF', '#92400E', '#F8FAFC', '#F43F5E'], variantPrefix: 'Chocolate' },
    ],
  },
  {
    id: 'd10_teapot',
    title: 'Porcelain Teapot',
    category: 'fruit_food',
    size: 10,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '....33....',
      '...2222...',
      '2..1111...',
      '2211331122',
      '.2131131.2',
      '..113311.2',
      '..11111122',
      '...1111...',
      '..222222..',
      '..........',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#0D9488', '#0F766E', '#99F6E4'] },
      { palette: ['#FFF1F2', '#E11D48', '#9F1239', '#FECDD3'] },
    ],
  },
  {
    id: 'd10_boba',
    title: 'Boba Milk Tea',
    category: 'fruit_food',
    size: 10,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '.....22...',
      '.....2....',
      '.22222222.',
      '..111111..',
      '..131111..',
      '..111131..',
      '..131311..',
      '..313131..',
      '...3133...',
      '...2222...',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#FDBA74', '#0D9488', '#292524'] },
      { palette: ['#FAF5FF', '#D8B4FE', '#EC4899', '#1E1B4B'], variantPrefix: 'Taro' },
    ],
  },
  {
    id: 'd12_ramen',
    title: 'Steaming Ramen',
    category: 'fruit_food',
    size: 12,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '...3..3..222',
      '..3..3.222..',
      '.....222....',
      '.333223333..',
      '.3323332233.',
      '111111111111',
      '121212121211',
      '.1111111111.',
      '..11111111..',
      '...111111...',
      '....2222....',
      '...222222...',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#DC2626', '#92400E', '#FACC15'] },
      { palette: ['#0F172A', '#0284C7', '#F59E0B', '#FDE047'] },
    ],
  },

  // --- Cute Pixel Characters & Creatures ---
  {
    id: 'd10_penguin',
    title: 'Tuxedo Penguin',
    category: 'character',
    size: 10,
    backdrop: 'sea',
    canFlipX: true,
    rows: [
      '...1111...',
      '..111111..',
      '..121121..',
      '..113311..',
      '.11222211.',
      '1112222111',
      '1.122221.1',
      '..122221..',
      '..111111..',
      '..33..33..',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#1E293B', '#F8FAFC', '#F97316'] },
      { palette: ['#EFF6FF', '#312E81', '#FFFFFF', '#F59E0B'] },
    ],
  },
  {
    id: 'd10_owl',
    title: 'Woodland Owl',
    category: 'character',
    size: 10,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '.11....11.',
      '.11111111.',
      '.12211221.',
      '.12311321.',
      '.11133111.',
      '1121221211',
      '1122112211',
      '.11222211.',
      '..111111..',
      '3333333333',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#78350F', '#FDE68A', '#EA580C'] },
      { palette: ['#0F172A', '#6366F1', '#E0E7FF', '#FACC15'], variantPrefix: 'Starry' },
    ],
  },
  {
    id: 'd10_bunny',
    title: 'Meadow Bunny',
    category: 'character',
    size: 10,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '..11..11..',
      '..12..21..',
      '..12..21..',
      '..111111..',
      '.11311311.',
      '.11122111.',
      '..1111112.',
      '.112222122',
      '.11222211.',
      '..11..11..',
    ],
    colorways: [
      { palette: ['#F0FDF4', '#F8FAFC', '#F472B6', '#1E293B'] },
      { palette: ['#FFFBEB', '#D6D3D1', '#FB7185', '#0F172A'] },
    ],
  },
  {
    id: 'd10_puppy',
    title: 'Floppy-Ear Pup',
    category: 'character',
    size: 10,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '.22111122.',
      '2211111122',
      '2213113122',
      '.21122112.',
      '..333333..',
      '..112211.1',
      '.111221111',
      '.11122111.',
      '.11....11.',
      '.22....22.',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#D97706', '#78350F', '#EF4444'] },
      { palette: ['#F0F9FF', '#F59E0B', '#92400E', '#0D9488'] },
    ],
  },
  {
    id: 'd10_fox',
    title: 'Autumn Fox',
    category: 'character',
    size: 10,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '11....11..',
      '121..121..',
      '11111111..',
      '13111131..',
      '.223322.22',
      '..1221..12',
      '.112211111',
      '.11111111.',
      '.11..11...',
      '.33..33...',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#EA580C', '#FFF7ED', '#1E293B'] },
      { palette: ['#0F172A', '#F97316', '#F8FAFC', '#334155'] },
    ],
  },
  {
    id: 'd10_bear',
    title: 'Teddy Bear',
    category: 'character',
    size: 10,
    backdrop: 'cozy',
    canFlipX: false,
    rows: [
      '.11....11.',
      '1221111221',
      '.11111111.',
      '.13111131.',
      '.11233211.',
      '..112211..',
      '.11222211.',
      '1112222111',
      '.11111111.',
      '.11....11.',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#92400E', '#FDE68A', '#1E293B'] },
      { palette: ['#FDF2F8', '#BE185D', '#FCE7F3', '#1E1B4B'], variantPrefix: 'Berry' },
    ],
  },
  {
    id: 'd10_whale',
    title: 'Spouting Whale',
    category: 'character',
    size: 10,
    backdrop: 'sea',
    canFlipX: true,
    rows: [
      '..33.33...',
      '...3.3....',
      '....3.....',
      '..111111..',
      '.1111111.1',
      '1131111111',
      '111111111.',
      '22222211..',
      '.22222....',
      '3.33.33.33',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#0284C7', '#E0F2FE', '#38BDF8'] },
      { palette: ['#0F172A', '#6366F1', '#E0E7FF', '#2DD4BF'] },
    ],
  },
  {
    id: 'd10_snail',
    title: 'Garden Snail',
    category: 'character',
    size: 10,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '.2.2......',
      '.2.2.1111.',
      '.222113311',
      '.22.131131',
      '.22.131311',
      '.222113311',
      '.22221111.',
      '222222222.',
      '.2222222..',
      '..........',
    ],
    colorways: [
      { palette: ['#F0FDF4', '#D97706', '#84CC16', '#FEF08A'] },
      { palette: ['#FAF5FF', '#EC4899', '#FDBA74', '#FCE7F3'] },
    ],
  },
  {
    id: 'd10_crab',
    title: 'Tidepool Crab',
    category: 'character',
    size: 10,
    backdrop: 'sea',
    canFlipX: false,
    rows: [
      '.11....11.',
      '11.1..1.11',
      '.11.33.11.',
      '..131131..',
      '.11111111.',
      '2.112211.2',
      '2211111122',
      '2..1111..2',
      '..2....2..',
      '..........',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#DC2626', '#991B1B', '#1E293B'] },
      { palette: ['#ECFEFF', '#EA580C', '#9A3412', '#0F172A'] },
    ],
  },
  {
    id: 'd10_butterfly',
    title: 'Monarch Butterfly',
    category: 'character',
    size: 10,
    backdrop: 'meadow',
    canFlipX: false,
    rows: [
      '...2..2...',
      '11..22..11',
      '1311221131',
      '1331221331',
      '.11122111.',
      '..112211..',
      '.13122131.',
      '.11122111.',
      '..11..11..',
      '..........',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#EA580C', '#1E293B', '#FACC15'] },
      { palette: ['#0F172A', '#38BDF8', '#F8FAFC', '#F472B6'], variantPrefix: 'Morpho' },
    ],
  },
  {
    id: 'd10_octopus',
    title: 'Reef Octopus',
    category: 'character',
    size: 10,
    backdrop: 'sea',
    canFlipX: true,
    rows: [
      '...1111...',
      '..113111..',
      '.11111111.',
      '.12311231.',
      '..111111..',
      '.11111111.',
      '11.1111.11',
      '1.11..11.1',
      '22.2..2.22',
      '..........',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#E11D48', '#FDA4AF', '#0F172A'] },
      { palette: ['#0F172A', '#A855F7', '#E9D5FF', '#FEF08A'] },
    ],
  },
  {
    id: 'd10_robot',
    title: 'Retro Robot',
    category: 'character',
    size: 10,
    backdrop: 'sky',
    canFlipX: false,
    rows: [
      '....33....',
      '....22....',
      '..111111..',
      '.21311312.',
      '..112211..',
      '...2222...',
      '.21133112.',
      '.21133112.',
      '..111111..',
      '..22..22..',
    ],
    colorways: [
      { palette: ['#F8FAFC', '#64748B', '#334155', '#38BDF8'] },
      { palette: ['#0F172A', '#94A3B8', '#475569', '#FACC15'] },
    ],
  },
  {
    id: 'd12_knight',
    title: 'Pixel Knight',
    category: 'character',
    size: 12,
    backdrop: 'dungeon',
    canFlipX: true,
    rows: [
      '....2222....',
      '...222......',
      '...111111...',
      '..11333311.3',
      '..11111111.3',
      '...112211..3',
      '.22112211133',
      '2321111111.2',
      '232111111..2',
      '.22.1111....',
      '....11.11...',
      '...22...22..',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#64748B', '#DC2626', '#FACC15'] },
      { palette: ['#0F172A', '#CBD5E1', '#2563EB', '#F59E0B'] },
    ],
  },
  {
    id: 'd12_wizard',
    title: 'Starry Wizard',
    category: 'character',
    size: 12,
    backdrop: 'dungeon',
    canFlipX: true,
    rows: [
      '......11....',
      '.....111....',
      '....1311....',
      '...111111.3.',
      '.1111331111.',
      '...223322.2.',
      '...232232.2.',
      '..112222112.',
      '..111221112.',
      '.1111111112.',
      '.111311311..',
      '..1111111...',
    ],
    colorways: [
      { palette: ['#0F172A', '#6D28D9', '#E2E8F0', '#FACC15'] },
      { palette: ['#FAF8F5', '#1D4ED8', '#CBD5E1', '#F59E0B'] },
    ],
  },
  {
    id: 'd12_astronaut',
    title: 'Space Explorer',
    category: 'character',
    size: 12,
    backdrop: 'sky',
    canFlipX: true,
    rows: [
      '...111111...',
      '..11222211..',
      '..12232221..',
      '..12222221..',
      '...111111...',
      '.2211331122.',
      '.2111331112.',
      '.21.1111.12.',
      '....1111....',
      '...11..11...',
      '...11..11...',
      '..222..222..',
    ],
    colorways: [
      { palette: ['#090D16', '#F8FAFC', '#0284C7', '#FACC15'] },
      { palette: ['#1E1B4B', '#E2E8F0', '#F97316', '#38BDF8'] },
    ],
  },

  // --- Tangible Objects, Gear & Vehicles ---
  {
    id: 'd10_sword',
    title: 'Heroic Blade',
    category: 'object',
    size: 10,
    backdrop: 'dungeon',
    canFlipX: true,
    rows: [
      '.......111',
      '......1311',
      '.....1311.',
      '....1311..',
      '..21311...',
      '..2211....',
      '.3222.....',
      '.23.22....',
      '32........',
      '3.........',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#94A3B8', '#D97706', '#E0F2FE'] },
      { palette: ['#0F172A', '#38BDF8', '#FACC15', '#FFFFFF'], variantPrefix: 'Crystal' },
    ],
  },
  {
    id: 'd10_shield',
    title: 'Royal Shield',
    category: 'object',
    size: 10,
    backdrop: 'dungeon',
    canFlipX: false,
    rows: [
      '.22222222.',
      '2111331112',
      '2111331112',
      '2133333312',
      '2133333312',
      '.21133112.',
      '.21133112.',
      '..213312..',
      '...2112...',
      '....22....',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#1D4ED8', '#94A3B8', '#FACC15'] },
      { palette: ['#18181B', '#DC2626', '#F59E0B', '#FEF08A'] },
    ],
  },
  {
    id: 'd10_chest',
    title: 'Treasure Chest',
    category: 'object',
    size: 10,
    backdrop: 'dungeon',
    canFlipX: false,
    rows: [
      '..........',
      '..222222..',
      '.21122112.',
      '2111221112',
      '2222332222',
      '2111331112',
      '2111221112',
      '2111221112',
      '2222222222',
      '..........',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#92400E', '#D97706', '#FEF08A'] },
      { palette: ['#0F172A', '#78350F', '#F59E0B', '#38BDF8'] },
    ],
  },
  {
    id: 'd10_camera',
    title: 'Vintage Camera',
    category: 'object',
    size: 10,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '..........',
      '..22..33..',
      '.11111111.',
      '1112222131',
      '1123322111',
      '1123222111',
      '1112222111',
      '1111111111',
      '.22222222.',
      '..........',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#334155', '#94A3B8', '#38BDF8'] },
      { palette: ['#FFFBEB', '#92400E', '#D6D3D1', '#F43F5E'] },
    ],
  },
  {
    id: 'd10_gamepad',
    title: 'Retro Gamepad',
    category: 'object',
    size: 10,
    backdrop: 'cozy',
    canFlipX: false,
    rows: [
      '....22....',
      '....2.....',
      '.11111111.',
      '1121111311',
      '1222113131',
      '1121111311',
      '1112222111',
      '111....111',
      '.11....11.',
      '..........',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#475569', '#0F172A', '#EF4444'] },
      { palette: ['#0F172A', '#6366F1', '#E0E7FF', '#FACC15'] },
    ],
  },
  {
    id: 'd10_guitar',
    title: 'Acoustic Guitar',
    category: 'object',
    size: 10,
    backdrop: 'cozy',
    canFlipX: true,
    rows: [
      '.......22.',
      '......222.',
      '......22..',
      '...1122...',
      '..11111...',
      '..113311..',
      '.1113311..',
      '11111111..',
      '1122111...',
      '.11111....',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#D97706', '#78350F', '#1E293B'] },
      { palette: ['#0F172A', '#E11D48', '#F8FAFC', '#FACC15'], variantPrefix: 'Stage' },
    ],
  },
  {
    id: 'd10_umbrella',
    title: 'Rainy Umbrella',
    category: 'object',
    size: 10,
    backdrop: 'sky',
    canFlipX: true,
    rows: [
      '....22....',
      '..111111..',
      '.11311311.',
      '1133113311',
      '1.1.22.1.1',
      '....22....',
      '....22....',
      '....22....',
      '..2.22....',
      '..222.....',
    ],
    colorways: [
      { palette: ['#EFF6FF', '#0284C7', '#78350F', '#BAE6FD'] },
      { palette: ['#FFF1F2', '#E11D48', '#334155', '#FECDD3'] },
    ],
  },
  {
    id: 'd10_lantern',
    title: 'Paper Lantern',
    category: 'object',
    size: 10,
    backdrop: 'dungeon',
    canFlipX: false,
    rows: [
      '....22....',
      '...2..2...',
      '..222222..',
      '.11133111.',
      '.11333311.',
      '.11333311.',
      '.11133111.',
      '..222222..',
      '....33....',
      '....3.....',
    ],
    colorways: [
      { palette: ['#0F172A', '#DC2626', '#475569', '#FACC15'] },
      { palette: ['#FAF8F5', '#EA580C', '#1E293B', '#FEF08A'] },
    ],
  },
  {
    id: 'd10_hourglass',
    title: 'Sand Hourglass',
    category: 'object',
    size: 10,
    backdrop: 'dungeon',
    canFlipX: false,
    rows: [
      '.22222222.',
      '..111111..',
      '..133331..',
      '...1331...',
      '....11....',
      '....13....',
      '...1311...',
      '..133311..',
      '..133331..',
      '.22222222.',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#0284C7', '#78350F', '#FACC15'] },
      { palette: ['#0F172A', '#38BDF8', '#D97706', '#FDE047'] },
    ],
  },
  {
    id: 'd10_anchor',
    title: 'Harbor Anchor',
    category: 'object',
    size: 10,
    backdrop: 'sea',
    canFlipX: false,
    rows: [
      '...2222...',
      '...2..2...',
      '...2222...',
      '..111111..',
      '....11....',
      '....11....',
      '11..11..11',
      '111.11.111',
      '.11111111.',
      '...1111...',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#334155', '#D97706', '#38BDF8'] },
      { palette: ['#0C4A6E', '#E2E8F0', '#FACC15', '#38BDF8'] },
    ],
  },
  {
    id: 'd12_castle',
    title: 'Hilltop Castle',
    category: 'object',
    size: 12,
    backdrop: 'meadow',
    canFlipX: false,
    rows: [
      '.3........3.',
      '.2..3..3..2.',
      '1.1.2..2.1.1',
      '111.1111.111',
      '131111111131',
      '111113311111',
      '111113311111',
      '131111111131',
      '111122221111',
      '111122221111',
      '111122221111',
      '222222222222',
    ],
    colorways: [
      { palette: ['#F0F9FF', '#64748B', '#78350F', '#EF4444'] },
      { palette: ['#0F172A', '#94A3B8', '#15803D', '#FACC15'] },
    ],
  },
  {
    id: 'd12_lighthouse',
    title: 'Coastal Beacon',
    category: 'object',
    size: 12,
    backdrop: 'sea',
    canFlipX: true,
    rows: [
      '....2222....',
      '...233332...',
      '..3.2332.3..',
      '....2222....',
      '....1111....',
      '...222222...',
      '...113311...',
      '...222222...',
      '..11111111..',
      '..22233222..',
      '.1111331111.',
      '333333333333',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#DC2626', '#F8FAFC', '#0284C7'] },
      { palette: ['#0C4A6E', '#EF4444', '#F1F5F9', '#FACC15'] },
    ],
  },
  {
    id: 'd12_rocket',
    title: 'Starship Rocket',
    category: 'object',
    size: 12,
    backdrop: 'sky',
    canFlipX: false,
    rows: [
      '.....22.....',
      '....2222....',
      '...111111...',
      '...113311...',
      '..11322311..',
      '..11133111..',
      '..11111111..',
      '.2111221112.',
      '221112211122',
      '22..2222..22',
      '....3333....',
      '.....33.....',
    ],
    colorways: [
      { palette: ['#090D16', '#F8FAFC', '#EF4444', '#FACC15'] },
      { palette: ['#FAF8F5', '#334155', '#0D9488', '#F97316'] },
    ],
  },
  {
    id: 'd12_handheld',
    title: 'Pocket Console',
    category: 'object',
    size: 12,
    backdrop: 'cozy',
    canFlipX: false,
    rows: [
      '..11111111..',
      '.1122222211.',
      '.1123333211.',
      '.1123333211.',
      '.1123333211.',
      '.1122222211.',
      '.1111111111.',
      '.1121111311.',
      '.1222113111.',
      '.1121111111.',
      '.111221111..',
      '..1111111...',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#CBD5E1', '#334155', '#84CC16'] },
      { palette: ['#0F172A', '#7C3AED', '#1E1B4B', '#2DD4BF'] },
    ],
  },

  // --- Nature & Seasons ---
  {
    id: 'd10_cactus',
    title: 'Saguaro Cactus',
    category: 'nature',
    size: 10,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '....33....',
      '....11..11',
      '.11.11..11',
      '.11.111111',
      '.1111111..',
      '...111....',
      '...111....',
      '..222222..',
      '..233332..',
      '...2222...',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#16A34A', '#C2410C', '#F43F5E'] },
      { palette: ['#FAF8F5', '#15803D', '#9A3412', '#FACC15'] },
    ],
  },
  {
    id: 'd10_sunflower',
    title: 'Bright Sunflower',
    category: 'nature',
    size: 10,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '...1111...',
      '.11333311.',
      '1133333311',
      '1333333331',
      '.11333311.',
      '...1111...',
      '....22..22',
      '..2222.22.',
      '...22222..',
      '....22....',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#FACC15', '#16A34A', '#78350F'] },
      { palette: ['#F0F9FF', '#F59E0B', '#15803D', '#451A03'] },
    ],
  },
  {
    id: 'd10_snowman',
    title: 'Cozy Snowman',
    category: 'nature',
    size: 10,
    backdrop: 'sky',
    canFlipX: true,
    rows: [
      '...2222...',
      '..222222..',
      '...1111...',
      '..121133..',
      '...1111...',
      '..333333..',
      '.11121311.',
      '1111211111',
      '1111211111',
      '.11111111.',
    ],
    colorways: [
      { palette: ['#1E293B', '#F8FAFC', '#0F172A', '#EF4444'] },
      { palette: ['#DBEAFE', '#FFFFFF', '#1E3A8A', '#F97316'] },
    ],
  },
  {
    id: 'd10_campfire',
    title: 'Evening Campfire',
    category: 'nature',
    size: 10,
    backdrop: 'meadow',
    canFlipX: true,
    rows: [
      '.....1....',
      '....111...',
      '...11311..',
      '..113311..',
      '..1333311.',
      '..113331..',
      '...1111...',
      '.222..222.',
      '..222222..',
      '.22....22.',
    ],
    colorways: [
      { palette: ['#0F172A', '#F97316', '#78350F', '#FACC15'] },
      { palette: ['#FAF8F5', '#EA580C', '#713F12', '#FDE047'] },
    ],
  },
  {
    id: 'd10_maple',
    title: 'Autumn Maple',
    category: 'nature',
    size: 10,
    backdrop: 'meadow',
    canFlipX: false,
    rows: [
      '....11....',
      '.1..11..1.',
      '111.11.111',
      '.11133111.',
      '1113333111',
      '.11133111.',
      '..113311..',
      '...1221...',
      '....22....',
      '....2.....',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#DC2626', '#78350F', '#F59E0B'] },
      { palette: ['#FAF8F5', '#EA580C', '#713F12', '#FACC15'] },
    ],
  },
];

// ============================================================================
// 4. DEDICATED SINGLE-ISLAND BLUEPRINTS (1 Connected Island, Zero 2x2 Blocks!)
// ============================================================================
export const SINGLE_ISLAND_BLUEPRINTS: SingleIslandBlueprint[] = [
  // --- 5x5 (Gentle T1) ---
  {
    id: 'isl5_cup',
    title: 'Porcelain Cup',
    category: 'object',
    size: 5,
    canFlipX: true,
    rows: [
      '11111',
      '1...1',
      '1.111',
      '1...1',
      '11111',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#0D9488', '#5EEAD4', '#FACC15'] },
      { palette: ['#FFF1F2', '#E11D48', '#FDA4AF', '#FDE047'] },
    ],
  },
  {
    id: 'isl5_arch',
    title: 'Garden Gate',
    category: 'object',
    size: 5,
    canFlipX: false,
    rows: [
      '11111',
      '..1..',
      '111.1',
      '1...1',
      '11111',
    ],
    colorways: [
      { palette: ['#F0FDF4', '#15803D', '#84CC16', '#FACC15'] },
      { palette: ['#FAF8F5', '#78350F', '#D97706', '#38BDF8'] },
    ],
  },
  {
    id: 'isl5_snake',
    title: 'Garden Serpent',
    category: 'character',
    size: 5,
    canFlipX: true,
    rows: [
      '11111',
      '....1',
      '11111',
      '1....',
      '11111',
    ],
    colorways: [
      { palette: ['#ECFDF5', '#10B981', '#059669', '#FACC15'] },
      { palette: ['#FFFBEB', '#D97706', '#B45309', '#EF4444'] },
    ],
  },
  {
    id: 'isl5_tiara',
    title: 'Royal Tiara',
    category: 'object',
    size: 5,
    canFlipX: false,
    rows: [
      '1.2.1',
      '1.2.1',
      '11111',
      '1...1',
      '11111',
    ],
    colorways: [
      { palette: ['#18181B', '#FACC15', '#EF4444', '#FEF08A'] },
      { palette: ['#FAF8F5', '#D97706', '#0D9488', '#FDE68A'] },
    ],
  },
  {
    id: 'isl5_saguaro',
    title: 'Mini Cactus',
    category: 'nature',
    size: 5,
    canFlipX: true,
    rows: [
      '..1..',
      '1.1.1',
      '11111',
      '..1..',
      '.222.',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#16A34A', '#C2410C', '#F43F5E'] },
      { palette: ['#FAF8F5', '#15803D', '#92400E', '#FACC15'] },
    ],
  },
  {
    id: 'isl5_pocketkey',
    title: 'Pocket Key',
    category: 'object',
    size: 5,
    canFlipX: true,
    rows: [
      '.111.',
      '.1.1.',
      '.111.',
      '..1..',
      '..122',
    ],
    colorways: [
      { palette: ['#1E293B', '#FACC15', '#F59E0B', '#FEF9C3'] },
      { palette: ['#FAF8F5', '#B45309', '#D97706', '#FDE68A'] },
    ],
  },

  // --- 6x6 (Clever T2) ---
  {
    id: 'isl6_cactus',
    title: 'Desert Cactus',
    category: 'nature',
    size: 6,
    canFlipX: true,
    rows: [
      '..1..1',
      '1.1..1',
      '1.1111',
      '111...',
      '..1...',
      '22222.',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#16A34A', '#C2410C', '#F43F5E'] },
      { palette: ['#FAF8F5', '#15803D', '#92400E', '#FACC15'] },
    ],
  },
  {
    id: 'isl6_key',
    title: 'Skeleton Key',
    category: 'object',
    size: 6,
    canFlipX: true,
    rows: [
      '11111.',
      '1...1.',
      '11111.',
      '..1...',
      '..122.',
      '..1.2.',
    ],
    colorways: [
      { palette: ['#18181B', '#FACC15', '#F59E0B', '#FEF08A'] },
      { palette: ['#FAF8F5', '#D97706', '#92400E', '#FDE68A'] },
    ],
  },
  {
    id: 'isl6_swan',
    title: 'Lake Swan',
    category: 'character',
    size: 6,
    canFlipX: true,
    rows: [
      '.111..',
      '21.1..',
      '...1.1',
      '.11111',
      '.1...1',
      '.11111',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#0284C7', '#F97316', '#38BDF8'] },
      { palette: ['#0F172A', '#F8FAFC', '#FB923C', '#38BDF8'] },
    ],
  },
  {
    id: 'isl6_tulip',
    title: 'Tulip Stem',
    category: 'nature',
    size: 6,
    canFlipX: true,
    rows: [
      '1.1.1.',
      '1.1.1.',
      '11111.',
      '..2..2',
      '2.2222',
      '222...',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#E11D48', '#16A34A', '#FDA4AF'] },
      { palette: ['#FAF5FF', '#9333EA', '#15803D', '#E9D5FF'] },
    ],
  },
  {
    id: 'isl6_lantern',
    title: 'Paper Lantern',
    category: 'object',
    size: 6,
    canFlipX: false,
    rows: [
      '..22..',
      '..2...',
      '.1111.',
      '.1..1.',
      '.1111.',
      '..2.2.',
    ],
    colorways: [
      { palette: ['#0F172A', '#EF4444', '#FACC15', '#FDE047'] },
      { palette: ['#FAF8F5', '#EA580C', '#78350F', '#F59E0B'] },
    ],
  },
  {
    id: 'isl6_flamingo',
    title: 'Coral Heron',
    category: 'character',
    size: 6,
    canFlipX: true,
    rows: [
      '2111..',
      '...1..',
      '.11111',
      '.1...1',
      '.11111',
      '...2..',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#F43F5E', '#1E293B', '#FDA4AF'] },
      { palette: ['#0C4A6E', '#FB7185', '#FACC15', '#FFE4E6'] },
    ],
  },
  {
    id: 'isl6_chalice',
    title: 'Golden Chalice',
    category: 'object',
    size: 6,
    canFlipX: false,
    rows: [
      '11111.',
      '1...1.',
      '11111.',
      '..1...',
      '..1...',
      '.222..',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#F59E0B', '#B45309', '#FEF08A'] },
      { palette: ['#18181B', '#FACC15', '#D97706', '#FEF9C3'] },
    ],
  },

  // --- 8x8 (Tricky T3) ---
  {
    id: 'isl8_anchor',
    title: 'Iron Anchor',
    category: 'object',
    size: 8,
    canFlipX: false,
    rows: [
      '..222...',
      '..2.2...',
      '..222...',
      '...1....',
      '.11111..',
      '...1....',
      '1..1..1.',
      '1111111.',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#334155', '#D97706', '#38BDF8'] },
      { palette: ['#0C4A6E', '#E2E8F0', '#FACC15', '#38BDF8'] },
    ],
  },
  {
    id: 'isl8_crown',
    title: 'Filigree Crown',
    category: 'object',
    size: 8,
    canFlipX: false,
    rows: [
      '3..3..3.',
      '1..1..1.',
      '1..1..1.',
      '1111111.',
      '1..2..1.',
      '1..2..1.',
      '1111111.',
      '........',
    ],
    colorways: [
      { palette: ['#18181B', '#FACC15', '#EF4444', '#FEF08A'] },
      { palette: ['#FAF8F5', '#D97706', '#0D9488', '#FDE68A'] },
    ],
  },
  {
    id: 'isl8_cat',
    title: 'Rooftop Cat',
    category: 'character',
    size: 8,
    canFlipX: true,
    rows: [
      '1...1...',
      '11111...',
      '1...1..1',
      '11111..1',
      '..1....1',
      '.1111..1',
      '.1..1..1',
      '11..1111',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#EA580C', '#1E293B', '#FED7AA'] },
      { palette: ['#0F172A', '#E2E8F0', '#2DD4BF', '#94A3B8'] },
    ],
  },
  {
    id: 'isl8_cherries',
    title: 'Cherry Sprig',
    category: 'fruit_food',
    size: 8,
    canFlipX: true,
    rows: [
      '...2222.',
      '..22..2.',
      '.22...2.',
      '.2....2.',
      '111..111',
      '1.1..1.1',
      '111..111',
      '........',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#E11D48', '#15803D', '#FDA4AF'] },
      { palette: ['#0F172A', '#FB7185', '#4ADE80', '#FFE4E6'] },
    ],
  },
  {
    id: 'isl8_umbrella',
    title: 'Parasol Canopy',
    category: 'object',
    size: 8,
    canFlipX: true,
    rows: [
      '...2....',
      '1111111.',
      '1..2..1.',
      '1112111.',
      '...2....',
      '...2....',
      '.2.2....',
      '.222....',
    ],
    colorways: [
      { palette: ['#EFF6FF', '#0284C7', '#78350F', '#BAE6FD'] },
      { palette: ['#FFF1F2', '#E11D48', '#334155', '#FECDD3'] },
    ],
  },
  {
    id: 'isl8_seahorse',
    title: 'Reef Seahorse',
    category: 'character',
    size: 8,
    canFlipX: true,
    rows: [
      '..1111..',
      '.21..1..',
      '.....1..',
      '..1111..',
      '..1..2..',
      '..1111..',
      '.....1..',
      '...111..',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#F97316', '#0D9488', '#FACC15'] },
      { palette: ['#0C4A6E', '#F472B6', '#38BDF8', '#FEF08A'] },
    ],
  },
  {
    id: 'isl8_teapot',
    title: 'Herbal Teapot',
    category: 'object',
    size: 8,
    canFlipX: true,
    rows: [
      '...22...',
      '...2....',
      '.11111..',
      '21...1.1',
      '2....111',
      '21...1..',
      '.11111..',
      '..2..2..',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#0D9488', '#D97706', '#99F6E4'] },
      { palette: ['#FFF1F2', '#E11D48', '#9F1239', '#FECDD3'] },
    ],
  },
  {
    id: 'isl8_notes',
    title: 'Beamed Notes',
    category: 'object',
    size: 8,
    canFlipX: true,
    rows: [
      '..222222',
      '..2....2',
      '..1....1',
      '..1....1',
      '111..111',
      '1.1..1.1',
      '111..111',
      '........',
    ],
    colorways: [
      { palette: ['#FAF5FF', '#7C3AED', '#EC4899', '#DDD6FE'] },
      { palette: ['#0F172A', '#38BDF8', '#F472B6', '#E0F2FE'] },
    ],
  },
  {
    id: 'isl8_pine',
    title: 'Alpine Spruce',
    category: 'nature',
    size: 8,
    canFlipX: false,
    rows: [
      '...3....',
      '.11111..',
      '.1...1..',
      '1111111.',
      '...1....',
      '1111111.',
      '...2....',
      '..222...',
    ],
    colorways: [
      { palette: ['#F0FDF4', '#15803D', '#78350F', '#FACC15'] },
      { palette: ['#0F172A', '#16A34A', '#92400E', '#FDE047'] },
    ],
  },

  // --- 10x10 (Expert T4) ---
  {
    id: 'isl10_stag',
    title: 'Antlered Stag',
    category: 'character',
    size: 10,
    canFlipX: true,
    rows: [
      '2.2..2.2..',
      '222..222..',
      '..2..2....',
      '..1111....',
      '..1..1....',
      '..1111111.',
      '....1...1.',
      '....1...1.',
      '...11..11.',
      '..........',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#92400E', '#D97706', '#15803D'] },
      { palette: ['#0F172A', '#F59E0B', '#FDE68A', '#2DD4BF'] },
    ],
  },
  {
    id: 'isl10_bonsai',
    title: 'Bonsai Tree',
    category: 'nature',
    size: 10,
    canFlipX: true,
    rows: [
      '..1111....',
      '..1..1111.',
      '..111...1.',
      '....2.111.',
      '.1112.2...',
      '.1..222...',
      '.1112.....',
      '....2.....',
      '.3333333..',
      '..3...3...',
    ],
    colorways: [
      { palette: ['#F0FDF4', '#15803D', '#78350F', '#0D9488'] },
      { palette: ['#FFF1F2', '#EC4899', '#713F12', '#334155'], variantPrefix: 'Sakura' },
    ],
  },
  {
    id: 'isl10_sailboat',
    title: 'Clipper Ship',
    category: 'object',
    size: 10,
    canFlipX: true,
    rows: [
      '....2.....',
      '..222.....',
      '..2.2.22..',
      '..2.2..2..',
      '.22222222.',
      '....1.....',
      '111111111.',
      '1.......1.',
      '111111111.',
      '..........',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#9A3412', '#0284C7', '#38BDF8'] },
      { palette: ['#0C4A6E', '#FACC15', '#F8FAFC', '#38BDF8'] },
    ],
  },
  {
    id: 'isl10_crab',
    title: 'Coral Crab',
    category: 'character',
    size: 10,
    canFlipX: false,
    rows: [
      '.1.1..1.1.',
      '.111..111.',
      '..1....1..',
      '.11111111.',
      '.1......1.',
      '2111111112',
      '2.2....2.2',
      '2.2....2.2',
      '..........',
      '..........',
    ],
    colorways: [
      { palette: ['#FFFBEB', '#DC2626', '#991B1B', '#1E293B'] },
      { palette: ['#ECFEFF', '#EA580C', '#9A3412', '#0F172A'] },
    ],
  },
  {
    id: 'isl10_flamingo',
    title: 'Lagoon Flamingo',
    category: 'character',
    size: 10,
    canFlipX: true,
    rows: [
      '..2111....',
      '..2..1....',
      '.....1....',
      '.....1..1.',
      '..1111111.',
      '..1.....1.',
      '..1111111.',
      '....2.2...',
      '....2.22..',
      '...22.....',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#F43F5E', '#1E293B', '#FDA4AF'] },
      { palette: ['#0F172A', '#FB7185', '#FACC15', '#FFE4E6'] },
    ],
  },
  {
    id: 'isl10_rocket',
    title: 'Star Cruiser',
    category: 'object',
    size: 10,
    canFlipX: false,
    rows: [
      '....1.....',
      '...111....',
      '...1.1....',
      '...131....',
      '...1.1....',
      '.2111112..',
      '.2.1.1.2..',
      '.2.111.2..',
      '....3.....',
      '...333....',
    ],
    colorways: [
      { palette: ['#090D16', '#E2E8F0', '#EF4444', '#38BDF8'] },
      { palette: ['#FAF8F5', '#334155', '#F97316', '#FACC15'] },
    ],
  },
  {
    id: 'isl10_lantern',
    title: 'Shrine Lantern',
    category: 'object',
    size: 10,
    canFlipX: false,
    rows: [
      '....2.....',
      '..22222...',
      '....1.....',
      '.1111111..',
      '.1..3..1..',
      '.1.333.1..',
      '.1..3..1..',
      '.1111111..',
      '..2.2.2...',
      '....2.....',
    ],
    colorways: [
      { palette: ['#0F172A', '#DC2626', '#F59E0B', '#FEF08A'] },
      { palette: ['#FAF8F5', '#EA580C', '#78350F', '#FACC15'] },
    ],
  },
  {
    id: 'isl10_windmill',
    title: 'Dutch Windmill',
    category: 'object',
    size: 10,
    canFlipX: false,
    rows: [
      '.11....11.',
      '.1......1.',
      '.11122111.',
      '....2.....',
      '..22222...',
      '..2...2...',
      '.11...11..',
      '.1.....1..',
      '.1113111..',
      '...3.3....',
    ],
    colorways: [
      { palette: ['#F0F9FF', '#0284C7', '#B45309', '#78350F'] },
      { palette: ['#FFFBEB', '#DC2626', '#475569', '#92400E'] },
    ],
  },

  // --- 12x12 (Grandmaster T5) ---
  {
    id: 'isl12_octopus',
    title: 'Kraken Octopus',
    category: 'character',
    size: 12,
    canFlipX: true,
    rows: [
      '...111111...',
      '..11....11..',
      '..1......1..',
      '..11....11..',
      '...111111...',
      '.111.1..111.',
      '.1...1....1.',
      '.1.11111..1.',
      '11.1...1..11',
      '...1...1....',
      '..11...11...',
      '............',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#E11D48', '#BE123C', '#0F172A'] },
      { palette: ['#0F172A', '#A855F7', '#7E22CE', '#FEF08A'] },
    ],
  },
  {
    id: 'isl12_castle',
    title: 'Citadel Towers',
    category: 'object',
    size: 12,
    canFlipX: false,
    rows: [
      '1.1..2...1.1',
      '111..2...111',
      '1....2.....1',
      '111111111111',
      '1..........1',
      '1...2222...1',
      '1...2..2...1',
      '1...2..2...1',
      '11112..21111',
      '............',
      '............',
      '............',
    ],
    colorways: [
      { palette: ['#FAF8F5', '#475569', '#B45309', '#EF4444'] },
      { palette: ['#0F172A', '#94A3B8', '#FACC15', '#38BDF8'] },
    ],
  },
  {
    id: 'isl12_guitar',
    title: 'Lute & Ribbon',
    category: 'object',
    size: 12,
    canFlipX: true,
    rows: [
      '.......222..',
      '.......2.2..',
      '.......222..',
      '........2...',
      '........2...',
      '.....111211.',
      '.....1....1.',
      '...111....11',
      '...1.......1',
      '...1..222..1',
      '...1111.1111',
      '............',
    ],
    colorways: [
      { palette: ['#FFFDF9', '#D97706', '#78350F', '#1E293B'] },
      { palette: ['#0F172A', '#EC4899', '#F8FAFC', '#FACC15'] },
    ],
  },
  {
    id: 'isl12_dragonfly',
    title: 'Pond Dragonfly',
    category: 'character',
    size: 12,
    canFlipX: false,
    rows: [
      '....2..2....',
      '....2222....',
      '.....2......',
      '11111211111.',
      '1....2....1.',
      '11111211111.',
      '.....2......',
      '.111121111..',
      '.1...2...1..',
      '.111121111..',
      '.....2......',
      '....22......',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#0284C7', '#0D9488', '#FACC15'] },
      { palette: ['#FAF5FF', '#8B5CF6', '#EC4899', '#FDE047'] },
    ],
  },
  {
    id: 'isl12_palm',
    title: 'Tropical Palm',
    category: 'nature',
    size: 12,
    canFlipX: true,
    rows: [
      '..111..111..',
      '.1..1..1..1.',
      '.1111111111.',
      '...1..2..1..',
      '......2.....',
      '.....22.....',
      '.....2......',
      '.....2......',
      '....22......',
      '....2.......',
      '.333333333..',
      '..3..3..3...',
    ],
    colorways: [
      { palette: ['#ECFEFF', '#16A34A', '#92400E', '#FACC15'] },
      { palette: ['#0C4A6E', '#4ADE80', '#D97706', '#FDE68A'] },
    ],
  },
  {
    id: 'isl12_owl',
    title: 'Perched Owl',
    category: 'character',
    size: 12,
    canFlipX: true,
    rows: [
      '..1......1..',
      '..11111111..',
      '..1..3...1..',
      '..11131111..',
      '...1....1...',
      '.1111221111.',
      '.1.1....1.1.',
      '.1.112211.1.',
      '....1..1....',
      '.2222222222.',
      '..2......2..',
      '............',
    ],
    colorways: [
      { palette: ['#0F172A', '#D97706', '#78350F', '#FACC15'] },
      { palette: ['#FAF8F5', '#64748B', '#713F12', '#F59E0B'] },
    ],
  },
  {
    id: 'isl12_dino',
    title: 'Brontosaurus',
    category: 'character',
    size: 12,
    canFlipX: true,
    rows: [
      '........111.',
      '........1.2.',
      '........111.',
      '........1...',
      '........1...',
      '...111111...',
      '.111....1...',
      '.1.111111...',
      '...1....1...',
      '...1....1...',
      '.2222222222.',
      '..2..2..2...',
    ],
    colorways: [
      { palette: ['#F0FDF4', '#16A34A', '#78350F', '#0F172A'] },
      { palette: ['#FFFBEB', '#0D9488', '#B45309', '#1E293B'] },
    ],
  },
];

export const ALL_PIXEL_BLUEPRINTS: PixelBlueprint[] = [
  ...COMPACT_TINY_BLUEPRINTS,
  ...MEDIUM_8_BLUEPRINTS,
  ...DETAILED_BLUEPRINTS,
];

function parseRowChar(ch: string): 0 | 1 | 2 | 3 {
  if (ch === '1') return 1;
  if (ch === '2') return 2;
  if (ch === '3') return 3;
  return 0;
}

/**
 * Renders a curated blueprint onto a target W x H square canvas at 1:1 native crispness
 * (no blurry downsampling), adding subtle thematic scene framing when canvas > sprite size.
 */
export function rasterizeSquareBlueprint(
  bp: PixelBlueprint,
  targetSize: number,
  rng: () => number,
  opts?: { addSceneAccents?: boolean; solidGentleAnchor?: boolean }
): {
  subjectId: string;
  title: string;
  palette: [string, string, string, string];
  bits: number[];
  colorGrid: number[];
} {
  const cw = bp.colorways[Math.floor(rng() * bp.colorways.length)];
  const flipX = bp.canFlipX ? rng() < 0.5 : false;
  const fullTitle = cw.variantPrefix
    ? `${cw.variantPrefix} ${bp.title}`
    : bp.title;

  const S = targetSize;
  const bits = new Array(S * S).fill(0);
  const colorGrid = new Array(S * S).fill(0);

  const B = bp.size;
  const slack = S - B;
  const offR = slack > 0 ? Math.floor(rng() * (slack + 1)) : 0;
  const offC = slack > 0 ? Math.floor(rng() * (slack + 1)) : 0;

  for (let r = 0; r < B && r + offR < S; r++) {
    const rowStr = bp.rows[r] || '';
    for (let c = 0; c < B && c + offC < S; c++) {
      if (r + offR < 0 || c + offC < 0) continue;
      const srcC = flipX ? B - 1 - c : c;
      const val = parseRowChar(rowStr[srcC] || '.');
      if (val !== 0) {
        const idx = (r + offR) * S + (c + offC);
        bits[idx] = 1;
        colorGrid[idx] = val;
      }
    }
  }

  // Add natural scene framing on margin rows/cols when S > B (e.g. 12x12..20x20)
  if (opts?.addSceneAccents && slack >= 2) {
    if (S >= 18) {
      // Grandmaster 18x18..20x20 anchored diorama frame (clouds + side pillars/trees + segmented hills)
      // Every margin line gets overlapping runs (length 7..10 + 3..4) so it solves 100% zero-guess in <3ms
      // while keeping openingRatio < 0.15 for genuine Grandmaster T5 multi-wave deduction!
      const archLen = 8 + Math.floor(rng() * 3); // 8..10
      const sideShift = 1 + Math.floor(rng() * 3);
      for (let r = 0; r < offR; r++) {
        const startA = (r * 2 + sideShift) % 4;
        const lenA = Math.max(7, archLen - (r % 2));
        for (let c = startA; c < Math.min(S, startA + lenA); c++) {
          bits[r * S + c] = 1;
          colorGrid[r * S + c] = 3;
        }
        const startB = Math.min(S - 4, startA + lenA + 2);
        const lenB = Math.max(0, Math.min(4, S - startB - (r % 2)));
        for (let c = startB; c < startB + lenB; c++) {
          bits[r * S + c] = 1;
          colorGrid[r * S + c] = 3;
        }
      }
      for (let r = offR + B; r < S; r++) {
        const gapCol = 6 + ((r * 3 + sideShift) % Math.max(3, S - 11));
        for (let c = 1; c < S - 1; c++) {
          if (c === gapCol || c === gapCol + 1) continue;
          if (bits[r * S + c] === 0) {
            bits[r * S + c] = 1;
            colorGrid[r * S + c] = bp.backdrop === 'sea' ? 3 : 2;
          }
        }
      }
      for (let c = 0; c < S; c++) {
        if (c < offC || c >= offC + B) {
          const rStart = 1 + ((c + sideShift) % 3);
          const rLen = 9 + (c % 2);
          for (let r = rStart; r < Math.min(S - 1, rStart + rLen); r++) {
            if (bits[r * S + c] === 0) {
              bits[r * S + c] = 1;
              colorGrid[r * S + c] = c % 2 === 0 ? 2 : 3;
            }
          }
        }
      }
    } else {
      // Segmented ground / wave / floor stones along bottom row
      const botR = S - 1;
      const step = rng() < 0.5 ? 3 : 4;
      const phase = Math.floor(rng() * step);
      for (let c = 0; c < S; c++) {
        if ((c + phase) % step !== 0 && bits[botR * S + c] === 0) {
          bits[botR * S + c] = 1;
          colorGrid[botR * S + c] = bp.backdrop === 'sea' ? 3 : 2;
        }
      }
      // Twinkling sky stars / leaves / sparkles in top margin & outer columns
      for (let r = 0; r < offR; r++) {
        const c1 = Math.floor(rng() * S);
        const c2 = (c1 + 4 + Math.floor(rng() * Math.max(1, S - 5))) % S;
        for (const sc of [c1, c2]) {
          bits[r * S + sc] = 1;
          colorGrid[r * S + sc] = 3;
        }
      }
      for (let c = 0; c < S; c++) {
        if (c < offC || c >= offC + B) {
          const r1 = 1 + Math.floor(rng() * Math.max(1, S - 3));
          const r2 = (r1 + 4) % Math.max(2, S - 1);
          bits[r1 * S + c] = 1;
          colorGrid[r1 * S + c] = 3;
          if (S >= 13) {
            bits[r2 * S + c] = 1;
            colorGrid[r2 * S + c] = 2;
          }
        }
      }
    }
  } else if (!opts?.solidGentleAnchor && slack >= 1) {
    // Light thematic margin accents (1..3 sky stars / grass tufts) so each placement is a fresh puzzle
    const marginCells: number[] = [];
    for (let r = 0; r < S; r++) {
      for (let c = 0; c < S; c++) {
        const inMargin = r < offR || r >= offR + B || c < offC || c >= offC + B;
        if (inMargin && bits[r * S + c] === 0) {
          marginCells.push(r * S + c);
        }
      }
    }
    const accentCount = 1 + Math.floor(rng() * Math.min(3, Math.max(1, slack + 1)));
    for (let k = 0; k < accentCount && marginCells.length > 0; k++) {
      const pickIdx = Math.floor(rng() * marginCells.length);
      const cell = marginCells[pickIdx];
      marginCells.splice(pickIdx, 1);
      bits[cell] = 1;
      colorGrid[cell] = rng() < 0.65 ? 3 : 2;
    }
  }

  // Optional gentle pedestal/ground bar on Tier 1 small boards (with optional corner notch variation)
  if (opts?.solidGentleAnchor) {
    const barR = S - 1;
    const notchC = rng() < 0.55 ? -1 : rng() < 0.5 ? 0 : S - 1;
    for (let c = 0; c < S; c++) {
      if (c === notchC && bits[barR * S + c] === 0) continue;
      bits[barR * S + c] = 1;
      if (colorGrid[barR * S + c] === 0) {
        colorGrid[barR * S + c] = 2;
      }
    }
  }

  // Subtle isolated corner star/sparkle variation on exact-fit boards (S === B) and symmetric sprites
  if (!opts?.solidGentleAnchor && (slack === 0 || !bp.canFlipX) && S >= 6) {
    const corners = [
      { r: 0, c: 0, nbs: [1, S] },
      { r: 0, c: S - 1, nbs: [S - 2, S + (S - 1)] },
      { r: S - 1, c: 0, nbs: [(S - 2) * S, (S - 1) * S + 1] },
      { r: S - 1, c: S - 1, nbs: [(S - 2) * S + (S - 1), (S - 1) * S + (S - 2)] },
    ].filter(
      (cn) =>
        bits[cn.r * S + cn.c] === 0 && cn.nbs.every((nb) => bits[nb] === 0)
    );
    if (corners.length > 0 && (rng() < 0.8 || !bp.canFlipX)) {
      const pickCorner = corners[Math.floor(rng() * corners.length)];
      bits[pickCorner.r * S + pickCorner.c] = 1;
      colorGrid[pickCorner.r * S + pickCorner.c] = 3;
    }
  }

  return {
    subjectId: bp.id,
    title: fullTitle,
    palette: [...cw.palette],
    bits,
    colorGrid,
  };
}

export function pickSquareBlueprintForSize(
  maxSize: number,
  minSize: number,
  rng: () => number,
  avoidSubjects?: ReadonlySet<string>
): PixelBlueprint {
  const exactPool = ALL_PIXEL_BLUEPRINTS.filter(
    (b) => b.size >= minSize && b.size <= maxSize
  );
  if (avoidSubjects && avoidSubjects.size > 0) {
    const freshExact = exactPool.filter((b) => !avoidSubjects.has(b.id));
    if (freshExact.length > 0) {
      return freshExact[Math.floor(rng() * freshExact.length)];
    }
    const freshWider = ALL_PIXEL_BLUEPRINTS.filter(
      (b) => b.size <= maxSize && !avoidSubjects.has(b.id)
    );
    if (freshWider.length > 0) {
      return freshWider[Math.floor(rng() * freshWider.length)];
    }
  }
  if (exactPool.length > 0) {
    return exactPool[Math.floor(rng() * exactPool.length)];
  }
  const fallbackPool = ALL_PIXEL_BLUEPRINTS.filter((b) => b.size <= maxSize);
  if (fallbackPool.length > 0) {
    return fallbackPool[Math.floor(rng() * fallbackPool.length)];
  }
  return COMPACT_TINY_BLUEPRINTS[0];
}

/**
 * Renders a centered recognizable pixel-art subject on a Torus board with
 * seamless wrap-around horizon/sky accents along the X and Y seams.
 */
export function rasterizeTorusBlueprint(
  targetSize: number,
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number,
  avoidSubjects?: ReadonlySet<string>
): {
  subjectId: string;
  title: string;
  palette: [string, string, string, string];
  bits: number[];
  colorGrid: number[];
} {
  const maxBp = Math.max(5, targetSize - 1);
  const minBp = targetSize >= 10 ? 8 : targetSize >= 8 ? 6 : 5;
  const bp = pickSquareBlueprintForSize(maxBp, minBp, rng, avoidSubjects);
  const base = rasterizeSquareBlueprint(bp, targetSize, rng, {
    addSceneAccents: tier >= 4,
  });

  const S = targetSize;
  const { bits, colorGrid } = base;

  // Ensure horizontal wrap seam (left col 0 <-> right col S-1)
  const wrapR =
    tier === 1
      ? S - 1
      : Math.max(1, S - 1 - Math.floor(rng() * Math.min(3, S - 2)));
  bits[wrapR * S + 0] = 1;
  bits[wrapR * S + (S - 1)] = 1;
  if (colorGrid[wrapR * S + 0] === 0) colorGrid[wrapR * S + 0] = 3;
  if (colorGrid[wrapR * S + (S - 1)] === 0) colorGrid[wrapR * S + (S - 1)] = 3;

  // Ensure vertical wrap seam (top row 0 <-> bottom row S-1)
  const wrapC = tier === 1 ? 0 : Math.floor(rng() * S);
  bits[0 * S + wrapC] = 1;
  bits[(S - 1) * S + wrapC] = 1;
  if (colorGrid[0 * S + wrapC] === 0) colorGrid[0 * S + wrapC] = 3;
  if (colorGrid[(S - 1) * S + wrapC] === 0) colorGrid[(S - 1) * S + wrapC] = 3;

  // Gentle/Clever opening anchors so T1..T3 Torus don't force Grandmaster lookahead
  if (tier === 1) {
    for (let c = 0; c < S; c++) {
      bits[(S - 1) * S + c] = 1;
      if (colorGrid[(S - 1) * S + c] === 0) colorGrid[(S - 1) * S + c] = 2;
    }
    for (let r = 0; r < S; r++) {
      bits[r * S + 0] = 1;
      if (colorGrid[r * S + 0] === 0) colorGrid[r * S + 0] = 2;
    }
  } else if (tier === 2 || tier === 3) {
    const skipCol =
      tier === 3 && rng() < 0.7 ? 1 + Math.floor(rng() * (S - 2)) : -1;
    for (let c = 0; c < S; c++) {
      if (c === skipCol && c !== wrapC && bits[(S - 1) * S + c] === 0) continue;
      bits[(S - 1) * S + c] = 1;
      if (colorGrid[(S - 1) * S + c] === 0) colorGrid[(S - 1) * S + c] = 2;
    }
  }

  return base;
}

/**
 * Renders a 1-component, zero-2x2 Single-Island blueprint onto `targetSize x targetSize`.
 */
export function rasterizeSingleIslandBlueprint(
  targetSize: number,
  neighbors: number[][],
  quads2x2: [number, number, number, number][],
  rng: () => number,
  avoidSubjects?: ReadonlySet<string>
): {
  subjectId: string;
  title: string;
  palette: [string, string, string, string];
  bits: number[];
  colorGrid: number[];
} {
  const candidates = SINGLE_ISLAND_BLUEPRINTS.filter(
    (b) => b.size <= targetSize
  );
  const maxAvail = Math.max(...candidates.map((b) => b.size));
  const bestPool = candidates.filter((b) => b.size >= maxAvail - 2);

  let chosenPool = bestPool;
  if (avoidSubjects && avoidSubjects.size > 0) {
    const freshBest = bestPool.filter((b) => !avoidSubjects.has(b.id));
    if (freshBest.length > 0) {
      chosenPool = freshBest;
    } else {
      const freshAny = candidates.filter((b) => !avoidSubjects.has(b.id));
      if (freshAny.length > 0) chosenPool = freshAny;
    }
  }
  const bp =
    chosenPool[Math.floor(rng() * chosenPool.length)] ||
    SINGLE_ISLAND_BLUEPRINTS[0];

  const cw = bp.colorways[Math.floor(rng() * bp.colorways.length)];
  const flipX = bp.canFlipX ? rng() < 0.5 : false;
  const fullTitle = cw.variantPrefix
    ? `${cw.variantPrefix} ${bp.title}`
    : bp.title;

  const S = targetSize;
  const B = bp.size;
  const slack = S - B;
  const offR = slack > 0 ? Math.floor(rng() * (slack + 1)) : 0;
  const offC = slack > 0 ? Math.floor(rng() * (slack + 1)) : 0;

  const bits = new Array(S * S).fill(0);
  const colorGrid = new Array(S * S).fill(0);

  for (let r = 0; r < B && r + offR < S; r++) {
    const rowStr = bp.rows[r] || '';
    for (let c = 0; c < B && c + offC < S; c++) {
      const srcC = flipX ? B - 1 - c : c;
      const val = parseRowChar(rowStr[srcC] || '.');
      if (val !== 0) {
        const idx = (r + offR) * S + (c + offC);
        bits[idx] = 1;
        colorGrid[idx] = val;
      }
    }
  }

  // Sprout 1..5 connected outer tendrils/roots/leaves without forming any 2x2 block
  const extraTarget =
    slack >= 1
      ? 1 + Math.floor(rng() * Math.min(5, slack * 3 + 1))
      : rng() < 0.8
      ? 1 + Math.floor(rng() * 2)
      : 0;
  let added = 0;
  for (let tries = 0; tries < 32 && added < extraTarget; tries++) {
    const frontier: number[] = [];
    for (let i = 0; i < S * S; i++) {
      if (bits[i] !== 0) continue;
      const r = Math.floor(i / S);
      const c = i % S;
      const onOuterZone =
        slack >= 1
          ? r < offR || r >= offR + B || c < offC || c >= offC + B
          : r === 0 || r === S - 1 || c === 0 || c === S - 1;
      if (!onOuterZone) continue;
      const adjFilled = neighbors[i].filter((nb) => bits[nb] === 1);
      if (adjFilled.length === 1) {
        frontier.push(i);
      }
    }
    if (frontier.length === 0) break;
    const pick = frontier[Math.floor(rng() * frontier.length)];
    bits[pick] = 1;
    const creates2x2 = quads2x2.some(
      (q) =>
        bits[q[0]] === 1 &&
        bits[q[1]] === 1 &&
        bits[q[2]] === 1 &&
        bits[q[3]] === 1
    );
    if (creates2x2) {
      bits[pick] = 0;
    } else {
      const parentNb = neighbors[pick].find((nb) => bits[nb] === 1);
      colorGrid[pick] = parentNb !== undefined ? colorGrid[parentNb] || 2 : 2;
      added++;
    }
  }

  return {
    subjectId: bp.id,
    title: fullTitle,
    palette: [...cw.palette],
    bits,
    colorGrid,
  };
}

/**
 * Splits a recognizable multi-color pixel-art scene into Grid A (primary silhouette)
 * and Grid B (secondary/detail features & backdrop) so solving both combines into one picture.
 */
export function rasterizeDualBlueprint(
  targetSize: number,
  tier: 1 | 2 | 3 | 4 | 5,
  rng: () => number,
  avoidSubjects?: ReadonlySet<string>
): {
  subjectId: string;
  title: string;
  palette: [string, string, string, string];
  bits: number[];
  mergedColorGrid: number[];
} {
  const minBp =
    targetSize >= 10 ? 8 : targetSize >= 8 ? 6 : targetSize >= 6 ? 5 : 5;
  const bp = pickSquareBlueprintForSize(
    Math.min(12, targetSize),
    minBp,
    rng,
    avoidSubjects
  );
  const base = rasterizeSquareBlueprint(bp, targetSize, rng, {
    addSceneAccents: tier >= 4,
  });

  const S = targetSize;
  const N = S * S;
  const bits = new Array(2 * N).fill(0);
  const mergedColorGrid = [...base.colorGrid];
  const accentToGridA = rng() < 0.35;

  for (let i = 0; i < N; i++) {
    const colIdx = mergedColorGrid[i];
    if (colIdx === 1 || (accentToGridA && colIdx === 3)) {
      bits[i] = 1;
    } else if (colIdx === 2 || colIdx === 3) {
      bits[N + i] = 1;
    }
  }

  if (tier === 1) {
    // Gentle T1 Dual: crisp top sky/canopy bar on Grid A and ground bar on Grid B
    for (let c = 0; c < S; c++) {
      bits[0 * S + c] = 1;
      bits[N + 0 * S + c] = 0;
      if (mergedColorGrid[0 * S + c] === 0) mergedColorGrid[0 * S + c] = 1;

      bits[(S - 1) * S + c] = 0;
      bits[N + (S - 1) * S + c] = 1;
      mergedColorGrid[(S - 1) * S + c] = 2;
    }
  }

  // Guarantee both grids have meaningful content
  let countA = 0;
  let countB = 0;
  for (let i = 0; i < N; i++) {
    if (bits[i] === 1) countA++;
    if (bits[N + i] === 1) countB++;
  }
  if (countB < 3) {
    for (let c = 0; c < S && countB < 3; c += 2) {
      const idx = (S - 1) * S + c;
      if (bits[idx] === 0 && bits[N + idx] === 0) {
        bits[N + idx] = 1;
        mergedColorGrid[idx] = 2;
        countB++;
      }
    }
  }
  if (countA < 3) {
    for (let c = 0; c < S && countA < 3; c += 2) {
      const idx = 0 * S + c;
      if (bits[idx] === 0 && bits[N + idx] === 0) {
        bits[idx] = 1;
        mergedColorGrid[idx] = 1;
        countA++;
      }
    }
  }

  return {
    subjectId: base.subjectId,
    title: base.title,
    palette: base.palette,
    bits,
    mergedColorGrid,
  };
}

/**
 * Maps a curated pixel-art blueprint upright onto a Honeycomb Hex board (radius R)
 * matching PixelArtRevealView's exact screen projection:
 *   x ~ q + r/2,  y ~ r
 */
export function rasterizeHexBlueprint(
  bp: PixelBlueprint,
  radius: number,
  coords: { index: number; q?: number; r: number }[],
  rng: () => number,
  opts?: { gentleAnchor?: boolean }
): {
  subjectId: string;
  title: string;
  palette: [string, string, string, string];
  bits: number[];
  colorGrid: number[];
} {
  const cw = bp.colorways[Math.floor(rng() * bp.colorways.length)];
  const flipX = bp.canFlipX ? rng() < 0.5 : false;
  const fullTitle = cw.variantPrefix
    ? `${cw.variantPrefix} ${bp.title}`
    : bp.title;

  const bits = new Array(coords.length).fill(0);
  const colorGrid = new Array(coords.length).fill(0);
  const B = bp.size;
  const span = Math.max(1, radius - 1);
  // Slightly tighter scale on R6..R8 so outer hex ring can hold starry/floral accents
  const scale =
    radius >= 8 ? 1.28 : radius === 7 ? 1.18 : radius === 6 ? 1.08 : 1.02;
  const shiftX =
    radius >= 5 && rng() < 0.45 ? (rng() < 0.5 ? -0.08 : 0.08) : 0;
  const shiftY =
    radius >= 5 && rng() < 0.45 ? (rng() < 0.5 ? -0.08 : 0.08) : 0;
  const sparklePhase = Math.floor(rng() * 5);
  const sparkleMod = radius >= 7 ? 3 + Math.floor(rng() * 2) : 5;

  for (const c of coords) {
    const q = c.q ?? 0;
    const r = c.r;
    const nx = ((q + r / 2) / span) * scale + shiftX;
    const ny = (r / span) * scale + shiftY;

    if (Math.abs(nx) <= 1.02 && Math.abs(ny) <= 1.02) {
      const row = Math.max(
        0,
        Math.min(B - 1, Math.round((ny * 0.5 + 0.5) * (B - 1)))
      );
      const rawCol = Math.max(
        0,
        Math.min(B - 1, Math.round((nx * 0.5 + 0.5) * (B - 1)))
      );
      const col = flipX ? B - 1 - rawCol : rawCol;
      const val = parseRowChar((bp.rows[row] || '')[col] || '.');
      if (val !== 0) {
        bits[c.index] = 1;
        colorGrid[c.index] = val;
      }
    } else if (radius >= 7) {
      // Structured outer-ring arcs on R7..R8 hex boards (solves fast without isolated switching traps)
      const h = Math.abs(q * 3 + r * 5 + sparklePhase);
      if (radius >= 8 ? h % 5 < 3 : h % sparkleMod === 0) {
        bits[c.index] = 1;
        colorGrid[c.index] = 3;
      }
    }
  }

  if (opts?.gentleAnchor) {
    const anchorRow = rng() < 0.5 ? radius - 1 : 0;
    const anchorQ = rng() < 0.5 ? 0 : -(radius - 1);
    for (const c of coords) {
      if (c.r === anchorRow || (c.q ?? 0) === anchorQ) {
        bits[c.index] = 1;
        if (colorGrid[c.index] === 0) colorGrid[c.index] = 2;
      }
    }
  } else if (radius >= 4 && coords.length > 0) {
    const outerRing = coords.filter(
      (c) =>
        Math.max(Math.abs(c.q ?? 0), Math.abs(c.r), Math.abs(-(c.q ?? 0) - c.r)) ===
          radius - 1 && bits[c.index] === 0
    );
    const accents = !bp.canFlipX ? 1 + Math.floor(rng() * 2) : rng() < 0.65 ? 1 : 0;
    for (let k = 0; k < accents && outerRing.length > 0; k++) {
      const p = Math.floor(rng() * outerRing.length);
      const cell = outerRing[p];
      outerRing.splice(p, 1);
      bits[cell.index] = 1;
      colorGrid[cell.index] = 3;
    }
  }

  return {
    subjectId: bp.id,
    title: fullTitle,
    palette: [...cw.palette],
    bits,
    colorGrid,
  };
}
