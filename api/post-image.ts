import { createClient } from '@supabase/supabase-js'

interface VercelRequest {
  query: Record<string, string | string[] | undefined>
}

interface VercelResponse {
  status(code: number): VercelResponse
  setHeader(name: string, value: string): VercelResponse
  send(body: string | Buffer): void
}

function getObjectPath(imageUrl: string, supabaseUrl: string) {
  const image = new URL(imageUrl)
  const configured = new URL(supabaseUrl)
  const marker = '/storage/v1/object/public/marketing-posts/'
  const markerIndex = image.pathname.indexOf(marker)
  if (image.origin !== configured.origin || markerIndex < 0) return null
  return decodeURIComponent(image.pathname.slice(markerIndex + marker.length))
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  const slugValue = request.query.slug
  const slug = Array.isArray(slugValue) ? slugValue[0] : slugValue
  const supabaseUrl = process.env.SUPABASE_URL
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY

  if (!slug || !supabaseUrl || !supabaseAnonKey) {
    response.status(503).send('Marketing image service is not configured.')
    return
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: posts, error: postError } = await supabase.rpc('get_public_post', {
    requested_slug: slug,
  })
  const post = posts?.[0]
  if (postError || !post) {
    response.status(404).send('This promotion is no longer available.')
    return
  }

  const objectPath = getObjectPath(post.image_url, supabaseUrl)
  if (!objectPath) {
    response.status(404).send('Marketing image is unavailable.')
    return
  }

  const { data: image, error: imageError } = await supabase.storage
    .from('marketing-posts')
    .download(objectPath)
  if (imageError || !image) {
    response.status(404).send('Marketing image is unavailable.')
    return
  }

  response.setHeader('Content-Type', image.type || 'application/octet-stream')
  response.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=600')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.status(200).send(Buffer.from(await image.arrayBuffer()))
}
