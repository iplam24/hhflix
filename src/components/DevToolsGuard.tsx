import { RotateCw, ShieldAlert } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useSecurity } from '../context/SecurityContext';

export function DevToolsGuard() {
  const { isBlocked, notice, recheck } = useSecurity();
  const { t } = useLanguage();

  return (
    <>
      {notice && !isBlocked && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-white/15 bg-[#12151E]/95 px-4 py-2 text-xs sm:text-sm font-medium text-neutral-200 shadow-2xl backdrop-blur-md animate-fadeIn">
          {notice}
        </div>
      )}

      {isBlocked && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#090A0F]/96 p-4 backdrop-blur-lg">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#12151E] p-8 text-center shadow-[0_24px_80px_rgba(0,0,0,0.95)] animate-modalIn">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/20">
              <ShieldAlert className="h-7 w-7" />
            </div>

            <h2 className="text-xl font-bold text-white">{t.guard.noticeTitle}</h2>
            <p className="mt-2 text-sm leading-relaxed text-neutral-300">{t.guard.msg}</p>

            <button
              type="button"
              onClick={recheck}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-white px-6 py-2.5 text-sm font-bold text-black shadow-lg transition hover:bg-neutral-200 cursor-pointer"
            >
              <RotateCw className="h-4 w-4" />
              <span>{t.guard.retry}</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
