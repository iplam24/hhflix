import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  Code2,
  Database,
  ExternalLink,
  FileText,
  Film,
  HardDrive,
  Home,
  Lock,
  Scale,
  ServerOff,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const CARD_ICONS = [Code2, ServerOff, Database, Lock];

export function PolicyPage() {
  const location = useLocation();
  const { t } = useLanguage();
  useDocumentTitle(t.policy.title);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [clearedLocal, setClearedLocal] = useState(false);

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const id = location.hash.replace('#', '');
    const target = document.getElementById(id);
    if (target) {
      const y = target.getBoundingClientRect().top + window.scrollY - 88;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    }
  }, [location.hash]);

  const scrollToSection = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    const y = target.getBoundingClientRect().top + window.scrollY - 88;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  };

  const handleClearLocalData = () => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (
          key &&
          (key.startsWith('hhflix') || key.startsWith('vxphim') || key.startsWith('xphim'))
        ) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => window.localStorage.removeItem(k));
      setClearedLocal(true);
      window.setTimeout(() => setClearedLocal(false), 4000);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <main className="min-h-screen bg-[#090A0F] pt-24 pb-16 text-neutral-200">
      <div className="mx-auto max-w-[1180px] px-4 sm:px-8 lg:px-10 space-y-10">
        {/* Editorial Hero Header (No cheesy bordered pill badge) */}
        <section
          id="overview"
          className="rounded-2xl border border-white/10 bg-[#11131A] p-6 sm:p-10"
        >
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neutral-400">
              {t.policy.kicker}
            </p>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
              {t.policy.title}
            </h1>

            <p className="max-w-3xl text-sm sm:text-base leading-relaxed text-neutral-300">
              <strong className="text-white">{t.policy.introBefore}</strong> {t.policy.introMid}{' '}
              <strong className="text-white">{t.policy.introBold}</strong>
              {t.policy.introAfter}
            </p>

            {/* Quick Section Navigation */}
            <div className="flex flex-wrap gap-2 pt-2">
              {t.policy.quickNav.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-neutral-300 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 4-Card Summary Strip */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {t.policy.cards.map((card, idx) => {
            const Icon = CARD_ICONS[idx] || Code2;
            return (
              <div
                key={card.title}
                className="rounded-xl border border-white/10 bg-[#11131A] p-5 transition-colors hover:border-white/20"
              >
                <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-white/[0.06] text-white">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="text-sm font-bold text-white">{card.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">{card.desc}</p>
              </div>
            );
          })}
        </section>

        {/* Detailed Legal Sections */}
        <div className="space-y-6">
          <section
            id="disclaimer"
            className="rounded-xl border border-white/10 bg-[#11131A] p-6 sm:p-7 space-y-3"
          >
            <div className="flex items-center gap-2.5 text-white">
              <Scale className="h-5 w-5 text-neutral-300" />
              <h2 className="text-lg sm:text-xl font-bold">{t.policy.s1Title}</h2>
            </div>
            <div className="space-y-2.5 text-sm leading-relaxed text-neutral-300">
              <p>{t.policy.s1P1}</p>
              <p>{t.policy.s1P2}</p>
            </div>
          </section>

          <section
            id="third-party"
            className="rounded-xl border border-white/10 bg-[#11131A] p-6 sm:p-7 space-y-3"
          >
            <div className="flex items-center gap-2.5 text-white">
              <ExternalLink className="h-5 w-5 text-neutral-300" />
              <h2 className="text-lg sm:text-xl font-bold">{t.policy.s2Title}</h2>
            </div>
            <div className="space-y-2.5 text-sm leading-relaxed text-neutral-300">
              <p>{t.policy.s2P1}</p>
              <ul className="list-disc space-y-1.5 pl-5 text-neutral-300">
                {t.policy.s2Bullets.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </section>

          <section
            id="dmca"
            className="rounded-xl border border-white/10 bg-[#11131A] p-6 sm:p-7 space-y-3"
          >
            <div className="flex items-center gap-2.5 text-white">
              <FileText className="h-5 w-5 text-neutral-300" />
              <h2 className="text-lg sm:text-xl font-bold">{t.policy.s3Title}</h2>
            </div>
            <div className="space-y-2.5 text-sm leading-relaxed text-neutral-300">
              <p>{t.policy.s3P1}</p>
              <p>{t.policy.s3P2}</p>
            </div>
          </section>

          <section
            id="privacy"
            className="rounded-xl border border-white/10 bg-[#11131A] p-6 sm:p-7 space-y-4"
          >
            <div className="flex items-center gap-2.5 text-white">
              <HardDrive className="h-5 w-5 text-neutral-300" />
              <h2 className="text-lg sm:text-xl font-bold">{t.policy.s4Title}</h2>
            </div>
            <div className="space-y-2.5 text-sm leading-relaxed text-neutral-300">
              <p>{t.policy.s4P1}</p>
              <ul className="list-disc space-y-1 pl-5 text-xs sm:text-sm text-neutral-300">
                {t.policy.s4Bullets.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleClearLocalData}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-white/35 hover:bg-white/10 cursor-pointer"
              >
                <Trash2 className="h-4 w-4 text-neutral-300" />
                <span>{t.policy.clearLocalBtn}</span>
              </button>
              {clearedLocal && (
                <span className="text-xs font-semibold text-emerald-400">
                  {t.policy.clearLocalDone}
                </span>
              )}
            </div>
          </section>

          <section
            id="terms"
            className="rounded-xl border border-white/10 bg-[#11131A] p-6 sm:p-7 space-y-3"
          >
            <div className="flex items-center gap-2.5 text-white">
              <UserCheck className="h-5 w-5 text-neutral-300" />
              <h2 className="text-lg sm:text-xl font-bold">{t.policy.s5Title}</h2>
            </div>
            <div className="space-y-2 text-sm leading-relaxed text-neutral-300">
              <p>{t.policy.s5Intro}</p>
              <ul className="list-disc space-y-1.5 pl-5">
                {t.policy.s5Bullets.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </section>
        </div>

        {/* Interactive FAQ Accordion */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-white">{t.policy.faqTitle}</h2>
          <div className="space-y-2.5">
            {t.policy.faqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="overflow-hidden rounded-xl border border-white/10 bg-[#11131A]"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-white transition-colors hover:bg-white/[0.04] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-neutral-400 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-white' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-white/10 px-5 py-4 text-xs sm:text-sm leading-relaxed text-neutral-300 animate-fadeIn">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom CTA & Stamp */}
        <section className="flex flex-col gap-4 rounded-xl border border-white/10 bg-[#11131A] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
              {t.policy.updatedStamp}
            </p>
            <p className="mt-1 text-xs text-neutral-500">{t.policy.demoStamp}</p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2 text-xs font-bold text-black transition-colors hover:bg-neutral-200"
            >
              <Home className="h-4 w-4" />
              <span>{t.policy.backHome}</span>
            </Link>
            <Link
              to="/browse"
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15"
            >
              <Film className="h-4 w-4" />
              <span>{t.policy.exploreCatalog}</span>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
