import { createClient } from '@supabase/supabase-js'

interface VercelRequest {
  query: Record<string, string | string[] | undefined>
}

interface VercelResponse {
  status(code: number): VercelResponse
  setHeader(name: string, value: string): VercelResponse
  send(body: string): void
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!)
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  const slugValue = request.query.slug
  const slug = Array.isArray(slugValue) ? slugValue[0] : slugValue
  const supabaseUrl = process.env.SUPABASE_URL
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY
  const publicAppUrl = process.env.PUBLIC_APP_URL?.replace(/\/+$/, '')

  if (!slug || !supabaseUrl || !supabaseAnonKey || !publicAppUrl) {
    response.status(503).send('Post preview is not configured.')
    return
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await supabase.rpc('get_public_post', { requested_slug: slug })
  const post = data?.[0]
  if (error || !post) {
    response.status(404).send('This promotion is no longer available.')
    return
  }

  const canonical = `${publicAppUrl}/post/${encodeURIComponent(post.slug)}`
  const title = `${post.title} | ${post.business_name} — Nearli`
  const description = String(post.description).slice(0, 300)
  const image = new URL('/api/post-image', publicAppUrl)
  image.searchParams.set('slug', post.slug)

  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600')
  response.status(200).send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:type" content="article">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:image" content="${escapeHtml(image.href)}">
<meta property="og:url" content="${escapeHtml(canonical)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${escapeHtml(image.href)}">
</head>
<body><main><h1>${escapeHtml(post.title)}</h1><p>${escapeHtml(post.business_name)} · ${escapeHtml(post.location_name)}</p><p><a href="${escapeHtml(canonical)}">View this local promotion on Nearli</a></p></main></body>
</html>`)
}
