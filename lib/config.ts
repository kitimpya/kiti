// Both values are meant to be public: they only let someone call the functions that check who is asking.
export const SUPABASE_URL=process.env.NEXT_PUBLIC_SUPABASE_URL||'https://mploxsxrxxljmrdqfnai.supabase.co';
export const SUPABASE_KEY=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'sb_publishable_7vEZPo13yppqohfdivZ6PQ_lv4Vo4XR';
/** Where Kiti lives. Customers' websites load the script from here. */
export const HOME=process.env.NEXT_PUBLIC_KITI_URL||'https://www.kiti.co.ke';
