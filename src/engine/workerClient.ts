import {
  BoardAssistTelemetry,
  EligramLevel,
  SolverReport,
  TopologySpec,
} from '../types/eligram';
import {
  analyzeBoardAssist,
  solvePuzzle,
  synthesizeCageRescue,
} from './solver';
import { CageConstraint } from '../types/eligram';

let workerInstance: Worker | null = null;
let nextReqId = 1;
const pending = new Map<
  number,
  { resolve: (val: unknown) => void; reject: (err: unknown) => void }
>();

function getWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  if (!workerInstance) {
    try {
      workerInstance = new Worker(
        new URL('./solver.worker.ts', import.meta.url),
        { type: 'module' }
      );
      workerInstance.onmessage = (e) => {
        const { id, ok, result, error } = e.data;
        const entry = pending.get(id);
        if (!entry) return;
        pending.delete(id);
        if (ok) entry.resolve(result);
        else entry.reject(new Error(error));
      };
    } catch {
      workerInstance = null;
    }
  }
  return workerInstance;
}

function callWorker<T>(payload: Record<string, unknown>, fallback: () => T): Promise<T> {
  const w = getWorker();
  if (!w) {
    return Promise.resolve(fallback());
  }
  const id = nextReqId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
    });
    w.postMessage({ id, ...payload });
  });
}

export function requestBoardAssist(
  level: EligramLevel,
  playerCells: number[]
): Promise<BoardAssistTelemetry> {
  return callWorker(
    { type: 'assist', level, playerCells },
    () => analyzeBoardAssist(level, playerCells)
  );
}

export function requestSolveLevel(
  level: EligramLevel,
  initialBoard?: number[]
): Promise<SolverReport> {
  return callWorker(
    { type: 'solve', level, initialBoard },
    () => solvePuzzle(level, initialBoard, 5)
  );
}

export function requestCageRescue(
  topology: TopologySpec,
  solutionBits: number[],
  rules?: { singleIsland?: boolean; forbid2x2Filled?: boolean }
): Promise<{
  solved: boolean;
  cages: CageConstraint[];
  report: SolverReport;
  ambiguousBefore: number[];
}> {
  return callWorker(
    { type: 'cage_rescue', topology, solutionBits, rules },
    () => synthesizeCageRescue(topology, solutionBits, rules)
  );
}
