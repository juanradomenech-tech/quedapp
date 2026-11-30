import type { Profile, QuedApp } from '@quedapp/core';
import { useCallback, useEffect, useState } from 'react';
import { getQuedapp, profiles, subscribeQuedapp } from './api';

/** Carga una QuedApp con los nombres de sus invitados y la mantiene al día en tiempo real. */
export function useQuedapp(id: string | undefined, onRealtime?: () => void) {
  const [q, setQ] = useState<QuedApp | null | undefined>(undefined);
  const [people, setPeople] = useState<Map<string, Profile>>(new Map());
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const r = await getQuedapp(id);
      if (r) setPeople(await profiles(Object.keys(r.invitations)));
      setQ(r);
    } catch (e) { setError(e instanceof Error ? e.message : 'Error'); }
  }, [id]);

  useEffect(() => {
    load();
    if (!id) return;
    return subscribeQuedapp(id, () => { load(); onRealtime?.(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, load]);

  return { q, people, error, reload: load };
}
