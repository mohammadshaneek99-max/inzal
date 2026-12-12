import { useEffect } from 'react';
import { builtInSections, fetchSections, rememberSections, type Section } from '../data/sections';
import { useQuery } from './useQuery';

/** The sections as the admin set them, cached on the device so the home screen opens instantly. */
export function useSections() {
  const q = useQuery<Section[]>(fetchSections, builtInSections, [], { key: 'sections:v1', disk: true });
  useEffect(() => { rememberSections(q.data); }, [q.data]);
  return q;
}
