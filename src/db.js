import { createClient } from '@supabase/supabase-js';

// These two values are public by design (protected by Row Level Security in Supabase).
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://nzcxtwokxdhyqmxrfmwe.supabase.co';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Wz7G6b-lJTVjdOZ8qok0zg_3RShceve';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });

const COLS = 'id,name,message,design,created_at';

export async function fetchSnowmen(limit = 120) {
  const { data, error } = await supabase.from('snowmen').select(COLS).order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return data || [];
}

export async function countSnowmen() {
  const { count, error } = await supabase.from('snowmen').select('id', { count: 'exact', head: true });
  if (error) throw error;
  return count || 0;
}

export async function addSnowman(row) {
  const { data, error } = await supabase.from('snowmen').insert(row).select(COLS).single();
  if (error) throw error;
  return data;
}

/** Live updates (works once the table is added to the supabase_realtime publication). */
export function subscribeNew(onInsert) {
  try {
    return supabase
      .channel('snowmen-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'snowmen' }, (p) => {
        if (p.new && !p.new.is_hidden) onInsert(p.new);
      })
      .subscribe();
  } catch { return null; }
}
