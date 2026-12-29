// On Vercel, stop the build when the database settings are missing. Without them the website
// would be a demo that looks real but saves nothing.
const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"].filter((k) => !process.env[k]);
if (process.env.VERCEL && missing.length) {
  console.error(`\nNot published: add ${missing.join(" and ")} in Vercel > Settings > Environment Variables, then redeploy.\n`);
  process.exit(1);
}
