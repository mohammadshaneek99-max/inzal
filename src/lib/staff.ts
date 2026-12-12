import { fetchMyStaffSections, type StaffSection } from '../data/api';
import { useAuth } from './auth';
import { isLive } from './supabase';
import { useQuery } from './useQuery';

const ALL: StaffSection[] = ['owner', 'support', 'money', 'verify', 'disputes'];

/** Which parts of the admin panel this account may open: everything for the owner, some sections for staff. */
export function useStaff() {
  const { session, profile } = useAuth();
  const uid = session?.user.id;
  const { data, loading } = useQuery(() => (uid ? fetchMyStaffSections() : Promise.resolve([] as StaffSection[])),
    (profile?.role === 'admin' || !isLive ? ALL : []) as StaffSection[], [uid], { key: uid ? `staff:${uid}` : null });
  const sections = !isLive ? ALL : data;
  return {
    sections, loading,
    isOwner: sections.includes('owner'),
    isStaff: sections.length > 0,
    can: (s: StaffSection) => sections.includes('owner') || sections.includes(s),
  };
}
