import React, { useState } from 'react';
import { EligramLevel, EligramSaveState } from '../../types/eligram';
import {
  decodePortableSaveCode,
  encodePortableSaveCode,
} from '../../storage/saveStore';
import { getSavedPlayerNickname } from '../../services/communityService';
import { parseGiftPack } from '../../crypto/giftVault';
import {
  X,
  Copy,
  Check,
  Download,
  Upload,
  Gift,
  Smartphone,
  User,
  RefreshCw,
} from 'lucide-react';

interface SaveSyncModalProps {
  saveState: EligramSaveState;
  onRestoreSaveState: (next: EligramSaveState) => void;
  onClaimDeviceLinkCode: (code: string) => Promise<string>;
  onRenameUsername: (newName: string) => Promise<void>;
  onImportGiftLevels: (levels: EligramLevel[], packTitle: string) => void;
  onClose: () => void;
}

export const SaveSyncModal: React.FC<SaveSyncModalProps> = ({
  saveState,
  onRestoreSaveState,
  onClaimDeviceLinkCode,
  onRenameUsername,
  onImportGiftLevels,
  onClose,
}) => {
  const [nameInput, setNameInput] = useState(
    () => saveState.displayName || getSavedPlayerNickname()
  );
  const [savingName, setSavingName] = useState(false);

  const [copiedLinkCode, setCopiedLinkCode] = useState(false);
  const [linkInput, setLinkInput] = useState('');
  const [linkingDevice, setLinkingDevice] = useState(false);

  const [copiedBackup, setCopiedBackup] = useState(false);
  const [pasteCode, setPasteCode] = useState('');
  const [showOfflineTools, setShowOfflineTools] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const syncCode = encodePortableSaveCode(saveState);
  const linkCode = saveState.deviceLinkCode;

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (trimmed.length < 2 || trimmed.length > 24) {
      setFeedback({
        ok: false,
        msg: 'Username must be between 2 and 24 characters.',
      });
      return;
    }
    setSavingName(true);
    setFeedback(null);
    try {
      await onRenameUsername(trimmed);
      setFeedback({
        ok: true,
        msg: `Username updated to @${trimmed} across your puzzles, leaderboards, and comments!`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'Could not update username.',
      });
    } finally {
      setSavingName(false);
    }
  };

  const handleCopyLinkCode = async () => {
    if (!linkCode) return;
    await navigator.clipboard.writeText(linkCode);
    setCopiedLinkCode(true);
    setTimeout(() => setCopiedLinkCode(false), 2500);
  };

  const handleLinkDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkInput.trim()) return;
    setLinkingDevice(true);
    setFeedback(null);
    try {
      const code = await onClaimDeviceLinkCode(linkInput.trim());
      setLinkInput('');
      setFeedback({
        ok: true,
        msg: `Linked to ${code}! Campaign clears, custom puzzles, and creator access now sync automatically.`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'Could not link device.',
      });
    } finally {
      setLinkingDevice(false);
    }
  };

  const handleCopyBackup = async () => {
    await navigator.clipboard.writeText(syncCode);
    setCopiedBackup(true);
    setTimeout(() => setCopiedBackup(false), 2500);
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
      setPasteCode('');
      setFeedback({
        ok: true,
        msg: 'Progress restored and devices linked automatically!',
      });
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="max-w-lg w-full my-auto rounded-2xl bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Profile, Cloud Sync & Gift Packs</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--paper-elevated)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. Display Name / Change Username */}
        <form
          onSubmit={handleSaveUsername}
          className="rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] p-3.5 space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold">
              <User className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Display Name (@username)
            </span>
            <span className="text-[11px] text-[var(--ink-muted)]">
              Updates puzzles, scores & comments
            </span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              minLength={2}
              maxLength={24}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Choose a display name..."
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)] text-xs"
            />
            <button
              type="submit"
              disabled={savingName || nameInput.trim().length < 2}
              className="px-3.5 py-2 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-bold hover:opacity-90 disabled:opacity-40 shrink-0"
            >
              {savingName ? 'Saving...' : 'Save Name'}
            </button>
          </div>
        </form>

        {/* 2. Automatic PC <-> Phone Cloud Sync */}
        <div className="rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] p-3.5 space-y-3">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold">
              <Smartphone className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Automatic PC ↔ Phone Cloud Sync
            </div>
            <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
              Enter your code once on another device — campaign clears, stars, custom
              puzzles, and creator access will sync automatically from then on.
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)]">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--ink-muted)]">
                This Device’s Link Code
              </div>
              <div className="text-sm font-mono font-extrabold tracking-wider text-[var(--accent-primary)]">
                {linkCode || 'Syncing code...'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyLinkCode}
              disabled={!linkCode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-bold hover:bg-teal-700 disabled:opacity-40 shrink-0"
            >
              {copiedLinkCode ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedLinkCode ? 'Copied!' : 'Copy'}
            </button>
          </div>

          <form onSubmit={handleLinkDevice} className="flex gap-2">
            <input
              type="text"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value.toUpperCase())}
              placeholder="Enter other device code (ELG-XXXX-XXXX)"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--paper-surface)] border border-[var(--paper-border)] text-xs font-mono uppercase"
            />
            <button
              type="submit"
              disabled={linkingDevice || linkInput.trim().length < 8}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-white text-xs font-bold hover:opacity-95 disabled:opacity-40 shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${linkingDevice ? 'animate-spin' : ''}`}
              />
              {linkingDevice ? 'Linking...' : 'Link Device'}
            </button>
          </form>
        </div>

        {/* 3. Import .eligram Gift Pack */}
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

        {/* 4. Manual Offline Backup Code (Collapsible) */}
        <div className="pt-1 border-t border-[var(--paper-border)]">
          <button
            type="button"
            onClick={() => setShowOfflineTools((v) => !v)}
            className="text-[11px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition"
          >
            {showOfflineTools
              ? '▾ Hide Offline Backup Code Tools'
              : '▸ Manual Offline Backup Code / File Export'}
          </button>

          {showOfflineTools && (
            <div className="mt-2.5 space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyBackup}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--ink-primary)] text-[var(--paper-bg)] text-xs font-semibold"
                >
                  {copiedBackup ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedBackup ? 'Copied Backup Code!' : 'Copy ELIGRAM1 Code'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSave}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[var(--paper-border)] bg-[var(--paper-elevated)] text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .eligram-save
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={pasteCode}
                  onChange={(e) => setPasteCode(e.target.value)}
                  placeholder="Paste offline ELIGRAM1:... code here"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleApplyCode}
                  disabled={!pasteCode.trim()}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-white text-xs font-semibold disabled:opacity-40 shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Restore
                </button>
              </div>
            </div>
          )}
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
