import { supabase, type Category, type DiscoveryPost } from './supabase'

export interface FeedFilters {
  search?: string
  category?: string
  locationId?: string
  page?: number
}

export async function fetchCategories(): Promise<Category[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from('categories').select('id,name,slug,icon').eq('is_active', true).order('sort_order')
  if (error) throw error
  return data ?? []
}

export async function fetchLocations(parentId?: string | null) {
  if (!supabase) return []
  let query = supabase.from('locations').select('id,name,location_type,parent_id').eq('is_active', true).order('name')
  query = parentId ? query.eq('parent_id', parentId) : query.is('parent_id', null)
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function fetchLocationsByType(locationType: LocationKind, parentId?: string) {
  if (!supabase) return []
  let query = supabase.from('locations')
    .select('id,name,location_type,parent_id')
    .eq('is_active', true)
    .eq('location_type', locationType)
    .order('name')
  if (parentId) query = query.eq('parent_id', parentId)
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export type LocationKind = 'country' | 'state' | 'district'

export interface AdminLocation {
  id: string
  name: string
  location_type: LocationKind
  parent_id: string | null
  country_code: string | null
  is_active: boolean
}

export async function fetchAdminLocations(): Promise<AdminLocation[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('locations')
    .select('id,name,location_type,parent_id,country_code,is_active')
    .in('location_type', ['country', 'state', 'district'])
    .order('location_type')
    .order('name')
  if (error) throw error
  return data ?? []
}

export async function createAdminLocation(input: {
  name: string
  locationType: LocationKind
  parentId: string | null
  countryCode: string | null
}) {
  if (!supabase) throw new Error('Connect Supabase to manage locations.')
  const { error } = await supabase.from('locations').insert({
    name: input.name.trim(),
    location_type: input.locationType,
    parent_id: input.parentId,
    country_code: input.locationType === 'country' ? input.countryCode?.trim().toUpperCase() || null : null,
  })
  if (error) throw error
}

export async function fetchPosts(filters: FeedFilters = {}): Promise<DiscoveryPost[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('discover_posts', {
    search_term: filters.search?.trim() || null,
    category_filter: filters.category || null,
    selected_location_id: filters.locationId || null,
    page_size: 24,
    page_offset: Math.max(0, filters.page ?? 0) * 24,
  })
  if (error) throw error
  return Promise.all((data ?? []).map(withReadablePostImage))
}

export async function fetchPostBySlug(slug: string): Promise<DiscoveryPost | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('get_public_post', { requested_slug: slug })
  if (error) throw error
  const post = data?.[0]
  return post ? withReadablePostImage(post) : null
}

async function withReadablePostImage(post: DiscoveryPost): Promise<DiscoveryPost> {
  if (import.meta.env.PROD) {
    return { ...post, image_url: `/api/post-image?slug=${encodeURIComponent(post.slug)}` }
  }
  if (!supabase) return post
  const { data, error } = await supabase.storage.from('marketing-posts')
    .createSignedUrl(storageObjectPath(post.image_url, 'marketing-posts'), 3600)
  if (error) throw error
  return { ...post, image_url: data.signedUrl }
}

function storageObjectPath(imageUrl: string, bucket: 'marketing-posts' | 'business-logos') {
  if (!supabase) throw new Error('Connect Supabase to access storage images.')
  const image = new URL(imageUrl)
  const configuredUrl = new URL(import.meta.env.VITE_SUPABASE_URL)
  const marker = `/storage/v1/object/public/${bucket}/`
  const markerIndex = image.pathname.indexOf(marker)
  if (image.origin !== configuredUrl.origin || markerIndex < 0) {
    throw new Error('Invalid storage image reference.')
  }
  return decodeURIComponent(image.pathname.slice(markerIndex + marker.length))
}

export async function recordAnalytics(postId: string, eventType: 'impression' | 'view' | 'share' | 'website_click' | 'phone_click' | 'whatsapp_click') {
  if (!supabase) return
  const key = 'nearli_visitor_id'
  let visitorId = localStorage.getItem(key)
  if (!visitorId) {
    visitorId = crypto.randomUUID()
    localStorage.setItem(key, visitorId)
  }
  const { error } = await supabase.rpc('record_post_event', {
    target_post_id: postId,
    requested_event: eventType,
    client_visitor_id: visitorId,
  })
  if (error) throw error
}

export async function togglePostLike(postId: string, liked: boolean) {
  if (!supabase) throw new Error('Connect Supabase to like posts.')
  if (liked) {
    const { error } = await supabase.from('post_likes').delete().eq('post_id', postId)
    if (error) throw error
  } else {
    const { error } = await supabase.from('post_likes').upsert(
      { post_id: postId },
      { onConflict: 'post_id,user_id', ignoreDuplicates: true },
    )
    if (error) throw error
  }
}

export async function fetchMyLikes() {
  if (!supabase) return []
  const { data, error } = await supabase.from('post_likes').select('post_id')
  if (error) throw error
  return (data ?? []).map((row) => row.post_id)
}

export async function fetchMyLikedPosts(): Promise<DiscoveryPost[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('post_likes')
    .select('created_at,marketing_posts!inner(slug)')
    .order('created_at', { ascending: false })
  if (error) throw error

  const slugs = (data ?? []).flatMap((row) => row.marketing_posts.map((post) => post.slug as string))
  const posts = await Promise.all(slugs.map(fetchPostBySlug))
  return posts.filter((post): post is DiscoveryPost => post !== null)
}

export async function updateProfileName(profileId: string, fullName: string) {
  if (!supabase) throw new Error('Connect Supabase to update your profile.')
  const name = fullName.trim()
  if (!name) throw new Error('Enter your name before saving.')
  const { data, error } = await supabase
    .from('profiles')
    .update({ full_name: name })
    .eq('id', profileId)
    .select('full_name')
    .single()
  if (error) throw error
  return data.full_name
}

export async function fetchMySavedPosts() {
  if (!supabase) return []
  const { data, error } = await supabase.from('saved_posts').select('post_id')
  if (error) throw error
  return (data ?? []).map((row) => row.post_id)
}

export async function toggleSavedPost(postId: string, saved: boolean) {
  if (!supabase) throw new Error('Connect Supabase to save posts.')
  const query = supabase.from('saved_posts')
  const result = saved ? await query.delete().eq('post_id', postId) : await query.insert({ post_id: postId })
  if (result.error) throw result.error
}

export async function submitMarketingRequest(input: {
  ownerName: string
  ownerPhone: string
  businessName: string
  categoryId: string
  locationId: string
  address: string
  websiteUrl: string
  mobileAppUrl: string
  whatsappNumber: string
  title: string
  description: string
  plan: 'normal' | 'premium' | 'elite'
  image: File
}) {
  if (!supabase) throw new Error('Connect Supabase before submitting a request.')
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError) throw userError
  const user = userData.user
  if (!user) throw new Error('Please sign in as a business owner first.')
  const { error: profileError } = await supabase
    .from('profiles')
    .update({ full_name: input.ownerName.trim(), phone: input.ownerPhone })
    .eq('id', user.id)
  if (profileError) throw profileError

  const locationIds: Record<string, string> = {}
  let currentLocationId: string | null = input.locationId
  while (currentLocationId) {
    const { data: location, error: locationError } = await supabase
      .from('locations')
      .select('id,location_type,parent_id')
      .eq('id', currentLocationId)
      .single()
    if (locationError) throw locationError
    locationIds[location.location_type] = location.id
    currentLocationId = location.parent_id
  }
  for (const requiredLevel of ['country', 'state', 'district']) {
    if (!locationIds[requiredLevel]) throw new Error('Choose a complete location through district.')
  }

  const safeName = input.image.name.replace(/[^a-zA-Z0-9._-]/g, '-')
  const imagePath = `${user.id}/${crypto.randomUUID()}-${safeName}`
  const { error: uploadError } = await supabase.storage.from('marketing-posts').upload(imagePath, input.image, {
    contentType: input.image.type,
    upsert: false,
  })
  if (uploadError) throw uploadError
  const { data: publicUrl } = supabase.storage.from('marketing-posts').getPublicUrl(imagePath)

  const { data: existing, error: businessLookupError } = await supabase
    .from('business_profiles')
    .select('id')
    .eq('owner_id', user.id)
    .eq('business_name', input.businessName.trim())
    .maybeSingle()
  if (businessLookupError) throw businessLookupError

  let businessId = existing?.id
  if (!businessId) {
    const { data: business, error: businessError } = await supabase
      .from('business_profiles')
      .insert({
        owner_id: user.id,
        business_name: input.businessName.trim(),
        category_id: input.categoryId,
        phone: input.ownerPhone,
        whatsapp_number: input.whatsappNumber || null,
        email: user.email ?? null,
        website_url: input.websiteUrl || null,
        mobile_app_url: input.mobileAppUrl || null,
        full_address: input.address,
        country_id: locationIds.country,
        state_id: locationIds.state,
        district_id: locationIds.district,
        city_id: null,
        locality_id: null,
      })
      .select('id')
      .single()
    if (businessError) throw businessError
    businessId = business.id
  } else {
    const businessLinks: { website_url?: string; mobile_app_url?: string } = {}
    if (input.websiteUrl.trim()) businessLinks.website_url = input.websiteUrl.trim()
    if (input.mobileAppUrl.trim()) businessLinks.mobile_app_url = input.mobileAppUrl.trim()
    if (Object.keys(businessLinks).length) {
      const { error: businessUpdateError } = await supabase
        .from('business_profiles')
        .update(businessLinks)
        .eq('id', businessId)
        .eq('owner_id', user.id)
      if (businessUpdateError) throw businessUpdateError
    }
  }

  const { error: requestError } = await supabase.from('marketing_requests').insert({
    owner_id: user.id,
    business_id: businessId,
    target_location_id: locationIds.district,
    marketing_title: input.title.trim(),
    description: input.description.trim(),
    image_url: publicUrl.publicUrl,
    requested_plan: input.plan,
    status: 'submitted',
  })
  if (requestError) throw requestError
}

export async function fetchOwnerRequests() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('marketing_requests')
    .select('id,marketing_title,requested_plan,status,submitted_at,rejection_reason,business_profiles(business_name)')
    .order('submitted_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function fetchAdminRequests() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('marketing_requests')
    .select('id,marketing_title,requested_plan,status,rejection_reason,submitted_at,image_url,description,business_profiles(business_name,phone,profiles(full_name,email),categories(name))')
    .order('submitted_at', { ascending: true })
  if (error) throw error
  return data ?? []
}

export async function fetchAdminBusinessDirectory() {
  if (!supabase) return []
  const { data: businesses, error: businessError } = await supabase
    .from('business_profiles')
    .select('id,owner_id,business_name,category_id,description,phone,whatsapp_number,email,website_url,mobile_app_url,logo_url,country_id,state_id,district_id,city_id,locality_id,full_address,latitude,longitude,is_suspended,created_at,updated_at,profiles(full_name,email,phone),categories(name,slug)')
    .order('business_name')
  if (businessError) throw businessError
  if (!businesses?.length) return []

  const businessIds = businesses.map((business) => business.id)
  const [requestResult, postResult, subscriptionResult, paymentResult, metricsResult] = await Promise.all([
    supabase.from('marketing_requests')
      .select('id,business_id,owner_id,marketing_title,description,image_url,requested_plan,target_location_id,status,approval_status,payment_status,admin_notes,rejection_reason,submitted_at,reviewed_at,reviewed_by,created_at,updated_at')
      .in('business_id', businessIds)
      .order('submitted_at', { ascending: false }),
    supabase.from('marketing_posts')
      .select('id,business_id,request_id,subscription_id,slug,title,description,image_url,subscription_plan,target_location_id,publication_status,approval_status,is_featured,published_at,expires_at,created_at,updated_at')
      .in('business_id', businessIds)
      .order('created_at', { ascending: false }),
    supabase.from('subscriptions')
      .select('id,business_id,plan_id,status,payment_status,is_complimentary,complimentary_reason,start_date,expiry_date,activated_by,created_at,updated_at,subscription_plans(name,monthly_price,currency,duration_days)')
      .in('business_id', businessIds)
      .order('created_at', { ascending: false }),
    supabase.from('manual_payments')
      .select('id,business_id,subscription_id,request_id,amount,currency,payment_method,transaction_reference,payment_status,received_at,confirmed_by,admin_notes,created_at')
      .in('business_id', businessIds)
      .order('created_at', { ascending: false }),
    supabase.rpc('admin_business_post_metrics'),
  ])
  for (const result of [requestResult, postResult, subscriptionResult, paymentResult, metricsResult]) {
    if (result.error) throw result.error
  }

  const requests = requestResult.data ?? []
  const posts = postResult.data ?? []
  const subscriptions = subscriptionResult.data ?? []
  const payments = paymentResult.data ?? []
  const postMetrics = new Map<string, {
    like_count: number
    impression_count: number
    view_count: number
    share_count: number
    website_click_count: number
    phone_click_count: number
    whatsapp_click_count: number
  }>((metricsResult.data ?? []).map((metric): [string, typeof metric] => [metric.post_id, metric]))
  const locationIds = [...new Set([
    ...businesses.flatMap((business) => [business.country_id, business.state_id, business.district_id, business.city_id, business.locality_id]),
    ...requests.map((request) => request.target_location_id),
    ...posts.map((post) => post.target_location_id),
  ].filter((id): id is string => Boolean(id)))]
  const locationsResult = locationIds.length
    ? await supabase.from('locations').select('id,name,location_type,parent_id').in('id', locationIds)
    : { data: [], error: null }
  if (locationsResult.error) throw locationsResult.error

  const locationMap = new Map((locationsResult.data ?? []).map((location) => [location.id, location]))

  return businesses.map((business) => ({
    ...business,
    requests: requests.filter((request) => request.business_id === business.id),
    posts: posts.filter((post) => post.business_id === business.id).map((post) => ({
      ...post,
      engagement: {
        impression: postMetrics.get(post.id)?.impression_count ?? 0,
        view: postMetrics.get(post.id)?.view_count ?? 0,
        share: postMetrics.get(post.id)?.share_count ?? 0,
        website_click: postMetrics.get(post.id)?.website_click_count ?? 0,
        phone_click: postMetrics.get(post.id)?.phone_click_count ?? 0,
        whatsapp_click: postMetrics.get(post.id)?.whatsapp_click_count ?? 0,
      },
      like_count: postMetrics.get(post.id)?.like_count ?? 0,
    })),
    subscriptions: subscriptions.filter((subscription) => subscription.business_id === business.id),
    payments: payments.filter((payment) => payment.business_id === business.id),
    locations: [business.country_id, business.state_id, business.district_id, business.city_id, business.locality_id]
      .map((id) => id ? locationMap.get(id) : null)
      .filter(Boolean),
    locationMap,
  }))
}

export async function reviewRequest(requestId: string, action: 'approve' | 'reject', note = '') {
  if (!supabase) throw new Error('Connect Supabase to manage requests.')
  const { error } = await supabase.rpc('admin_review_request', {
    target_request_id: requestId,
    decision: action,
    review_note: note,
  })
  if (error) throw error
}

export async function cancelAdminRequest(requestId: string) {
  if (!supabase) throw new Error('Connect Supabase to cancel requests.')
  const { error } = await supabase.rpc('admin_cancel_request', {
    target_request_id: requestId,
    cancellation_note: null,
  })
  if (error) throw error
}

export async function publishRequest(requestId: string) {
  if (!supabase) throw new Error('Connect Supabase to publish promotions.')
  const { error } = await supabase.rpc('admin_publish_request', { target_request_id: requestId })
  if (error) throw error
}

export async function fetchAdminStats() {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('admin_platform_stats')
  if (error) throw error
  return data
}

export async function confirmManualPayment(input: {
  requestId: string
  amount: number
  method: 'upi' | 'cash' | 'bank_transfer' | 'other'
  reference: string
  plan: 'normal' | 'premium' | 'elite'
  startDate: string
  expiryDate: string
  complimentary: boolean
  reason: string
}) {
  if (!supabase) throw new Error('Connect Supabase to manage payments.')
  const { error } = await supabase.rpc('admin_confirm_manual_payment', {
    target_request_id: input.requestId,
    received_amount: input.amount,
    received_method: input.method,
    received_reference: input.reference || null,
    assigned_plan: input.plan,
    activation_date: input.startDate,
    expiration_date: input.expiryDate,
    complimentary: input.complimentary,
    complimentary_reason: input.reason || null,
  })
  if (error) throw error
}

export async function fetchProfile(userId: string) {
  if (!supabase) return null
  const { data, error } = await supabase.from('profiles').select('id,full_name,email,phone,role').eq('id', userId).single()
  if (error) throw error
  return data
}

export async function fetchNotifications() {
  if (!supabase) return []
  const { data, error } = await supabase.from('notifications').select('id,title,message,type,is_read,created_at').order('created_at', { ascending: false }).limit(30)
  if (error) throw error
  return data ?? []
}

export async function markNotificationRead(notificationId: string) {
  if (!supabase) return
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', notificationId)
  if (error) throw error
}

export async function reportPost(postId: string, reason: string, description: string) {
  if (!supabase) throw new Error('Connect Supabase to submit a report.')
  const { error } = await supabase.from('reports').insert({
    post_id: postId,
    reason: reason.trim(),
    description: description.trim() || null,
  })
  if (error) throw error
}

export async function createMarketingImagePreview(imageUrl: string) {
  if (!supabase) throw new Error('Connect Supabase to preview marketing images.')
  const objectPath = storageObjectPath(imageUrl, 'marketing-posts')
  const { data, error } = await supabase.storage.from('marketing-posts').createSignedUrl(objectPath, 3600)
  if (error) throw error
  return data.signedUrl
}

export async function createBusinessLogoPreview(imageUrl: string) {
  if (!supabase) throw new Error('Connect Supabase to preview business logos.')
  const objectPath = storageObjectPath(imageUrl, 'business-logos')
  const { data, error } = await supabase.storage.from('business-logos').createSignedUrl(objectPath, 3600)
  if (error) throw error
  return data.signedUrl
}

export async function fetchOwnerAnalytics(from: string, to: string) {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('business_engagement_trends', { date_from: from, date_to: to })
  if (error) throw error
  return data ?? []
}
