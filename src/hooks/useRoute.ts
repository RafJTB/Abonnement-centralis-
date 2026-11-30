import { useCallback, useEffect, useState } from 'react';

export type Route = 'accueil' | 'abonnements' | 'agenda' | 'courses' | 'reglages';
export const ROUTES: Route[] = ['accueil', 'abonnements', 'agenda', 'courses', 'reglages'];

function read(): Route {
  const h = window.location.hash.replace(/^#\/?/, '');
  return (ROUTES as string[]).includes(h) ? (h as Route) : 'accueil';
}

/** Navigation par ancre (#/abonnements) : marche hors ligne et avec le bouton retour. */
export function useRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((r: Route) => {
    if (r !== read()) window.location.hash = `/${r}`;
    window.scrollTo({ top: 0 });
  }, []);
  return [route, go];
}
