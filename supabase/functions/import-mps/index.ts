// The one-off MP portrait import has finished (17 Dec 2026). This endpoint is retired.
Deno.serve(() => new Response(JSON.stringify({ ok: false, error: 'retired' }), { status: 410, headers: { 'content-type': 'application/json' } }));
