import { useEffect } from 'react';
import { usePublicBrand } from '../../services/platformOperationsService';

export function WorkspaceFavicon() {
  const { data: brand } = usePublicBrand();
  const favicon = brand?.faviconUrl;
  useEffect(() => {
    if (!favicon) return;
    const link = document.createElement('link');
    link.rel = 'icon';
    link.href = favicon;
    document.head.append(link);
    return () => link.remove();
  }, [favicon]);
  return null;
}
