import { EligramLevel, TopologySpec } from '../types/eligram';
import {
  analyzeBoardAssist,
  solvePuzzle,
  synthesizeCageRescue,
} from './solver';
import {
  GeneratePuzzleOptions,
  generateVerifiedPuzzle,
} from './puzzleGenerator';

let cachedAssistKey = '';
let cachedAssistLevel: EligramLevel | null = null;

export type SolverWorkerRequest =
  | { id: number; type: 'solve'; level: EligramLevel; initialBoard?: number[] }
  | {
      id: number;
      type: 'assist';
      levelKey: string;
      level?: EligramLevel;
      playerCells: number[];
    }
  | {
      id: number;
      type: 'cage_rescue';
      topology: TopologySpec;
      solutionBits: number[];
      rules?: { singleIsland?: boolean; forbid2x2Filled?: boolean };
    }
  | {
      id: number;
      type: 'generate_puzzle';
      options: GeneratePuzzleOptions;
    };

self.onmessage = (e: MessageEvent<SolverWorkerRequest>) => {
  const msg = e.data;
  try {
    if (msg.type === 'solve') {
      const result = solvePuzzle(msg.level, msg.initialBoard, 5);
      self.postMessage({ id: msg.id, ok: true, result });
    } else if (msg.type === 'assist') {
      if (msg.level) {
        cachedAssistKey = msg.levelKey;
        cachedAssistLevel = msg.level;
      }
      if (!cachedAssistLevel || cachedAssistKey !== msg.levelKey) {
        throw new Error('Missing cached level in worker.');
      }
      const result = analyzeBoardAssist(cachedAssistLevel, msg.playerCells);
      self.postMessage({ id: msg.id, ok: true, result });
    } else if (msg.type === 'cage_rescue') {
      const result = synthesizeCageRescue(msg.topology, msg.solutionBits, msg.rules);
      self.postMessage({ id: msg.id, ok: true, result });
    } else if (msg.type === 'generate_puzzle') {
      const result = generateVerifiedPuzzle(msg.options);
      self.postMessage({ id: msg.id, ok: true, result });
    }
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
