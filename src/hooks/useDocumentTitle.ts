import { useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';

export function useDocumentTitle(title?: string | null) {
  const { t } = useLanguage();

  useEffect(() => {
    const trimmed = title?.trim();
    document.title = trimmed ? `${trimmed} • X - Phim` : t.docTitle;
    return () => {
      document.title = t.docTitle;
    };
  }, [title, t.docTitle]);
}
