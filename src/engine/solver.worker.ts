import { EligramLevel, TopologySpec } from '../types/eligram';
import {
  analyzeBoardAssist,
  solvePuzzle,
  synthesizeCageRescue,
} from './solver';

export type SolverWorkerRequest =
  | { id: number; type: 'solve'; level: EligramLevel; initialBoard?: number[] }
  | { id: number; type: 'assist'; level: EligramLevel; playerCells: number[] }
  | {
      id: number;
      type: 'cage_rescue';
      topology: TopologySpec;
      solutionBits: number[];
      rules?: { singleIsland?: boolean; forbid2x2Filled?: boolean };
    };

self.onmessage = (e: MessageEvent<SolverWorkerRequest>) => {
  const msg = e.data;
  try {
    if (msg.type === 'solve') {
      const result = solvePuzzle(msg.level, msg.initialBoard, 5);
      self.postMessage({ id: msg.id, ok: true, result });
    } else if (msg.type === 'assist') {
      const result = analyzeBoardAssist(msg.level, msg.playerCells);
      self.postMessage({ id: msg.id, ok: true, result });
    } else if (msg.type === 'cage_rescue') {
      const result = synthesizeCageRescue(msg.topology, msg.solutionBits, msg.rules);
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
