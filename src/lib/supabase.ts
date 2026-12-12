import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(url && anonKey)
export const supabase = isSupabaseConfigured ? createClient(url, anonKey) : null

export type UserRole = 'customer' | 'business_owner' | 'admin'

export interface Profile {
  id: string
  full_name: string
  email: string
  phone: string | null
  role: UserRole
}

export interface DiscoveryPost {
  id: string
  slug: string
  title: string
  description: string
  image_url: string
  subscription_plan: 'normal' | 'premium' | 'elite'
  published_at: string
  like_count: number
  view_count: number
  share_count: number
  business_id: string
  business_name: string
  business_phone: string | null
  whatsapp_number: string | null
  website_url: string | null
  category_name: string
  category_slug: string
  location_name: string
  business_address: string | null
  business_location_name: string | null
  business_latitude: number | null
  business_longitude: number | null
}

export interface Category {
  id: string
  name: string
  slug: string
  icon: string | null
}
