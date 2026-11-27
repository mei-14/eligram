import React, { useState } from 'react';
import { EligramLevel, EligramSaveState } from '../../types/eligram';
import {
  decodePortableSaveCode,
  encodePortableSaveCode,
} from '../../storage/saveStore';
import { parseGiftPack } from '../../crypto/giftVault';
import { X, Copy, Check, Download, Upload, Gift } from 'lucide-react';

interface SaveSyncModalProps {
  saveState: EligramSaveState;
  onRestoreSaveState: (next: EligramSaveState) => void;
  onImportGiftLevels: (levels: EligramLevel[], packTitle: string) => void;
  onClose: () => void;
}

export const SaveSyncModal: React.FC<SaveSyncModalProps> = ({
  saveState,
  onRestoreSaveState,
  onImportGiftLevels,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [pasteCode, setPasteCode] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const syncCode = encodePortableSaveCode(saveState);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(syncCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleDownloadSave = () => {
    const blob = new Blob([JSON.stringify(saveState, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eligram-backup-${new Date().toISOString().slice(0, 10)}.eligram-save`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleApplyCode = () => {
    try {
      const decoded = decodePortableSaveCode(pasteCode);
      onRestoreSaveState(decoded);
      setFeedback({ ok: true, msg: 'Progress restored successfully!' });
    } catch (e) {
      setFeedback({
        ok: false,
        msg: e instanceof Error ? e.message : 'Invalid save code.',
      });
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = reader.result as string;
      try {
        if (text.includes('ELIGRAM_PACK_V1')) {
          const pack = parseGiftPack(text);
          onImportGiftLevels(pack.levels, pack.packTitle);
          setFeedback({
            ok: true,
            msg: `Imported "${pack.packTitle}" (${pack.levels.length} keepsake puzzle${
              pack.levels.length > 1 ? 's' : ''
            })!`,
          });
        } else {
          const restored = decodePortableSaveCode(text);
          onRestoreSaveState(restored);
          setFeedback({ ok: true, msg: 'Backup file restored!' });
        }
      } catch (err) {
        setFeedback({
          ok: false,
          msg: err instanceof Error ? err.message : 'Could not read file.',
        });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
      <div className="max-w-lg w-full rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Save Sync & Gift Pack Import</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--paper-elevated)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
          Your progress auto-saves locally on every move via IndexedDB. Use a backup file
          or sync code to transfer progress between your phone and computer, or unlock a{' '}
          <code>.eligram</code> gift pack.
        </p>

        {/* Export Backup */}
        <div className="rounded-xl bg-[var(--paper-elevated)] p-3.5 space-y-2">
          <div className="text-xs font-semibold">Export Current Progress</div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-semibold"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied Sync Code!' : 'Copy Sync Code'}
            </button>
            <button
              onClick={handleDownloadSave}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[var(--paper-border)] bg-[var(--paper-surface)] text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              Download .eligram-save
            </button>
          </div>
        </div>

        {/* Import File (.eligram Gift Pack OR .eligram-save) */}
        <label className="flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl border-2 border-dashed border-[var(--accent-primary)] bg-teal-500/5 text-[var(--accent-primary)] text-xs font-bold cursor-pointer hover:bg-teal-500/10 transition">
          <Gift className="w-4 h-4" />
          Import .eligram Gift Pack or .eligram-save File
          <input
            type="file"
            accept=".eligram,.eligram-save,.json"
            className="hidden"
            onChange={handleFileImport}
          />
        </label>

        {/* Paste Sync Code */}
        <div className="space-y-2">
          <div className="text-xs font-semibold">Or Paste Sync Code</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={pasteCode}
              onChange={(e) => setPasteCode(e.target.value)}
              placeholder="Paste ELIGRAM1:... code here"
              className="flex-1 px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-xs font-mono"
            />
            <button
              onClick={handleApplyCode}
              disabled={!pasteCode.trim()}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-white text-xs font-semibold disabled:opacity-40"
            >
              <Upload className="w-3.5 h-3.5" />
              Restore
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`text-xs font-medium px-3 py-2 rounded-xl ${
              feedback.ok
                ? 'bg-teal-500/15 text-[var(--accent-primary)]'
                : 'bg-rose-500/15 text-[var(--accent-warm)]'
            }`}
          >
            {feedback.msg}
          </div>
        )}
      </div>
    </div>
  );
};
