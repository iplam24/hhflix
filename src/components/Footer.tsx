import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { BrandLogo } from './BrandLogo';

export function Footer() {
  const { t } = useLanguage();

  return (
    <footer className="mt-16 border-t border-white/[0.08] bg-[#06070B] pt-10 pb-24 md:pb-10 text-neutral-400">
      <div className="mx-auto max-w-[1600px] px-4 sm:px-8 lg:px-12">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link to="/" className="inline-flex">
              <BrandLogo size="sm" />
            </Link>
            <p className="mt-2 text-xs text-neutral-500">{t.footer.tagline}</p>
          </div>

          <div className="flex flex-wrap gap-5 text-xs font-medium text-neutral-400">
            <Link to="/" className="hover:text-white transition-colors">
              {t.nav.home}
            </Link>
            <Link to="/latest" className="hover:text-white transition-colors">
              {t.nav.latest}
            </Link>
            <Link to="/browse?list=phim-bo" className="hover:text-white transition-colors">
              {t.nav.series}
            </Link>
            <Link to="/browse?list=phim-le" className="hover:text-white transition-colors">
              {t.nav.movies}
            </Link>
            <Link to="/browse?list=hoat-hinh" className="hover:text-white transition-colors">
              {t.nav.animation}
            </Link>
            <Link to="/my-list" className="hover:text-white transition-colors">
              {t.nav.myListFull}
            </Link>
            <Link to="/policy" className="hover:text-white transition-colors">
              {t.nav.policyFull}
            </Link>
            <Link to="/policy#dmca" className="hover:text-white transition-colors">
              {t.footer.dmca}
            </Link>
            <Link to="/policy#privacy" className="hover:text-white transition-colors">
              {t.footer.privacy}
            </Link>
            <Link to="/policy#terms" className="hover:text-white transition-colors">
              {t.footer.terms}
            </Link>
          </div>
        </div>

        <div className="mt-8 border-t border-white/[0.06] pt-5 text-[11px] leading-relaxed text-neutral-500 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p>
            <strong className="text-neutral-300">{t.footer.disclaimerLabel}</strong>{' '}
            {t.footer.disclaimerText}
          </p>
          <Link
            to="/policy"
            className="shrink-0 font-medium text-neutral-300 underline underline-offset-4 hover:text-white transition-colors"
          >
            {t.footer.viewPolicy} &rarr;
          </Link>
        </div>
      </div>
    </footer>
  );
}
