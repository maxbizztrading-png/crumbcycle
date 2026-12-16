import { modelName, provider } from "./_lib/ai.js";
import { json } from "./_lib/http.js";
export function GET() {
  const p = provider();
  return json({ ai: p ? { provider: p, model: modelName() } : null, cloud: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) });
}
