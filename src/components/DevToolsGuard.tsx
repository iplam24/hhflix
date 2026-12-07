import { RotateCw, ShieldAlert } from 'lucide-react';
import { useSecurity } from '../context/SecurityContext';

export function DevToolsGuard() {
  const { isBlocked, notice, recheck } = useSecurity();

  return (
    <>
      {notice && !isBlocked && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-cyan-400/20 bg-[#0B1320]/95 px-4 py-2 text-xs sm:text-sm font-medium text-neutral-200 shadow-2xl backdrop-blur-md animate-fadeIn">
          {notice}
        </div>
      )}

      {isBlocked && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#070B12]/96 p-4 backdrop-blur-lg">
          <div className="w-full max-w-md rounded-2xl border border-cyan-400/20 bg-[#0B1320] p-8 text-center shadow-[0_24px_80px_rgba(0,0,0,0.95)] animate-modalIn">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-400/35">
              <ShieldAlert className="h-7 w-7" />
            </div>

            <h2 className="text-xl font-bold text-white">Thông báo</h2>
            <p className="mt-2 text-sm leading-relaxed text-neutral-300">
              Oh, vui lòng tắt công cụ nhà phát triển và thử lại. (-2)
            </p>

            <button
              type="button"
              onClick={recheck}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#0078d4] px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:bg-[#106ebe] cursor-pointer"
            >
              <RotateCw className="h-4 w-4" />
              <span>Thử lại</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
