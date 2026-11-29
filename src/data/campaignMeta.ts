import { CageConstraint, EligramLevel } from '../types/eligram';

export interface PrecomputedCampaignEntry {
  difficulty: EligramLevel['difficulty'];
  cages?: CageConstraint[];
}

/**
 * Pre-verified zero-guess difficulty & rescue cage metadata for all 72 built-in
 * campaign puzzles (12 per chapter across Chapters 1–6). Eliminates ~3s of
 * synchronous main-thread DP + cage-rescue solving on initial page load while
 * `campaign.test.ts` continues verifying every puzzle against the full 5-tier
 * solver in CI/tests.
 */
export const PRECOMPUTED_CAMPAIGN_META: Record<string, PrecomputedCampaignEntry> = {
  // Chapter 1 (12)
  ch1_espresso: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch1_strawberry: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch1_crane: { difficulty: { maxTier: 5, label: 'Grandmaster' } },
  ch1_toadstool: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch1_monstera: { difficulty: { maxTier: 2, label: 'Clever' } },
  ch1_sailboat: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch1_calico: { difficulty: { maxTier: 2, label: 'Clever' } },
  ch1_ramen: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch1_gramophone: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch1_pagoda: { difficulty: { maxTier: 4, label: 'Expert' } },
  ch7_campfire: {
    difficulty: { maxTier: 4, label: 'Expert' },
    cages: [
      { id: 'ch7_campfire_cg_0', cells: [26, 11, 41], operator: 'eq', value: 1, colorIndex: 0 },
    ],
  },
  ch7_observatory_20: {
    difficulty: { maxTier: 4, label: 'Expert' },
    cages: [
      { id: 'ch7_observatory_20_cg_0', cells: [2, 22, 1], operator: 'eq', value: 1, colorIndex: 0 },
      { id: 'ch7_observatory_20_cg_1', cells: [4, 24, 3], operator: 'eq', value: 0, colorIndex: 1 },
    ],
  },

  // Chapter 2 (12)
  ch2_bee: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch2_tulip: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch2_ladybug: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch2_snowflake: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch2_emerald: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch2_citrus: { difficulty: { maxTier: 2, label: 'Clever' } },
  ch2_compass: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch2_turtle: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch2_nautilus: { difficulty: { maxTier: 2, label: 'Clever' } },
  ch2_phoenix_crest: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch2_stained_rose: { difficulty: { maxTier: 4, label: 'Expert' } },
  ch2_astral_dragon: { difficulty: { maxTier: 5, label: 'Grandmaster' } },

  // Chapter 3 (12)
  ch3_compass_star: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch3_saturn: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch3_wreath: { difficulty: { maxTier: 2, label: 'Clever' } },
  ch3_tidal_ring: { difficulty: { maxTier: 2, label: 'Clever' } },
  ch3_lotus_stream: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch3_sky_lanterns: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch3_jellyfish: {
    difficulty: { maxTier: 5, label: 'Grandmaster' },
    cages: [
      { id: 'ch3_jellyfish_cg_0', cells: [10, 1, 19], operator: 'eq', value: 1, colorIndex: 0 },
      { id: 'ch3_jellyfish_cg_1', cells: [11, 2, 20], operator: 'eq', value: 2, colorIndex: 1 },
      { id: 'ch3_jellyfish_cg_2', cells: [15, 6, 24], operator: 'eq', value: 2, colorIndex: 0 },
      { id: 'ch3_jellyfish_cg_3', cells: [29, 38, 28], operator: 'eq', value: 3, colorIndex: 2 },
      { id: 'ch3_jellyfish_cg_4', cells: [30, 21, 31], operator: 'eq', value: 0, colorIndex: 0 },
      { id: 'ch3_jellyfish_cg_5', cells: [39, 48], operator: 'eq', value: 2, colorIndex: 1 },
      { id: 'ch3_jellyfish_cg_6', cells: [40, 49], operator: 'eq', value: 1, colorIndex: 2 },
    ],
  },
  ch3_wave: {
    difficulty: { maxTier: 4, label: 'Expert' },
    cages: [
      { id: 'ch3_wave_cg_0', cells: [30, 20], operator: 'eq', value: 0, colorIndex: 0 },
    ],
  },
  ch3_comet: {
    difficulty: { maxTier: 5, label: 'Grandmaster' },
    cages: [
      { id: 'ch3_comet_cg_0', cells: [0, 90], operator: 'eq', value: 2, colorIndex: 0 },
      { id: 'ch3_comet_cg_1', cells: [11, 1, 10], operator: 'eq', value: 3, colorIndex: 1 },
    ],
  },
  ch3_vine: { difficulty: { maxTier: 5, label: 'Grandmaster' } },
  ch3_galaxy: {
    difficulty: { maxTier: 5, label: 'Grandmaster' },
    cages: [
      { id: 'ch3_galaxy_cg_0', cells: [28, 16, 27], operator: 'eq', value: 0, colorIndex: 0 },
      { id: 'ch3_galaxy_cg_1', cells: [29, 17, 41], operator: 'eq', value: 1, colorIndex: 1 },
    ],
  },
  ch3_aurora: { difficulty: { maxTier: 5, label: 'Grandmaster' } },

  // Chapter 4 (12)
  ch4_lantern: {
    difficulty: { maxTier: 2, label: 'Clever' },
    cages: [
      { id: 'ch4_lantern_cg_0', cells: [2, 3, 10, 11], operator: 'eq', value: 3, colorIndex: 0 },
      { id: 'ch4_lantern_cg_1', cells: [18, 19, 26, 27], operator: 'eq', value: 4, colorIndex: 1 },
      { id: 'ch4_lantern_cg_2', cells: [20, 21, 28, 29], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_lantern_cg_3', cells: [50, 51, 58, 59], operator: 'eq', value: 2, colorIndex: 0 },
    ],
  },
  ch4_potion: {
    difficulty: { maxTier: 1, label: 'Gentle' },
    cages: [
      { id: 'ch4_potion_cg_0', cells: [3, 4, 11, 12], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_potion_cg_1', cells: [26, 27, 34, 35], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_potion_cg_2', cells: [36, 37, 44, 45], operator: 'eq', value: 4, colorIndex: 1 },
      { id: 'ch4_potion_cg_3', cells: [50, 51, 58, 59], operator: 'eq', value: 4, colorIndex: 0 },
    ],
  },
  ch4_hourglass: {
    difficulty: { maxTier: 1, label: 'Gentle' },
    cages: [
      { id: 'ch4_hourglass_cg_0', cells: [11, 12, 20, 21], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_hourglass_cg_1', cells: [30, 31, 39, 40], operator: 'eq', value: 3, colorIndex: 1 },
      { id: 'ch4_hourglass_cg_2', cells: [48, 49, 57, 58], operator: 'eq', value: 2, colorIndex: 0 },
      { id: 'ch4_hourglass_cg_3', cells: [65, 66, 74, 75], operator: 'eq', value: 4, colorIndex: 1 },
    ],
  },
  ch4_rose: {
    difficulty: { maxTier: 2, label: 'Clever' },
    cages: [
      { id: 'ch4_rose_cg_0', cells: [13, 14, 23, 24], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_rose_cg_1', cells: [15, 16, 25, 26], operator: 'eq', value: 4, colorIndex: 1 },
      { id: 'ch4_rose_cg_2', cells: [54, 55, 64, 65], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_rose_cg_3', cells: [62, 63, 72, 73], operator: 'eq', value: 3, colorIndex: 1 },
      { id: 'ch4_rose_cg_4', cells: [84, 85, 94, 95], operator: 'eq', value: 4, colorIndex: 0 },
    ],
  },
  ch4_chest: {
    difficulty: { maxTier: 2, label: 'Clever' },
    cages: [
      { id: 'ch4_chest_cg_0', cells: [0, 1, 2, 10, 11], operator: 'eq', value: 2, colorIndex: 0 },
      { id: 'ch4_chest_cg_1', cells: [34, 35, 44, 45], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_chest_cg_2', cells: [62, 63, 72, 73], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_chest_cg_3', cells: [86, 87, 96, 97], operator: 'eq', value: 2, colorIndex: 0 },
    ],
  },
  ch4_owl: {
    difficulty: { maxTier: 2, label: 'Clever' },
    cages: [
      { id: 'ch4_owl_cg_0', cells: [1, 2, 11, 12], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_owl_cg_1', cells: [7, 8, 17, 18], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_owl_cg_2', cells: [44, 45, 54, 55], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_owl_cg_3', cells: [83, 84, 93, 94], operator: 'eq', value: 3, colorIndex: 0 },
      { id: 'ch4_owl_cg_4', cells: [85, 86, 95, 96], operator: 'eq', value: 3, colorIndex: 1 },
    ],
  },
  ch4_lighthouse: {
    difficulty: { maxTier: 3, label: 'Tricky' },
    cages: [
      { id: 'ch4_lighthouse_cg_0', cells: [24, 25, 36, 37], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_lighthouse_cg_1', cells: [34, 35, 46, 47], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_lighthouse_cg_2', cells: [52, 53, 64, 65], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_lighthouse_cg_3', cells: [75, 76, 87, 88], operator: 'eq', value: 4, colorIndex: 1 },
    ],
  },
  ch4_crown: {
    difficulty: { maxTier: 3, label: 'Tricky' },
    cages: [
      { id: 'ch4_crown_cg_0', cells: [1, 2, 13, 14], operator: 'eq', value: 3, colorIndex: 0 },
      { id: 'ch4_crown_cg_1', cells: [9, 10, 21, 22], operator: 'eq', value: 3, colorIndex: 0 },
      { id: 'ch4_crown_cg_2', cells: [41, 42, 53, 54], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_crown_cg_3', cells: [86, 87, 98, 99], operator: 'eq', value: 4, colorIndex: 0 },
    ],
  },
  ch4_alchemist: {
    difficulty: { maxTier: 3, label: 'Tricky' },
    cages: [
      { id: 'ch4_alchemist_cg_0', cells: [28, 40, 41], operator: 'eq', value: 2, colorIndex: 0 },
      { id: 'ch4_alchemist_cg_1', cells: [36, 48, 49], operator: 'eq', value: 2, colorIndex: 0 },
      { id: 'ch4_alchemist_cg_2', cells: [66, 67, 79, 80], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_alchemist_cg_3', cells: [74, 75, 87, 88], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_alchemist_cg_4', cells: [109, 110, 122, 123], operator: 'eq', value: 4, colorIndex: 0 },
    ],
  },
  ch4_astral_clock: {
    difficulty: { maxTier: 4, label: 'Expert' },
    cages: [
      { id: 'ch4_astral_clock_cg_0', cells: [28, 29, 41, 42], operator: 'eq', value: 3, colorIndex: 0 },
      { id: 'ch4_astral_clock_cg_1', cells: [35, 36, 48, 49], operator: 'eq', value: 3, colorIndex: 0 },
      { id: 'ch4_astral_clock_cg_2', cells: [73, 74, 86, 87], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_astral_clock_cg_3', cells: [119, 120, 132, 133], operator: 'eq', value: 3, colorIndex: 0 },
      { id: 'ch4_astral_clock_cg_4', cells: [125, 126, 138, 139], operator: 'eq', value: 1, colorIndex: 0 },
    ],
  },
  ch4_rose_window: {
    difficulty: { maxTier: 4, label: 'Expert' },
    cages: [
      { id: 'ch4_rose_window_cg_0', cells: [30, 31, 44, 45], operator: 'eq', value: 3, colorIndex: 0 },
      { id: 'ch4_rose_window_cg_1', cells: [46, 47, 60, 61], operator: 'eq', value: 3, colorIndex: 1 },
      { id: 'ch4_rose_window_cg_2', cells: [75, 76, 89, 90], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_rose_window_cg_3', cells: [117, 118, 131, 132], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_rose_window_cg_4', cells: [145, 146, 159, 160], operator: 'eq', value: 3, colorIndex: 1 },
    ],
  },
  ch4_astrolabe: {
    difficulty: { maxTier: 5, label: 'Grandmaster' },
    cages: [
      { id: 'ch4_astrolabe_cg_0', cells: [15, 16, 27, 28], operator: 'eq', value: 3, colorIndex: 0 },
      { id: 'ch4_astrolabe_cg_1', cells: [38, 39, 50, 51], operator: 'eq', value: 1, colorIndex: 1 },
      { id: 'ch4_astrolabe_cg_2', cells: [65, 66, 77, 78], operator: 'eq', value: 4, colorIndex: 0 },
      { id: 'ch4_astrolabe_cg_3', cells: [100, 101, 112, 113], operator: 'eq', value: 1, colorIndex: 0 },
    ],
  },

  // Chapter 5 (12)
  ch5_swan: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch5_sprout: { difficulty: { maxTier: 2, label: 'Clever' } },
  ch5_coral: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch5_anchor: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch5_cactus: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch5_bonsai: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch5_seahorse: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch5_stag: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch5_world_tree: { difficulty: { maxTier: 4, label: 'Expert' } },
  ch5_dragon: {
    difficulty: { maxTier: 4, label: 'Expert' },
    cages: [
      { id: 'ch5_dragon_cg_0', cells: [112, 100, 124], operator: 'eq', value: 2, colorIndex: 0 },
    ],
  },
  ch5_kraken: { difficulty: { maxTier: 5, label: 'Grandmaster' } },
  ch7_torus_atoll: {
    difficulty: { maxTier: 5, label: 'Grandmaster' },
    cages: [
      { id: 'ch7_torus_atoll_cg_0', cells: [0, 90], operator: 'eq', value: 1, colorIndex: 0 },
    ],
  },

  // Chapter 6 (12)
  ch6_tea: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch6_sun_moon: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch6_key_lock: { difficulty: { maxTier: 1, label: 'Gentle' } },
  ch6_twin_koi: {
    difficulty: { maxTier: 3, label: 'Tricky' },
    cages: [
      { id: 'ch6_twin_koi_cg_0', cells: [1, 9, 0], operator: 'eq', value: 2, colorIndex: 0 },
      { id: 'ch6_twin_koi_cg_1', cells: [8, 16], operator: 'eq', value: 1, colorIndex: 1 },
    ],
  },
  ch6_butterflies: { difficulty: { maxTier: 2, label: 'Clever' } },
  ch6_sailboat_gull: { difficulty: { maxTier: 2, label: 'Clever' } },
  ch6_crowns: { difficulty: { maxTier: 2, label: 'Clever' } },
  ch6_alpine: { difficulty: { maxTier: 3, label: 'Tricky' } },
  ch6_shrine_torii: { difficulty: { maxTier: 4, label: 'Expert' } },
  ch6_phoenix_frost: {
    difficulty: { maxTier: 4, label: 'Expert' },
    cages: [
      { id: 'ch6_phoenix_frost_cg_0', cells: [115, 105, 114], operator: 'eq', value: 0, colorIndex: 0 },
      { id: 'ch6_phoenix_frost_cg_1', cells: [116, 106, 126], operator: 'eq', value: 1, colorIndex: 1 },
      { id: 'ch6_phoenix_frost_cg_2', cells: [168, 158, 178], operator: 'eq', value: 2, colorIndex: 0 },
    ],
  },
  ch6_bridge_moon: { difficulty: { maxTier: 5, label: 'Grandmaster' } },
  ch6_celestial_dragons: {
    difficulty: { maxTier: 5, label: 'Grandmaster' },
    cages: [
      { id: 'ch6_celestial_dragons_cg_0', cells: [138, 127, 149], operator: 'eq', value: 0, colorIndex: 0 },
    ],
  },
};
