import {
  BoardAssistTelemetry,
  CageConstraint,
  EligramLevel,
  SolverReport,
  TopologySpec,
} from '../types/eligram';
import type {
  GeneratableMode,
  GeneratePuzzleOptions,
} from './arenaMeta';

let workerInstance: Worker | null = null;
let nextReqId = 1;
let sentAssistLevelKey = '';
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

function callWorker<T>(
  payload: Record<string, unknown>,
  fallback: () => Promise<T>
): Promise<T> {
  const w = getWorker();
  if (!w) {
    return fallback();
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

function stripLevelForWorker(level: EligramLevel): EligramLevel {
  if (!level.reveal && !level.encryptedReveal) return level;
  return {
    ...level,
    reveal: undefined,
    encryptedReveal: undefined,
  };
}

export function requestBoardAssist(
  level: EligramLevel,
  playerCells: number[]
): Promise<BoardAssistTelemetry> {
  const levelKey = `${level.id}:${level.solutionHash}:${level.cages.length}`;
  const includeLevel = sentAssistLevelKey !== levelKey;
  if (includeLevel) {
    sentAssistLevelKey = levelKey;
  }
  return callWorker(
    {
      type: 'assist',
      levelKey,
      level: includeLevel ? stripLevelForWorker(level) : undefined,
      playerCells,
    },
    async () => {
      const { analyzeBoardAssist } = await import('./solver');
      return analyzeBoardAssist(level, playerCells);
    }
  );
}

export function requestSolveLevel(
  level: EligramLevel,
  initialBoard?: number[]
): Promise<SolverReport> {
  return callWorker(
    { type: 'solve', level: stripLevelForWorker(level), initialBoard },
    async () => {
      const { solvePuzzle } = await import('./solver');
      return solvePuzzle(level, initialBoard, 5);
    }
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
    async () => {
      const { synthesizeCageRescue } = await import('./solver');
      return synthesizeCageRescue(topology, solutionBits, rules);
    }
  );
}

export function requestGeneratedPuzzle(
  options: GeneratePuzzleOptions
): Promise<{
  level: EligramLevel;
  seedCode: string;
  resolvedMode: GeneratableMode;
}> {
  return callWorker({ type: 'generate_puzzle', options }, async () => {
    const { generateVerifiedPuzzle } = await import('./puzzleGenerator');
    return generateVerifiedPuzzle(options);
  });
}
