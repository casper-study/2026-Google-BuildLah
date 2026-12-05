import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, ShieldCheck, X } from 'lucide-react';
import { Language } from '../types/simulation';

interface ApiKeyModalProps {
  isOpen: boolean;
  language: Language;
  currentKey: string;
  serverKeyReady?: boolean;
  onClose: () => void;
  onSaveKey: (key: string) => void;
  onUseMock: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  isOpen,
  language,
  currentKey,
  serverKeyReady = false,
  onClose,
  onSaveKey,
  onUseMock,
}) => {
  const [draft, setDraft] = useState(currentKey);

  useEffect(() => {
    setDraft(currentKey);
  }, [currentKey, isOpen]);

  if (!isOpen) return null;

  const isZh = language === 'zh';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <KeyRound className="h-4 w-4 text-cyan-400" />
            {isZh ? 'Google Gemini API 設定' : 'Google Gemini API Configuration'}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {serverKeyReady && (
          <div className="mt-3 flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              {isZh
                ? '伺服器已從環境變數 GEMINI_API_KEY 自動讀取金鑰，可直接使用。'
                : 'Server automatically configured from GEMINI_API_KEY environment variable.'}
            </span>
          </div>
        )}

        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          {isZh
            ? '伺服器預設會從環境變數 GEMINI_API_KEY 讀取金鑰並透過官方 @google/genai SDK 呼叫。如需臨時覆寫，可在此輸入僅保留於本次工作階段記憶體的金鑰（不會寫入磁碟或瀏覽器儲存空間）。'
            : 'The server reads GEMINI_API_KEY from environment variables and invokes the official @google/genai SDK. Optionally enter an in-memory session override key below (never persisted to disk).'}
        </p>

        <input
          type="password"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={isZh ? '輸入臨時覆寫金鑰（選填）...' : 'Paste optional override key...'}
          className="mt-3 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500"
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onUseMock();
              onClose();
            }}
            className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
          >
            {isZh ? '使用離線 Mock AI 立即體驗' : 'Use Offline Mock AI'}
          </button>

          <div className="flex items-center gap-2">
            {currentKey && (
              <button
                type="button"
                onClick={() => {
                  setDraft('');
                  onSaveKey('');
                  onClose();
                }}
                className="rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
              >
                {isZh ? '清除覆寫' : 'Clear'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onSaveKey(draft.trim());
                onClose();
              }}
              className="flex items-center gap-1 rounded-md bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {isZh ? '套用設定' : 'Apply'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
