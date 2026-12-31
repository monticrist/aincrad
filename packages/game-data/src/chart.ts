/**
 * Where the places of a floor lie on its chart: percent from the west and from the north. Only a drawing: how long a walk
 * takes stands with the roads (floors.ts). Server-only, a place goes to the browser once the account knows it.
 *
 * What is told of the floors decides the directions (C28, C36, C37, A44): the Town of Beginnings at the southern edge, the forest
 * of Horunka in the west with Razel to the south-west of it, Medai past the mountains in the east, the plain and Tolbana to the
 * north, the labyrinth beyond. The rest is ours. `chart.test.ts` keeps the names from lying on each other.
 */
export const CHART: Record<string, { x: number; y: number }> = {
  'f1-town-of-beginnings': { x: 58, y: 86 },
  'f1-west-field': { x: 35, y: 80 }, 'f1-wind-grassland': { x: 13, y: 82 }, 'f1-razel': { x: 12, y: 66 }, 'f1-barren-terrace': { x: 14, y: 50 },
  'f1-horunka-forest': { x: 38, y: 60 }, 'f1-horunka': { x: 35, y: 43 }, 'f1-nepent-grove': { x: 13, y: 34 },
  'f1-north-plain': { x: 58, y: 70 }, 'f1-fallen-keep': { x: 61, y: 55 }, 'f1-windmill-vale': { x: 46, y: 27 }, 'f1-tolbana': { x: 36, y: 13 },
  'f1-labyrinth-outskirts': { x: 60, y: 11 }, 'f1-labyrinth-halls': { x: 84, y: 4 },
  'f1-east-pass': { x: 80, y: 82 }, 'f1-dim-mine': { x: 90, y: 68 }, 'f1-lamp-dell': { x: 91, y: 53 }, 'f1-medai': { x: 77, y: 46 },
  'f1-reed-marsh': { x: 71, y: 31 }, 'f1-mist-lake': { x: 90, y: 35 }, 'f1-reed-ferry': { x: 87, y: 19 },

  'f2-urbus': { x: 20, y: 50 }, 'f2-ledge-wood': { x: 24, y: 72 }, 'f2-savanna': { x: 44, y: 56 }, 'f2-marome': { x: 52, y: 78 }, 'f2-east-crags': { x: 68, y: 60 },
  'f2-mesa-top': { x: 12, y: 30 }, 'f2-white-hollow': { x: 34, y: 34 }, 'f2-echo-cave': { x: 49, y: 41 }, 'f2-wet-pasture': { x: 34, y: 89 },
  'f2-horn-gorge': { x: 72, y: 38 }, 'f2-arena': { x: 58, y: 8 }, 'f2-taran': { x: 54, y: 24 }, 'f2-labyrinth': { x: 80, y: 14 },

  'f3-zumfut': { x: 40, y: 84 }, 'f3-mist': { x: 46, y: 62 }, 'f3-goat-ridge': { x: 18, y: 70 }, 'f3-kiln-hollow': { x: 17, y: 48 },
  'f3-thicket': { x: 52, y: 38 }, 'f3-breathing-marsh': { x: 80, y: 56 }, 'f3-dessel': { x: 78, y: 32 }, 'f3-labyrinth': { x: 56, y: 12 },

  'f4-rovia': { x: 20, y: 62 }, 'f4-bear-wood': { x: 45, y: 53 }, 'f4-otter-rapids': { x: 38, y: 80 }, 'f4-sluice-dell': { x: 64, y: 82 },
  'f4-crescent-lake': { x: 80, y: 60 }, 'f4-sunken': { x: 50, y: 28 }, 'f4-usco': { x: 80, y: 35 }, 'f4-labyrinth': { x: 68, y: 10 },

  'f5-karluin': { x: 78, y: 62 }, 'f5-undercity': { x: 53, y: 58 }, 'f5-root-stairs': { x: 74, y: 84 }, 'f5-moss-wall': { x: 46, y: 82 },
  'f5-niche-lane': { x: 22, y: 60 }, 'f5-stone-hall': { x: 48, y: 33 }, 'f5-mananarena': { x: 19, y: 35 }, 'f5-labyrinth': { x: 34, y: 11 },
};
