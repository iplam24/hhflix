import { Link } from 'react-router-dom';
import { Home, Search } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function NotFoundPage() {
  const { t } = useLanguage();
  useDocumentTitle(`404 - ${t.notFound.title}`);

  return (
    <main className="mx-auto flex min-h-[82vh] max-w-2xl flex-col items-center justify-center px-4 pt-20 pb-12 text-center">
      <p className="font-display text-8xl sm:text-9xl leading-none tracking-wider text-white/15 select-none">
        404
      </p>
      <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold text-white">
        {t.notFound.title}
      </h1>
      <p className="mt-2.5 max-w-md text-sm text-neutral-400 leading-relaxed">
        {t.notFound.desc}
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-black transition-colors hover:bg-neutral-200"
        >
          <Home className="h-4 w-4" />
          <span>{t.notFound.backHome}</span>
        </Link>
        <Link
          to="/search"
          className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
        >
          <Search className="h-4 w-4" />
          <span>{t.notFound.goSearch}</span>
        </Link>
      </div>
    </main>
  );
}
