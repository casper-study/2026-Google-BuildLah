import React, { useState } from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';
import { Language } from '../types/simulation';

interface ApiKeyModalProps {
  isOpen: boolean;
  language: Language;
  currentKey: string;
  onClose: () => void;
  onSaveKey: (key: string) => void;
  onUseMock: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  isOpen,
  language,
  currentKey,
  onClose,
  onSaveKey,
  onUseMock,
}) => {
  const [draft, setDraft] = useState(currentKey);

  if (!isOpen) return null;

  const isZh = language === 'zh';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <KeyRound className="h-4 w-4 text-cyan-400" />
            {isZh ? '設定 Google Gemini API Key' : 'Configure Google Gemini API Key'}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          {isZh
            ? '本專案採純前端直連架構，API Key 僅儲存於您瀏覽器本機的 localStorage，不會上傳至任何第三方伺服器。'
            : 'This app runs 100% client-side. Your API key is stored only in your browser localStorage and calls Google Gemini directly.'}
        </p>

        <input
          type="password"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="AIza..."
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
                {isZh ? '清除' : 'Clear'}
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
              {isZh ? '儲存並啟用' : 'Save & Enable'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
