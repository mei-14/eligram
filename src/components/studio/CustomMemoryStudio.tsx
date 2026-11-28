import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AssistProfile,
  CageConstraint,
  EligramLevel,
  LevelProgress,
  PixelArtReveal,
  SolverReport,
  TopologySpec,
} from '../../types/eligram';
import {
  buildTopologyGraph,
  computeSolutionHash,
  deriveStandardLines,
} from '../../engine/topology';
import {
  requestCageRescue,
  requestSolveLevel,
} from '../../engine/workerClient';
import {
  encryptRevealWithSolution,
  serializeGiftPack,
} from '../../crypto/giftVault';
import {
  getSavedCreatorNickname,
  publishLevelToCommunity,
} from '../../services/communityService';
import { formatClock } from '../../utils/mastery';
import { PuzzleWorkspace } from '../workspace/PuzzleWorkspace';
import { PixelArtRevealView } from '../reveal/PixelArtRevealModal';
import {
  ArrowLeft,
  Upload,
  Wand2,
  ShieldCheck,
  AlertTriangle,
  Download,
  Save,
  Play,
  Paintbrush,
  Sparkles,
  Grid2x2X,
  Trash2,
  Globe,
  CheckCircle2,
  KeyRound,
  X,
  Copy,
  Check,
} from 'lucide-react';

interface CustomMemoryStudioProps {
  existingCustomLevels: EligramLevel[];
  editingLevel?: EligramLevel;
  assistProfile: AssistProfile;
  seenTutorials: string[];
  onMarkTutorialSeen: (cat: string) => void;
  onChangeAssistProfile: (p: AssistProfile) => void;
  onSaveCustomLevel: (level: EligramLevel, playImmediately: boolean) => void;
  onSaveLevelProgress: (levelId: string, progress: LevelProgress) => void;
  onOpenCommunityVault: () => void;
  onBack: () => void;
}

const SWATCH_PALETTE = [
  '#FAF8F5',
  '#1C1917',
  '#E11D48',
  '#FB7185',
  '#F59E0B',
  '#FDE047',
  '#10B981',
  '#0D9488',
  '#0284C7',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#78350F',
  '#D6D3D1',
];

function tierLabel(tier: number): 'Gentle' | 'Clever' | 'Tricky' | 'Expert' | 'Grandmaster' {
  if (tier <= 1) return 'Gentle';
  if (tier === 2) return 'Clever';
  if (tier === 3) return 'Tricky';
  if (tier === 4) return 'Expert';
  return 'Grandmaster';
}

export const CustomMemoryStudio: React.FC<CustomMemoryStudioProps> = ({
  existingCustomLevels,
  editingLevel,
  assistProfile,
  seenTutorials,
  onMarkTutorialSeen,
  onChangeAssistProfile,
  onSaveCustomLevel,
  onSaveLevelProgress,
  onOpenCommunityVault,
  onBack,
}) => {
  const initSize =
    editingLevel && editingLevel.topology.kind === 'square'
      ? editingLevel.topology.width
      : 15;

  const [gridSize, setGridSize] = useState<number>(initSize);
  const [wrapTorus, setWrapTorus] = useState<boolean>(
    editingLevel && editingLevel.topology.kind === 'square'
      ? !!(editingLevel.topology.wrapX || editingLevel.topology.wrapY)
      : false
  );
  const [forbid2x2, setForbid2x2] = useState<boolean>(
    !!editingLevel?.rules.forbid2x2Filled
  );

  const [maskBits, setMaskBits] = useState<number[]>(() => {
    if (editingLevel?.reveal) {
      return editingLevel.reveal.colorGrid.map((c) => (c > 0 ? 1 : 0));
    }
    const N = 15;
    const arr = Array(N * N).fill(0);
    const coords = [
      [3, 3], [3, 4], [3, 10], [3, 11],
      [4, 2], [4, 3], [4, 4], [4, 5], [4, 9], [4, 10], [4, 11], [4, 12],
      [5, 2], [5, 3], [5, 4], [5, 5], [5, 6], [5, 8], [5, 9], [5, 10], [5, 11], [5, 12],
      [6, 2], [6, 3], [6, 4], [6, 5], [6, 6], [6, 7], [6, 8], [6, 9], [6, 10], [6, 11], [6, 12],
      [7, 3], [7, 4], [7, 5], [7, 6], [7, 7], [7, 8], [7, 9], [7, 10], [7, 11],
      [8, 4], [8, 5], [8, 6], [8, 7], [8, 8], [8, 9], [8, 10],
      [9, 5], [9, 6], [9, 7], [9, 8], [9, 9],
      [10, 6], [10, 7], [10, 8],
      [11, 7],
    ];
    coords.forEach(([r, c]) => {
      arr[r * N + c] = 1;
    });
    return arr;
  });

  const [palette, setPalette] = useState<string[]>(
    () => editingLevel?.reveal?.palette ?? SWATCH_PALETTE
  );
  const [colorGrid, setColorGrid] = useState<number[]>(() =>
    editingLevel?.reveal
      ? [...editingLevel.reveal.colorGrid]
      : maskBits.map((b) => (b === 1 ? 2 : 0))
  );
  const [selectedColorIdx, setSelectedColorIdx] = useState<number>(2);
  const [editLayer, setEditLayer] = useState<'mask' | 'color'>('mask');

  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(
    () => editingLevel?.reveal?.referencePhotoDataUrl
  );
  const [threshold, setThreshold] = useState<number>(132);
  const [invertPhoto, setInvertPhoto] = useState<boolean>(false);
  const rawImageRef = useRef<HTMLImageElement | null>(null);
  const photoSampledColorsRef = useRef<number[] | null>(null);
  const [customBrushOverride, setCustomBrushOverride] = useState<boolean>(false);

  const [rescueCages, setRescueCages] = useState<CageConstraint[]>(
    () => editingLevel?.cages ?? []
  );
  const [solverReport, setSolverReport] = useState<SolverReport | null>(null);
  const [isRescuing, setIsRescuing] = useState<boolean>(false);

  // Polaroid Metadata
  const [title, setTitle] = useState<string>(
    editingLevel?.reveal?.title ?? 'Untitled Puzzle'
  );
  const [collection] = useState<string>(
    editingLevel?.reveal?.collection ?? 'Custom Puzzles'
  );
  const [dateStr, setDateStr] = useState<string>(
    editingLevel?.reveal?.date ?? ''
  );
  const [locationStr, setLocationStr] = useState<string>(
    editingLevel?.reveal?.location ?? ''
  );
  const [note, setNote] = useState<string>(editingLevel?.reveal?.note ?? '');
  const [exportStatus, setExportStatus] = useState<string>('');

  // Creator Verification & Community Vault Publishing state
  const [verifiedStamp, setVerifiedStamp] = useState<{
    fingerprint: string;
    clearSeconds: number;
  } | null>(null);
  const [isPlaytestingVerify, setIsPlaytestingVerify] = useState<boolean>(false);
  const [showPublishModal, setShowPublishModal] = useState<boolean>(false);
  const [publicClueTitle, setPublicClueTitle] = useState<string>('');
  const [creatorName, setCreatorName] = useState<string>(() =>
    getSavedCreatorNickname()
  );
  const [creatorPin, setCreatorPin] = useState<string>('');
  const [parSecondsInput, setParSecondsInput] = useState<number>(120);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [publishError, setPublishError] = useState<string>('');
  const [publishedResult, setPublishedResult] = useState<{
    shortCode: string;
    parSeconds: number;
    isVerified: boolean;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  const paintingRef = useRef<{ active: boolean; paintVal: number } | null>(null);

  const topology: TopologySpec = useMemo(
    () => ({
      kind: 'square',
      width: gridSize,
      height: gridSize,
      wrapX: wrapTorus,
      wrapY: wrapTorus,
    }),
    [gridSize, wrapTorus]
  );

  const topologyGraph = useMemo(() => buildTopologyGraph(topology), [topology]);

  const cageCellSet = useMemo(
    () => new Set(rescueCages.flatMap((cg) => cg.cells)),
    [rescueCages]
  );

  // Detect direct 2x2 solid blocks inside the artwork itself when forbid2x2 is checked
  const artwork2x2ViolationCells = useMemo(() => {
    const bad = new Set<number>();
    if (!forbid2x2) return bad;
    for (const quad of topologyGraph.quads2x2) {
      if (quad.every((idx) => maskBits[idx] === 1)) {
        quad.forEach((idx) => bad.add(idx));
      }
    }
    return bad;
  }, [forbid2x2, topologyGraph, maskBits]);

  const handleAutoCarve2x2Pools = () => {
    const nextMask = [...maskBits];
    const nextColor = [...colorGrid];
    for (const quad of topologyGraph.quads2x2) {
      if (quad.every((idx) => nextMask[idx] === 1)) {
        // Carve bottom-right cell of the 2x2 pool to break the solid block minimally
        const carveIdx = quad[3];
        nextMask[carveIdx] = 0;
        nextColor[carveIdx] = 0;
      }
    }
    setMaskBits(nextMask);
    setColorGrid(nextColor);
    setRescueCages([]);
  };

  const rasterizeLoadedImage = (
    img: HTMLImageElement,
    N: number,
    thresh: number,
    inv: boolean
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = N;
    canvas.height = N;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const minSide = Math.min(img.width, img.height);
    const sx = (img.width - minSide) / 2;
    const sy = (img.height - minSide) / 2;
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, N, N);

    const imgData = ctx.getImageData(0, 0, N, N).data;
    const nextMask = Array(N * N).fill(0);
    const dynPalette: string[] = ['#FAF8F5', '#1C1917', '#A8A29E'];
    const colorMap = new Map<string, number>([
      ['#FAF8F5', 0],
      ['#1C1917', 1],
      ['#A8A29E', 2],
    ]);
    const sampledIndices = Array(N * N).fill(1);
    const nextColors = Array(N * N).fill(0);

    for (let i = 0; i < N * N; i++) {
      const r = imgData[i * 4];
      const g = imgData[i * 4 + 1];
      const b = imgData[i * 4 + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const filled = inv ? lum >= thresh : lum < thresh;
      nextMask[i] = filled ? 1 : 0;

      let hex: string;
      if (r > 232 && g > 228 && b > 220) {
        hex = '#A8A29E';
      } else {
        const qr = Math.round(r / 32) * 32;
        const qg = Math.round(g / 32) * 32;
        const qb = Math.round(b / 32) * 32;
        hex =
          '#' +
          [qr, qg, qb]
            .map((v) => Math.min(255, v).toString(16).padStart(2, '0'))
            .join('')
            .toUpperCase();
      }

      let pIdx = colorMap.get(hex);
      if (pIdx === undefined) {
        pIdx = dynPalette.length;
        dynPalette.push(hex);
        colorMap.set(hex, pIdx);
      }
      sampledIndices[i] = pIdx;
      nextColors[i] = filled ? pIdx : 0;
    }

    photoSampledColorsRef.current = sampledIndices;
    setCustomBrushOverride(false);
    setSelectedColorIdx(1);
    setPalette(dynPalette);
    setMaskBits(nextMask);
    setColorGrid(nextColors);
    setRescueCages([]);
  };

  const handleChangeGridSize = (newSize: number) => {
    setGridSize(newSize);
    setRescueCages([]);
    if (rawImageRef.current) {
      rasterizeLoadedImage(rawImageRef.current, newSize, threshold, invertPhoto);
    } else {
      photoSampledColorsRef.current = null;
      setMaskBits(Array(newSize * newSize).fill(0));
      setColorGrid(Array(newSize * newSize).fill(0));
    }
  };

  const handleClearCanvas = () => {
    rawImageRef.current = null;
    photoSampledColorsRef.current = null;
    setPhotoDataUrl(undefined);
    setRescueCages([]);
    setMaskBits(Array(gridSize * gridSize).fill(0));
    setColorGrid(Array(gridSize * gridSize).fill(0));
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        rawImageRef.current = img;
        const thumb = document.createElement('canvas');
        thumb.width = 256;
        thumb.height = 256;
        const tctx = thumb.getContext('2d');
        if (tctx) {
          const m = Math.min(img.width, img.height);
          tctx.drawImage(
            img,
            (img.width - m) / 2,
            (img.height - m) / 2,
            m,
            m,
            0,
            0,
            256,
            256
          );
          setPhotoDataUrl(thumb.toDataURL('image/jpeg', 0.82));
        }
        rasterizeLoadedImage(img, gridSize, threshold, invertPhoto);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const draftLevel: EligramLevel = useMemo(() => {
    const lines = deriveStandardLines(topology, maskBits);
    const syncedColorGrid = maskBits.map((b, i) =>
      b === 1 ? (colorGrid[i] > 0 ? colorGrid[i] : 1) : 0
    );
    const reveal: PixelArtReveal = {
      title: title || 'Untitled Keepsake',
      collection: collection || 'Personal Keepsakes',
      date: dateStr || undefined,
      location: locationStr || undefined,
      note: note || undefined,
      palette,
      colorGrid: syncedColorGrid,
      referencePhotoDataUrl: photoDataUrl,
    };
    const humanDiff = solverReport?.humanDifficulty ?? {
      maxTier: 3 as const,
      label: 'Tricky' as const,
    };
    return {
      id: editingLevel?.id ?? `custom_${Date.now()}`,
      chapterId: 'ch7_keepsakes',
      order: editingLevel?.order ?? existingCustomLevels.length + 1,
      titlePreview: title || 'Custom Keepsake',
      modeTag: wrapTorus ? 'torus' : 'custom_keepsake',
      topology,
      cellCount: gridSize * gridSize,
      lines,
      cages: rescueCages,
      rules: {
        forbid2x2Filled: forbid2x2 || undefined,
      },
      difficulty: humanDiff,
      solutionHash: computeSolutionHash(maskBits),
      reveal,
    };
  }, [
    editingLevel?.id,
    editingLevel?.order,
    topology,
    maskBits,
    rescueCages,
    forbid2x2,
    wrapTorus,
    gridSize,
    title,
    collection,
    dateStr,
    locationStr,
    note,
    palette,
    colorGrid,
    photoDataUrl,
    existingCustomLevels.length,
    solverReport?.humanDifficulty,
  ]);

  const isFirstAuditRef = useRef<boolean>(true);

  useEffect(() => {
    if (artwork2x2ViolationCells.size > 0) {
      setSolverReport(null);
      return;
    }
    let cancelled = false;
    if (isFirstAuditRef.current) {
      isFirstAuditRef.current = false;
      requestSolveLevel(draftLevel).then((rep) => {
        if (!cancelled) setSolverReport(rep);
      });
      return () => {
        cancelled = true;
      };
    }
    const timer = setTimeout(() => {
      requestSolveLevel(draftLevel).then((rep) => {
        if (!cancelled) setSolverReport(rep);
      });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [maskBits, topology, rescueCages, forbid2x2, artwork2x2ViolationCells.size]);

  const ambiguousIndices = useMemo(() => {
    const s = new Set<number>();
    if (
      !solverReport ||
      solverReport.solved ||
      solverReport.contradiction ||
      artwork2x2ViolationCells.size > 0
    ) {
      return s;
    }
    solverReport.board.forEach((v, idx) => {
      if (v === 0) s.add(idx);
    });
    return s;
  }, [solverReport, artwork2x2ViolationCells.size]);

  const handleRunCageRescue = async () => {
    if (artwork2x2ViolationCells.size > 0) return;
    setIsRescuing(true);
    try {
      const res = await requestCageRescue(topology, maskBits, {
        forbid2x2Filled: forbid2x2 || undefined,
      });
      setRescueCages(res.cages);
      setSolverReport(res.report);
    } finally {
      setIsRescuing(false);
    }
  };

  const resolveFillColorForCell = (idx: number): number => {
    if (!customBrushOverride && photoSampledColorsRef.current) {
      return photoSampledColorsRef.current[idx] || 1;
    }
    return selectedColorIdx > 0 ? selectedColorIdx : 1;
  };

  const clearCagesIfAny = () => {
    setRescueCages((prev) => (prev.length === 0 ? prev : []));
  };

  const handleCellDown = (idx: number, e: React.PointerEvent) => {
    e.preventDefault();
    // Right-click always erases/unpaints in both modes!
    if (e.button === 2) {
      paintingRef.current = { active: true, paintVal: 0 };
      setMaskBits((prev) => {
        const cp = [...prev];
        cp[idx] = 0;
        return cp;
      });
      setColorGrid((prev) => {
        const cp = [...prev];
        cp[idx] = 0;
        return cp;
      });
      clearCagesIfAny();
      return;
    }

    if (editLayer === 'mask') {
      const nextVal = maskBits[idx] === 1 ? 0 : 1;
      paintingRef.current = { active: true, paintVal: nextVal };
      setMaskBits((prev) => {
        const cp = [...prev];
        cp[idx] = nextVal;
        return cp;
      });
      setColorGrid((prev) => {
        const cp = [...prev];
        cp[idx] = nextVal === 1 ? resolveFillColorForCell(idx) : 0;
        return cp;
      });
      clearCagesIfAny();
    } else {
      // Reveal Paint: clicking a square that ALREADY has selectedColorIdx toggles it OFF (unpaints it)!
      const isSameActiveColor =
        selectedColorIdx === 0 ||
        (maskBits[idx] === 1 && colorGrid[idx] === selectedColorIdx);
      const targetColor = isSameActiveColor ? 0 : selectedColorIdx;

      paintingRef.current = { active: true, paintVal: targetColor };
      setColorGrid((prev) => {
        const cp = [...prev];
        cp[idx] = targetColor;
        return cp;
      });
      setMaskBits((prev) => {
        const wantBit = targetColor === 0 ? 0 : 1;
        if (prev[idx] === wantBit) return prev;
        const cp = [...prev];
        cp[idx] = wantBit;
        return cp;
      });
      clearCagesIfAny();
    }
  };

  const handleCellEnter = (idx: number) => {
    const st = paintingRef.current;
    if (!st || !st.active) return;
    if (editLayer === 'mask') {
      setMaskBits((prev) => {
        if (prev[idx] === st.paintVal) return prev;
        const cp = [...prev];
        cp[idx] = st.paintVal;
        return cp;
      });
      setColorGrid((prev) => {
        const nextCol = st.paintVal === 1 ? resolveFillColorForCell(idx) : 0;
        if (prev[idx] === nextCol) return prev;
        const cp = [...prev];
        cp[idx] = nextCol;
        return cp;
      });
      clearCagesIfAny();
    } else {
      setColorGrid((prev) => {
        if (prev[idx] === st.paintVal) return prev;
        const cp = [...prev];
        cp[idx] = st.paintVal;
        return cp;
      });
      setMaskBits((prev) => {
        const wantBit = st.paintVal === 0 ? 0 : 1;
        if (prev[idx] === wantBit) return prev;
        const cp = [...prev];
        cp[idx] = wantBit;
        return cp;
      });
      clearCagesIfAny();
    }
  };

  const handleExportEncryptedPack = async () => {
    if (!draftLevel.reveal) return;
    const encryptedReveal = await encryptRevealWithSolution(
      draftLevel.reveal,
      maskBits
    );
    const lockedLevel: EligramLevel = {
      ...draftLevel,
      id: `gift_${Date.now()}`,
      titlePreview: 'Locked Polaroid Keepsake',
      reveal: undefined,
      encryptedReveal,
    };
    const json = serializeGiftPack(title || 'Eligram Keepsake', [lockedLevel]);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'keepsake')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.eligram`;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus('AES-256 Solution-Locked .eligram Gift Pack downloaded!');
    setTimeout(() => setExportStatus(''), 4000);
  };

  const filledCount = maskBits.reduce((s, b) => s + (b === 1 ? 1 : 0), 0);
  const canSave =
    artwork2x2ViolationCells.size === 0 &&
    !!solverReport?.solved &&
    filledCount > 0;
  const cellPx =
    gridSize <= 12 ? 28 : gridSize <= 15 ? 25 : gridSize <= 20 ? 19 : 15;

  const verificationFingerprint = useMemo(
    () =>
      JSON.stringify({
        h: draftLevel.solutionHash,
        t: draftLevel.topology,
        c: draftLevel.cages,
        r: draftLevel.rules,
      }),
    [
      draftLevel.solutionHash,
      draftLevel.topology,
      draftLevel.cages,
      draftLevel.rules,
    ]
  );

  const isCurrentlyVerified =
    canSave && verifiedStamp?.fingerprint === verificationFingerprint;

  const handlePublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || !draftLevel.reveal) return;
    const publishingVerified = isCurrentlyVerified && !!verifiedStamp;
    setPublishError('');
    setIsPublishing(true);
    try {
      // Strip raw camera photo from public cloud upload to keep Community Vault spoiler-free & privacy-safe
      const communityReveal: PixelArtReveal = {
        ...draftLevel.reveal,
        collection: `Community Vault • @${creatorName.trim()}`,
        referencePhotoDataUrl: undefined,
      };
      const encryptedReveal = await encryptRevealWithSolution(
        communityReveal,
        maskBits
      );
      const res = await publishLevelToCommunity({
        draftLevel,
        encryptedReveal,
        publicTitle: publicClueTitle,
        creatorName,
        pin: creatorPin,
        isVerified: publishingVerified,
        creatorClearSeconds: publishingVerified ? verifiedStamp.clearSeconds : 0,
        parSeconds: publishingVerified
          ? Math.max(verifiedStamp.clearSeconds, parSecondsInput)
          : 60,
      });
      if (publishingVerified && verifiedStamp) {
        // Mark this verified community level as solved locally from your 0-hint verification!
        onSaveLevelProgress(`comm_${res.id}`, {
          status: 'solved',
          cells: maskBits.map((b) => (b === 1 ? 1 : 2)),
          whatIfStack: [],
          manualClueStrikes: [],
          elapsedSeconds: verifiedStamp.clearSeconds,
          hintsUsed: 0,
          bestSeconds: verifiedStamp.clearSeconds,
          bestStars: 3,
          solvedAt: new Date().toISOString(),
          unlockedReveal: communityReveal,
        });
      }
      setPublishedResult({
        shortCode: res.shortCode,
        parSeconds: res.parSeconds,
        isVerified: res.isVerified,
      });
    } catch (err) {
      setPublishError(
        err instanceof Error ? err.message : 'Failed to publish level.'
      );
    } finally {
      setIsPublishing(false);
    }
  };

  if (isPlaytestingVerify) {
    return (
      <PuzzleWorkspace
        key={`verify_${verificationFingerprint}`}
        level={draftLevel}
        assistProfile={assistProfile}
        seenTutorials={seenTutorials}
        verificationMode={true}
        onMarkTutorialSeen={onMarkTutorialSeen}
        onChangeAssistProfile={onChangeAssistProfile}
        onSaveProgress={() => {}}
        onBack={() => setIsPlaytestingVerify(false)}
        onVerifiedClear={(clearSeconds) => {
          const recommendedPar = Math.max(
            clearSeconds,
            Math.max(60, Math.ceil((clearSeconds * 1.8) / 15) * 15)
          );
          setVerifiedStamp({
            fingerprint: verificationFingerprint,
            clearSeconds,
          });
          setParSecondsInput(recommendedPar);
          setPublishedResult(null);
          setPublishError('');
          setIsPlaytestingVerify(false);
          setShowPublishModal(true);
        }}
      />
    );
  }

  return (
    <div
      className="min-h-screen bg-[var(--paper-bg)] text-[var(--ink-primary)] flex flex-col"
      onPointerUp={() => {
        paintingRef.current = null;
      }}
    >
      {/* Studio Top Bar */}
      <header className="sticky top-0 z-30 bg-[var(--paper-surface)] border-b border-[var(--paper-border)] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-xl border border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-base font-bold">
              {editingLevel ? 'Edit Custom Puzzle' : 'Custom Memory Studio'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onSaveCustomLevel(draftLevel, false)}
            disabled={!canSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--paper-border)] text-xs font-semibold hover:bg-[var(--paper-elevated)] disabled:opacity-40"
          >
            <Save className="w-3.5 h-3.5" />
            {editingLevel ? 'Update Keepsake' : 'Save to Scrapbook'}
          </button>
          <button
            onClick={() => onSaveCustomLevel(draftLevel, true)}
            disabled={!canSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-semibold disabled:opacity-40"
          >
            <Play className="w-3.5 h-3.5" />
            Save & Test Play
          </button>
        </div>
      </header>

      {/* 3-Column Studio Workbench */}
      <div className="max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Panel: Photo Import & Grid Settings */}
        <div className="lg:col-span-3 space-y-4">
          <div className="rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] p-4 space-y-3">
            <h2 className="text-sm font-bold">1. Photo & Grid Setup</h2>

            <label className="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl border border-dashed border-[var(--accent-primary)] bg-teal-500/5 text-[var(--accent-primary)] text-xs font-semibold cursor-pointer hover:bg-teal-500/10 transition">
              <Upload className="w-4 h-4" />
              Import Photo (Pet, Trip, Memory)
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoUpload}
              />
            </label>

            {rawImageRef.current && (
              <div className="space-y-2 pt-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">Silhouette Threshold</span>
                  <span className="font-mono">{threshold}</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={215}
                  value={threshold}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setThreshold(v);
                    if (rawImageRef.current) {
                      rasterizeLoadedImage(
                        rawImageRef.current,
                        gridSize,
                        v,
                        invertPhoto
                      );
                    }
                  }}
                  className="w-full accent-[var(--accent-primary)]"
                />
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={invertPhoto}
                    onChange={(e) => {
                      const inv = e.target.checked;
                      setInvertPhoto(inv);
                      if (rawImageRef.current) {
                        rasterizeLoadedImage(
                          rawImageRef.current,
                          gridSize,
                          threshold,
                          inv
                        );
                      }
                    }}
                  />
                  Invert light/dark silhouette
                </label>
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <span className="text-xs text-[var(--ink-muted)]">Canvas Dimensions</span>
              <div className="grid grid-cols-5 gap-1">
                {[10, 12, 15, 20, 25].map((sz) => (
                  <button
                    key={sz}
                    onClick={() => handleChangeGridSize(sz)}
                    className={`py-1.5 rounded-lg text-xs font-mono font-semibold border ${
                      gridSize === sz
                        ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)] border-transparent'
                        : 'border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]'
                    }`}
                  >
                    {sz}×{sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[var(--paper-border)] text-xs">
              <span className="font-semibold block">Optional Twist Rules</span>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wrapTorus}
                  onChange={(e) => {
                    setWrapTorus(e.target.checked);
                    setRescueCages([]);
                  }}
                />
                Torus Wrap-Around Edges (↻)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={forbid2x2}
                  onChange={(e) => {
                    setForbid2x2(e.target.checked);
                    setRescueCages([]);
                  }}
                />
                Forbid 2×2 Solid Blocks
              </label>
            </div>
          </div>

          {/* Layer & Color Palette Box */}
          <div className="rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] p-4 space-y-3">
            <h2 className="text-sm font-bold">2. Pixel Sculptor & Reveal Colors</h2>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <button
                onClick={() => setEditLayer('mask')}
                className={`py-1.5 px-2 rounded-lg font-semibold flex items-center justify-center gap-1 ${
                  editLayer === 'mask'
                    ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)]'
                    : 'bg-[var(--paper-elevated)] text-[var(--ink-muted)]'
                }`}
              >
                <Grid2x2X className="w-3.5 h-3.5" />
                1-Bit Logic Mask
              </button>
              <button
                onClick={() => setEditLayer('color')}
                className={`py-1.5 px-2 rounded-lg font-semibold flex items-center justify-center gap-1 ${
                  editLayer === 'color'
                    ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)]'
                    : 'bg-[var(--paper-elevated)] text-[var(--ink-muted)]'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5" />
                Reveal Paint
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {palette.slice(1, 29).map((hex, offset) => {
                const i = offset + 1;
                return (
                  <button
                    key={`${hex}_${i}`}
                    onClick={() => {
                      setSelectedColorIdx(i);
                      setCustomBrushOverride(true);
                      setEditLayer('color');
                    }}
                    style={{ backgroundColor: hex }}
                    className={`w-6 h-6 rounded-md border flex items-center justify-center ${
                      selectedColorIdx === i
                        ? 'ring-2 ring-[var(--accent-primary)] scale-110'
                        : 'border-stone-300 dark:border-zinc-700'
                    }`}
                    title={hex}
                  />
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
              Tip: Click a painted square again (or right-click) to unpaint it!
            </p>
          </div>
        </div>

        {/* Center Panel: Live Canvas + Ambiguity Heatmap + Cage Rescue */}
        <div className="lg:col-span-5 rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] p-4 flex flex-col items-center gap-3.5">
          <div className="w-full flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold">
                {editLayer === 'mask'
                  ? 'Logic Silhouette & Ambiguity Audit'
                  : 'Full-Color Reveal Canvas'}
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Click again to unpaint • Amber = Ambiguous • Red = 2×2 Block
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {rescueCages.length > 0 && (
                <button
                  onClick={() => setRescueCages([])}
                  className="text-xs text-[var(--accent-warm)] underline"
                >
                  Clear {rescueCages.length} Cages
                </button>
              )}
              <button
                onClick={handleClearCanvas}
                disabled={filledCount === 0 && !photoDataUrl}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--paper-border)] text-xs font-semibold text-[var(--ink-muted)] hover:text-rose-600 hover:border-rose-500/40 disabled:opacity-35 transition"
                title="Clear entire canvas"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear All
              </button>
            </div>
          </div>

          {/* Interactive Pixel Canvas */}
          <div
            className="overflow-auto max-w-full py-1 px-2"
            onContextMenu={(e) => e.preventDefault()}
          >
            <div
              className="inline-grid border-2 border-[var(--ink-primary)] select-none touch-none"
              style={{
                gridTemplateColumns: `repeat(${gridSize}, ${cellPx}px)`,
              }}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' || !paintingRef.current?.active)
                  return;
                const hit = document
                  .elementFromPoint(e.clientX, e.clientY)
                  ?.closest('[data-studio-idx]');
                if (!hit) return;
                const idx = Number(hit.getAttribute('data-studio-idx'));
                if (!Number.isNaN(idx)) handleCellEnter(idx);
              }}
            >
              {Array.from({ length: gridSize * gridSize }, (_, idx) => {
                const isFilled = maskBits[idx] === 1;
                const isAmb = ambiguousIndices.has(idx);
                const is2x2Bad = artwork2x2ViolationCells.has(idx);
                const inCage = cageCellSet.has(idx);
                const revColor =
                  isFilled
                    ? palette[colorGrid[idx] > 0 ? colorGrid[idx] : 1] || '#1C1917'
                    : palette[0] || '#FAF8F5';

                return (
                  <div
                    key={idx}
                    data-studio-idx={idx}
                    onPointerDown={(e) => handleCellDown(idx, e)}
                    onPointerEnter={() => handleCellEnter(idx)}
                    style={{
                      width: cellPx,
                      height: cellPx,
                      backgroundColor:
                        editLayer === 'color'
                          ? revColor
                          : isFilled
                          ? 'var(--ink-primary)'
                          : 'var(--paper-surface)',
                    }}
                    className={`relative border border-[var(--paper-grid-minor)] cursor-pointer ${
                      is2x2Bad
                        ? 'ring-2 ring-inset ring-rose-500'
                        : isAmb
                        ? 'ring-2 ring-inset ring-amber-500 animate-pulse'
                        : inCage
                        ? 'ring-1 ring-inset ring-teal-500'
                        : ''
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Zero-Guess Audit Status Banner */}
          <div className="w-full rounded-xl p-3.5 border border-[var(--paper-border)] bg-[var(--paper-elevated)] space-y-2.5">
            {filledCount === 0 ? (
              <div className="text-xs text-[var(--ink-muted)]">
                Draw at least one filled square or import a photo to verify solvability.
              </div>
            ) : artwork2x2ViolationCells.size > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-warm)]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Artwork contains solid 2×2 blocks ({artwork2x2ViolationCells.size} red
                    squares)
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  The <strong>Forbid 2×2 Solid Blocks</strong> rule requires your silhouette
                  itself to have zero 2×2 filled squares. Unpaint 1 square per red block or
                  auto-carve them:
                </p>
                <button
                  onClick={handleAutoCarve2x2Pools}
                  className="w-full py-2 px-3 rounded-xl bg-[var(--accent-warm)] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95 transition"
                >
                  <Wand2 className="w-4 h-4" />
                  Auto-Carve 2×2 Solid Blocks
                </button>
              </div>
            ) : !solverReport ? (
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-muted)]">
                <ShieldCheck className="w-4 h-4 shrink-0 text-[var(--accent-primary)]" />
                <span>Checking zero-guess solvability...</span>
              </div>
            ) : solverReport.solved ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    100% Zero-Guess! ({solverReport.humanDifficulty.label} • Tier{' '}
                    {solverReport.humanDifficulty.maxTier} • {solverReport.waves} waves)
                  </span>
                </div>
                {rescueCages.length > 0 && (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-teal-500/15 text-[var(--accent-primary)]">
                    +{rescueCages.length} Cages
                  </span>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-amber)]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {ambiguousIndices.size} squares have multiple solutions (Switching
                    Ambiguity)
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  Standard clues alone would force a 50/50 guess. Click{' '}
                  <strong>Cage Rescue</strong> to add minimal Killer Cages while keeping your
                  pixel art 100% untouched!
                </p>
                <button
                  onClick={handleRunCageRescue}
                  disabled={isRescuing}
                  className="w-full py-2 px-3 rounded-xl bg-[var(--accent-primary)] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95 transition"
                >
                  <Wand2 className="w-4 h-4" />
                  {isRescuing
                    ? 'Synthesizing Minimal Cages...'
                    : 'Run Cage Rescue (Keep Art 100% Intact)'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Polaroid Preview & Encrypted Gift Pack */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] p-4 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[var(--accent-warm)]" />
              3. Polaroid Keepsake Card
            </h2>

            <div className="flex justify-center py-2">
              <div className="p-2.5 pb-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 shadow text-center max-w-[190px]">
                {draftLevel.reveal && (
                  <PixelArtRevealView
                    level={draftLevel}
                    reveal={draftLevel.reveal}
                    sizePx={160}
                  />
                )}
                <div className="mt-2 text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                  {title || 'Untitled Keepsake'}
                </div>
                {dateStr && (
                  <div className="text-[11px] text-stone-500">{dateStr}</div>
                )}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <input
                type="text"
                placeholder="Memory Title (e.g., Mochi the Cat, Kyoto Trip)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Date (e.g., Oct 2026)"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)]"
                />
                <input
                  type="text"
                  placeholder="Place (e.g., Tokyo)"
                  value={locationStr}
                  onChange={(e) => setLocationStr(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)]"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Personal Polaroid note revealed when solved..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] resize-none"
              />
            </div>

            <button
              onClick={handleExportEncryptedPack}
              disabled={!canSave}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center justify-center gap-2 hover:bg-rose-700 disabled:opacity-40 transition"
            >
              <Download className="w-4 h-4" />
              Export AES-256 Solution-Locked Gift (.eligram)
            </button>

            {exportStatus && (
              <p className="text-xs text-center font-medium text-[var(--accent-primary)]">
                {exportStatus}
              </p>
            )}
          </div>

          {/* 4. Online Community Vault Publishing (Optional 0-Hint Verification) */}
          <div className="rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-[var(--accent-primary)]" />
                4. Publish to Community Vault
              </h2>
              {isCurrentlyVerified && verifiedStamp && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                  <CheckCircle2 className="w-3 h-3" />
                  Verified ({formatClock(verifiedStamp.clearSeconds)})
                </span>
              )}
            </div>

            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              Publish any zero-guess puzzle for everyone to play in-app.{' '}
              <strong>Optional Verification:</strong> Beat your puzzle with{' '}
              <strong>0 hints</strong> first to unlock the{' '}
              <strong>Verified</strong> badge, 3★ stars, and Top 50 Leaderboard!
            </p>

            {!isCurrentlyVerified ? (
              <div className="space-y-2">
                <button
                  onClick={() => setIsPlaytestingVerify(true)}
                  disabled={!canSave}
                  className="w-full py-2.5 px-4 rounded-xl bg-teal-600 text-white text-xs font-bold flex items-center justify-center gap-2 hover:bg-teal-700 disabled:opacity-40 transition"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Verify Playtest (Unlocks ★ & Leaderboard)
                </button>
                <button
                  onClick={() => {
                    setPublishedResult(null);
                    setPublishError('');
                    setShowPublishModal(true);
                  }}
                  disabled={!canSave}
                  className="w-full py-2 px-4 rounded-xl border border-[var(--paper-border)] bg-[var(--paper-elevated)] text-[var(--ink-primary)] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[var(--paper-surface)] disabled:opacity-40 transition"
                >
                  <Globe className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  Publish Unverified (No ★ or Leaderboard)
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  onClick={() => {
                    setPublishedResult(null);
                    setPublishError('');
                    setShowPublishModal(true);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-teal-600 text-white text-xs font-bold flex items-center justify-center gap-2 hover:bg-teal-700 shadow-sm transition"
                >
                  <Globe className="w-4 h-4" />
                  Publish Verified Puzzle to Community
                </button>
                <button
                  onClick={() => setIsPlaytestingVerify(true)}
                  className="w-full py-1.5 px-3 rounded-lg border border-[var(--paper-border)] text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition"
                >
                  Re-run 0-Hint Verification ({formatClock(verifiedStamp!.clearSeconds)})
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Publish to Community Popup Modal (Nickname + Secret PIN + Public Clue Title) */}
      {showPublishModal && canSave && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="max-w-md w-full rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe className="w-5 h-5 text-[var(--accent-primary)]" />
                <h3 className="text-base font-bold">Publish to Community Vault</h3>
              </div>
              <button
                onClick={() => setShowPublishModal(false)}
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {publishedResult ? (
              <div className="space-y-4 py-2 text-center">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-extrabold">
                    Puzzle Live in Community Vault!
                  </h4>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Share your level code so anyone can search and play it directly:
                  </p>
                </div>

                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] font-mono text-base font-black">
                  <span>{publishedResult.shortCode}</span>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(publishedResult.shortCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="p-1 rounded hover:bg-[var(--paper-surface)] text-[var(--accent-primary)]"
                    title="Copy Level Code"
                  >
                    {copiedCode ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <p className="text-[11px] text-[var(--ink-muted)]">
                  {publishedResult.isVerified ? (
                    <>
                      3★ Time Goal:{' '}
                      <strong>{formatClock(publishedResult.parSeconds)}</strong> •{' '}
                    </>
                  ) : (
                    <>Published as Unverified (no stars or leaderboard) • </>
                  )}
                  Keep your Nickname (<strong>@{creatorName.trim()}</strong>) and PIN safe
                  to manage or unpublish anytime.
                </p>

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => setShowPublishModal(false)}
                    className="flex-1 py-2.5 rounded-xl border border-[var(--paper-border)] text-xs font-semibold hover:bg-[var(--paper-elevated)]"
                  >
                    Stay in Studio
                  </button>
                  <button
                    onClick={onOpenCommunityVault}
                    className="flex-1 py-2.5 rounded-xl bg-teal-600 text-white text-xs font-bold hover:bg-teal-700"
                  >
                    Open Community Vault
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handlePublishSubmit} className="space-y-3 text-xs">
                {isCurrentlyVerified && verifiedStamp ? (
                  <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
                    <span className="font-semibold inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      Creator Verified (0 Hints)
                    </span>
                    <span className="font-mono font-bold">
                      {formatClock(verifiedStamp.clearSeconds)}
                    </span>
                  </div>
                ) : (
                  <div className="px-3 py-2.5 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--ink-muted)] leading-snug">
                      Publishing <strong>Unverified</strong> — playable & commentable, with no
                      3★ stars or leaderboard.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPublishModal(false);
                        setIsPlaytestingVerify(true);
                      }}
                      className="shrink-0 px-2.5 py-1 rounded-lg bg-teal-600 text-white text-[11px] font-bold hover:bg-teal-700 transition"
                    >
                      Verify First
                    </button>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-semibold block">
                    Public Clue Title (No Spoilers!)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    placeholder="e.g., Sleepy Whiskers, Midnight Orbit, Forest Brew"
                    value={publicClueTitle}
                    onChange={(e) => setPublicClueTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)]"
                  />
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Shown on the browse list. Your true Polaroid title (“
                    {title || 'Untitled'}”) stays AES-256 encrypted until solved!
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="font-semibold block">Creator Nickname</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={24}
                      placeholder="e.g., eli_puzzles"
                      value={creatorName}
                      onChange={(e) => setCreatorName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold inline-flex items-center gap-1">
                      <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                      Secret Creator PIN
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      maxLength={16}
                      placeholder="4–16 chars (to unpublish)"
                      value={creatorPin}
                      onChange={(e) => setCreatorPin(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)]"
                    />
                  </div>
                </div>

                {isCurrentlyVerified && verifiedStamp && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between">
                      <label className="font-semibold">
                        3★ Time Goal (≥ {formatClock(verifiedStamp.clearSeconds)})
                      </label>
                      <span className="font-mono font-bold text-[var(--accent-primary)]">
                        {formatClock(parSecondsInput)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        {
                          label: 'Fast (1.3×)',
                          sec: Math.max(
                            verifiedStamp.clearSeconds,
                            Math.ceil((verifiedStamp.clearSeconds * 1.3) / 5) * 5
                          ),
                        },
                        {
                          label: 'Standard (1.8×)',
                          sec: Math.max(
                            verifiedStamp.clearSeconds,
                            Math.max(
                              60,
                              Math.ceil((verifiedStamp.clearSeconds * 1.8) / 15) * 15
                            )
                          ),
                        },
                        {
                          label: 'Relaxed (2.5×)',
                          sec: Math.max(
                            verifiedStamp.clearSeconds,
                            Math.max(
                              90,
                              Math.ceil((verifiedStamp.clearSeconds * 2.5) / 15) * 15
                            )
                          ),
                        },
                      ].map((preset) => (
                        <button
                          type="button"
                          key={preset.label}
                          onClick={() => setParSecondsInput(preset.sec)}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition ${
                            parSecondsInput === preset.sec
                              ? 'bg-[var(--ink-primary)] text-[var(--paper-bg)] border-transparent'
                              : 'border-[var(--paper-border)] hover:bg-[var(--paper-elevated)]'
                          }`}
                        >
                          {preset.label} ({formatClock(preset.sec)})
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {publishError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-medium">
                    {publishError}
                  </div>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPublishModal(false)}
                    className="flex-1 py-2.5 rounded-xl border border-[var(--paper-border)] font-semibold hover:bg-[var(--paper-elevated)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPublishing}
                    className="flex-1 py-2.5 rounded-xl bg-teal-600 text-white font-bold hover:bg-teal-700 disabled:opacity-50"
                  >
                    {isPublishing ? 'Publishing...' : 'Publish Puzzle'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
