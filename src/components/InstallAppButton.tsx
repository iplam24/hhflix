import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function InstallAppButton({ mobile = false }: { mobile?: boolean }) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() => isStandaloneMode());
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  const isIos = isIosDevice();

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setIosGuideOpen(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;
  if (!deferredPrompt && !isIos) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIos) {
      setIosGuideOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        title="Cài ứng dụng VXPHIM lên thiết bị"
        className={
          mobile
            ? 'inline-flex w-fit items-center gap-2 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 cursor-pointer'
            : 'inline-flex items-center gap-1.5 rounded-full border border-cyan-400/45 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold text-cyan-200 transition hover:bg-gradient-to-r hover:from-emerald-400 hover:to-cyan-400 hover:text-slate-950 hover:border-transparent cursor-pointer'
        }
      >
        <Download className="h-3.5 w-3.5" />
        <span>Cài App</span>
      </button>

      {iosGuideOpen && (
        <div
          onClick={() => setIosGuideOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-cyan-400/20 bg-[#0B1320] p-5 text-white shadow-2xl animate-modalIn"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/icons/icon-192.png"
                  alt="VXPHIM"
                  className="h-9 w-9 rounded-lg ring-1 ring-cyan-400/25"
                />
                <div>
                  <h3 className="text-sm font-bold text-white">Cài VXPHIM trên iOS</h3>
                  <p className="text-[11px] text-neutral-400">Thêm vào màn hình chính</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                aria-label="Đóng"
                className="rounded-full p-1 text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-neutral-300">
              <li className="flex items-start gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-[11px] font-extrabold text-slate-950">
                  1
                </span>
                <span>
                  Bấm biểu tượng <strong className="text-white inline-flex items-center gap-1">Chia sẻ <Share className="inline h-3.5 w-3.5" /></strong> ở thanh dưới trình duyệt Safari.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-[11px] font-extrabold text-slate-950">
                  2
                </span>
                <span>
                  Cuộn xuống và chọn <strong className="text-white">"Thêm vào Màn hình chính"</strong> (Add to Home Screen).
                </span>
              </li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}
