import { handler, supabase, methodNotAllowed } from '../server/helpers.js';

export default handler(async (req, res) => {
  if (req.method !== 'GET') return methodNotAllowed(res);
  const { data, error } = await supabase.from('categories').select('*').order('name', { ascending: true });
  if (error) throw error;
  return res.status(200).json(data || []);
});
