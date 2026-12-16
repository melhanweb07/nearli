import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type UseFormRegister, type UseFormRegisterReturn, type UseFormSetValue } from 'react-hook-form'
import { z } from 'zod'
import { motion } from 'framer-motion'
import gsap from 'gsap'
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, Bookmark,
  Building2, Check, ChevronDown, ChevronLeft, CircleHelp, Compass, House, Bell, ClipboardList, LayoutDashboard,
  ExternalLink, Eye, Facebook, Filter, Heart, LoaderCircle, LockKeyhole,
  LogOut, MapPin, Menu, MessageCircle, Navigation, Plus, Search, Share2, ShieldCheck, UserRound,
  Sparkles, Store, TicketPercent, TrendingUp, Users, WalletCards, X,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  cancelAdminRequest, confirmManualPayment, createAdminLocation, createBusinessLogoPreview, createMarketingImagePreview, fetchAdminBusinessDirectory, fetchAdminLocations, fetchAdminRequests, fetchAdminStats, fetchCategories, fetchLocations, fetchLocationsByType,
  fetchMyLikedPosts, fetchMyLikes, fetchMySavedPosts, fetchNotifications, fetchOwnerAnalytics, fetchOwnerRequests, fetchPostBySlug,
  fetchPosts, fetchProfile, markNotificationRead, publishRequest, recordAnalytics, reportPost,
  reviewRequest, submitMarketingRequest, togglePostLike, toggleSavedPost, updateProfileName, type AdminLocation, type FeedFilters, type LocationKind,
} from './lib/api'
import { isSupabaseConfigured, supabase, type DiscoveryPost, type Profile } from './lib/supabase'
const HeroMarketingShowcase = lazy(() => import('./components/HeroMarketingShowcase'))

const OwnerAnalyticsChart = lazy(() => import('./components/OwnerAnalyticsChart'))

const plans = [
  { id: 'normal', name: 'Normal', price: 250, detail: 'A strong start for neighbourhood visibility', icon: Compass, className: 'normal' },
  { id: 'premium', name: 'Premium', price: 300, detail: 'Priority placement across your target area', icon: Sparkles, className: 'premium' },
  { id: 'elite', name: 'Elite', price: 450, detail: 'Stand out in discovery across every location', icon: BadgeCheck, className: 'elite' },
] as const

const categoryIcons: Record<string, string> = {
  restaurants: '01', fashion: '02', electronics: '03', grocery: '04', supermarkets: '05',
  'gyms-fitness': '06', beauty: '07', 'real-estate': '08', education: '09',
  healthcare: '10', 'home-interiors': '11', construction: '12', automobile: '13',
  jewellery: '14', 'other-services': '15',
}

function ReportDialog({ onClose, onSubmit, submitting }: { onClose: () => void; onSubmit: (values: { reason: string; description: string }) => void; submitting: boolean }) {
  const [reason, setReason] = useState('')
  const [description, setDescription] = useState('')
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><motion.div className="share-modal" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}><button className="modal-close" onClick={onClose}><X size={17} /></button><div className="eyebrow">HELP KEEP NEARLI USEFUL</div><h3>Report this promotion.</h3><p>Our team will review your report.</p><form className="report-form" onSubmit={(event) => { event.preventDefault(); if (reason) onSubmit({ reason, description }) }}><label>What’s the issue?<select value={reason} onChange={(event) => setReason(event.target.value)} required><option value="">Choose a reason</option><option>Misleading information</option><option>Inappropriate content</option><option>Expired or unavailable offer</option><option>Other</option></select></label><label>Anything else we should know?<textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} /></label><button className="button button-dark" disabled={!reason || submitting}>{submitting ? <LoaderCircle size={15} className="spin" /> : 'Send report'}</button></form></motion.div></div>
}

function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const refresh = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    const { data } = await supabase.auth.getSession()
    if (!data.session?.user) { setProfile(null); setLoading(false); return }
    try { setProfile(await fetchProfile(data.session.user.id)) } catch (error) {
      console.error(error)
      setProfile(null)
    } finally { setLoading(false) }
  }, [])
  useEffect(() => {
    void refresh()
    if (!supabase) return
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) { setProfile(null); setLoading(false); return }
      setLoading(true)
      void fetchProfile(session.user.id).then(setProfile).catch((error) => { console.error(error); setProfile(null) }).finally(() => setLoading(false))
    })
    return () => listener.subscription.unsubscribe()
  }, [refresh])
  return { profile, loading, refresh, setProfile }
}

function App() {
  const auth = useProfile()
  const location = useLocation()
  const [mobileMenu, setMobileMenu] = useState(false)
  const queryClient = useQueryClient()
  const logout = async () => {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) toast.error(error.message)
    else { auth.setProfile(null); toast.success('You are signed out.') }
  }
  const dashboardPath = auth.profile?.role === 'admin' ? '/admin' : '/dashboard'
  useEffect(() => {
    document.body.classList.toggle('menu-open', mobileMenu)
    if (!mobileMenu) return () => document.body.classList.remove('menu-open')
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMobileMenu(false) }
    const desktop = window.matchMedia('(min-width: 901px)')
    const closeOnDesktop = () => { if (desktop.matches) setMobileMenu(false) }
    window.addEventListener('keydown', closeOnEscape)
    desktop.addEventListener('change', closeOnDesktop)
    return () => {
      document.body.classList.remove('menu-open')
      window.removeEventListener('keydown', closeOnEscape)
      desktop.removeEventListener('change', closeOnDesktop)
    }
  }, [mobileMenu])

  return (
    <div className={`app-shell ${location.pathname === '/' ? `home-shell${isSupabaseConfigured ? '' : ' home-shell-setup'}` : ''}`}>
      {!isSupabaseConfigured && <div className="setup-banner"><CircleHelp size={15} /> Supabase isn’t connected yet. Add your project keys to <code>.env</code> to enable live data and account features.</div>}
      <button className={`menu-backdrop ${mobileMenu ? 'is-open' : ''}`} onClick={() => setMobileMenu(false)} aria-label="Close navigation" tabIndex={mobileMenu ? 0 : -1} />
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" to="/" aria-label="Nearli home"><span className="brand-mark"><Navigation size={19} fill="currentColor" /></span>nearli<span className="brand-dot">.</span></Link>
          <nav id="site-nav" aria-label="Primary" className={`main-nav ${mobileMenu ? 'open' : ''}`}>
            <Link to="/explore" aria-current={location.pathname === '/explore' ? 'page' : undefined} onClick={() => setMobileMenu(false)}>Explore</Link>
            <a href="/#categories" onClick={() => setMobileMenu(false)}>Categories</a>
            <a href="/#how-it-works" onClick={() => setMobileMenu(false)}>How it works</a>
            <a href="/#pricing" onClick={() => setMobileMenu(false)}>Pricing</a>
          </nav>
          <div className="header-actions">
            {auth.profile ? (
              <>
                <NotificationBell />
                <Link to={dashboardPath} className="header-dashboard"><span className="avatar">{auth.profile.full_name?.slice(0, 1) || 'U'}</span><span className="header-user">{auth.profile.full_name || 'My account'}</span></Link>
                <Link to="/profile" className={`header-profile-link ${location.pathname === '/profile' ? 'active' : ''}`} aria-label="Profile"><UserRound size={16} /><span>Profile</span></Link>
                <button className="icon-button logout-button" onClick={logout} title="Sign out"><LogOut size={17} /></button>
              </>
            ) : <><Link className="login-link" to="/login">Log in</Link><Link className="button button-dark header-cta" to="/promote">Promote your business <ArrowRight size={15} /></Link></>}
          </div>
          <button className={`mobile-menu-button ${mobileMenu ? 'is-open' : ''}`} onClick={() => setMobileMenu((open) => !open)} aria-controls="site-nav" aria-expanded={mobileMenu} aria-label={mobileMenu ? 'Close menu' : 'Open menu'}>{mobileMenu ? <X /> : <Menu />}</button>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<HomePage profile={auth.profile} />} />
          <Route path="/explore" element={<ExplorePage profile={auth.profile} />} />
          <Route path="/post/:slug" element={<PostPage profile={auth.profile} />} />
          <Route path="/login" element={auth.profile ? <Navigate to={dashboardPath} replace /> : <AuthPage onAuthenticated={auth.refresh} />} />
          <Route path="/promote" element={<RequestPage profile={auth.profile} />} />
          <Route path="/dashboard" element={<OwnerDashboard profile={auth.profile} loading={auth.loading} />} />
          <Route path="/profile" element={<ProfilePage profile={auth.profile} loading={auth.loading} onLogout={logout} onProfileUpdated={auth.refresh} />} />
          <Route path="/admin" element={<AdminDashboard profile={auth.profile} loading={auth.loading} queryClient={queryClient} />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
      <MobileTabBar profile={auth.profile} pathname={location.pathname} hash={location.hash} />
    </div>
  )
}

function NotificationBell() {
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()
  const { data: notifications = [] } = useQuery({ queryKey: ['notifications'], queryFn: fetchNotifications, enabled: Boolean(supabase) })
  useEffect(() => {
    const openNotifications = () => setOpen(true)
    window.addEventListener('nearli:open-notifications', openNotifications)
    return () => window.removeEventListener('nearli:open-notifications', openNotifications)
  }, [])
  useEffect(() => {
    if (!supabase) return
    let active = true
    let channel: ReturnType<typeof supabase.channel> | undefined
    void supabase.auth.getUser().then(({ data, error }) => {
      if (error) throw error
      if (!data.user || !active) return
      channel = supabase
        .channel(`notifications-${data.user.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${data.user.id}` }, () => {
          void queryClient.invalidateQueries({ queryKey: ['notifications'] })
        })
        .subscribe()
    }).catch((error) => console.error('Notification realtime subscription failed:', error))
    return () => {
      active = false
      if (channel && supabase) void supabase.removeChannel(channel)
    }
  }, [queryClient])
  const unread = notifications.filter((item: any) => !item.is_read).length
  const markRead = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    onError: (error) => toast.error(error.message),
  })
  return <div className="notification-wrap"><button className="icon-button notification-button" aria-label="Notifications" onClick={() => setOpen((value) => !value)}><MessageCircle size={17} />{unread > 0 && <span className="notification-count">{unread > 9 ? '9+' : unread}</span>}</button>{open && <div className="notification-popover"><div className="notification-heading"><b>Your updates</b><span>{unread} unread</span></div>{notifications.length ? notifications.slice(0, 8).map((notification: any) => <button className={`notification-item ${notification.is_read ? 'read' : ''}`} key={notification.id} onClick={() => { if (!notification.is_read) markRead.mutate(notification.id) }}><span className="notification-dot" /><span><b>{notification.title}</b><small>{notification.message}</small><time>{new Date(notification.created_at).toLocaleDateString()}</time></span></button>) : <div className="notification-empty">Nothing new for now.</div>}</div>}</div>
}

function MobileTabBar({ profile, pathname, hash }: { profile: Profile | null; pathname: string; hash: string }) {
  const navigate = useNavigate()
  const isAdmin = profile?.role === 'admin'
  const isActive = (path: string) => path === '/' ? pathname === '/' : pathname === path
  const isAdminSectionActive = (id: string) => pathname === '/admin' && (hash === `#${id}` || (!hash && id === 'admin-dashboard'))
  const openAdminSection = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    event.preventDefault()
    const target = `/admin#${id}`
    navigate(target)
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      })
    }))
  }
  const openNotifications = () => window.dispatchEvent(new Event('nearli:open-notifications'))
  return <nav className={`mobile-tab-bar ${profile?.role === 'business_owner' ? 'has-promotion' : ''} ${isAdmin ? 'has-admin' : ''}`} aria-label="Quick navigation">
    {isAdmin ? <>
      <a href="/admin#admin-dashboard" className={isAdminSectionActive('admin-dashboard') ? 'active' : ''} aria-current={isAdminSectionActive('admin-dashboard') ? 'page' : undefined} onClick={(event) => openAdminSection(event, 'admin-dashboard')}><LayoutDashboard size={18} /><span>Dashboard</span></a>
      <a href="/admin#admin-requests" className={isAdminSectionActive('admin-requests') ? 'active' : ''} aria-current={isAdminSectionActive('admin-requests') ? 'page' : undefined} onClick={(event) => openAdminSection(event, 'admin-requests')}><ClipboardList size={18} /><span>Requests</span></a>
      <a href="/admin#admin-businesses" className={isAdminSectionActive('admin-businesses') ? 'active' : ''} aria-current={isAdminSectionActive('admin-businesses') ? 'page' : undefined} onClick={(event) => openAdminSection(event, 'admin-businesses')}><Building2 size={18} /><span>Businesses</span></a>
      <a href="/admin#admin-locations" className={isAdminSectionActive('admin-locations') ? 'active' : ''} aria-current={isAdminSectionActive('admin-locations') ? 'page' : undefined} onClick={(event) => openAdminSection(event, 'admin-locations')}><MapPin size={18} /><span>Locations</span></a>
    </> : <>
      <Link to="/" className={isActive('/') ? 'active' : ''} aria-current={isActive('/') ? 'page' : undefined}><House size={18} /><span>Home</span></Link>
      <Link to="/explore" className={isActive('/explore') ? 'active' : ''} aria-current={isActive('/explore') ? 'page' : undefined}><Search size={18} /><span>Explore</span></Link>
      {profile?.role === 'business_owner' && <Link to="/promote" className={isActive('/promote') ? 'active' : ''} aria-current={isActive('/promote') ? 'page' : undefined}><Store size={18} /><span>Promotion</span></Link>}
    </>}
    {profile
      ? <button type="button" onClick={openNotifications}><Bell size={18} /><span>Notifications</span></button>
      : <Link to="/login"><Bell size={18} /><span>Notifications</span></Link>}
    <Link to={profile ? '/profile' : '/login'} className={isActive('/profile') ? 'active' : ''} aria-current={isActive('/profile') ? 'page' : undefined}><UserRound size={18} /><span>Profile</span></Link>
  </nav>
}

function HomePage({ profile }: { profile: Profile | null }) {
  const heroContentRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const content = heroContentRef.current
    if (!content || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const context = gsap.context(() => {
      const entrance = gsap.timeline({ defaults: { ease: 'power3.out' } })
      entrance
        .fromTo('.home-shell .site-header', { opacity: 0, y: -14 }, { opacity: 1, y: 0, duration: 0.65, clearProps: 'all' })
        .fromTo('.home-shell .main-nav a, .home-shell .header-actions > *', { opacity: 0, y: -7 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.045, clearProps: 'all' }, '-=0.28')
        .fromTo('.hero-badge', { opacity: 0, scale: 0.94, y: 10 }, { opacity: 1, scale: 1, y: 0, duration: 0.5, clearProps: 'all' }, '-=0.1')
        .fromTo('.hero-art', { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.8, clearProps: 'all' }, '-=0.35')
        .fromTo('.hero-heading', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.65, clearProps: 'all' }, '-=0.62')
        .fromTo('.hero-heading span', { opacity: 0, yPercent: 24 }, { opacity: 1, yPercent: 0, duration: 0.55, clearProps: 'all' }, '-=0.28')
        .fromTo('.hero-subtitle', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.5, clearProps: 'all' }, '-=0.24')
        .fromTo('.hero-search', { opacity: 0, y: 12, scale: 0.985 }, { opacity: 1, y: 0, scale: 1, duration: 0.55, clearProps: 'all' }, '-=0.18')
        .fromTo('.hero-actions > *', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.42, stagger: 0.09, clearProps: 'all' }, '-=0.2')
        .fromTo('.hero-highlights > *', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.07, clearProps: 'all' }, '-=0.16')
    })
    return () => context.revert()
  }, [])
  return (
    <>
      <section className="hero-section">
        <div className="hero-inner content-width">
          <Suspense fallback={<div className="hero-art hero-art-loading" aria-hidden="true" />}><HeroMarketingShowcase /></Suspense>
          <div className="hero-copy" ref={heroContentRef}>
            <div className="hero-badge"><Sparkles size={16} /> LOCAL DISCOVERY, A LITTLE CLOSER</div>
            <h1 className="hero-heading">Find your next<br /><span>local favorite.</span></h1>
            <p className="hero-subtitle">Discover neighborhood offers, independent shops and useful local services—all in one place.</p>
            <ExploreSearch />
            <div className="hero-actions"><Link className="hero-primary-action" to="/explore">Explore local offers <ArrowRight size={16} /></Link><Link className="hero-secondary-action" to="/promote">Promote your business <ArrowUpRight size={15} /></Link></div>
            <div className="hero-trust hero-highlights"><span><Search size={16} /><b>Find local offers</b><small>Worth a closer look</small></span><span><MapPin size={16} /><b>Explore your area</b><small>State to district</small></span><span><Heart size={16} /><b>Support local shops</b><small>Discover your next favorite</small></span></div>
          </div>
        </div>
      </section>
      <AreaDiscoverySection />
      <HomePromotionSections profile={profile} />
      <section className="trust-strip"><div className="content-width trust-strip-inner"><span>Discover more of your neighbourhood</span><div><span><MapPin size={15} /> Hyperlocal by design</span><span><ShieldCheck size={15} /> Thoughtfully curated</span><span><Sparkles size={15} /> Powered by local stories</span></div></div></section>
      <section className="section content-width" id="categories">
        <div className="section-heading"><div><div className="eyebrow">A LITTLE BIT OF EVERYTHING</div><h2>Find your kind of <span>local.</span></h2><p>From your next favourite meal to the expert around the corner.</p></div><Link className="text-link" to="/explore">Explore everything <ArrowRight size={16} /></Link></div>
        <CategoryGrid />
      </section>
      <section className="neighbourhood-section" id="how-it-works"><div className="content-width neighbourhood-inner"><div className="neighbourhood-art"><div className="sun-disc" /><div className="building building-one" /><div className="building building-two" /><div className="building building-three" /><div className="tree tree-one" /><div className="tree tree-two" /><div className="street-scribble" /><div className="neighbourhood-stamp"><span>MADE FOR</span><b>your<br />neighbourhood</b><span>AND THE PEOPLE IN IT</span></div></div><div className="neighbourhood-copy"><div className="eyebrow">LOCAL LOOKS GOOD ON YOU</div><h2>Every neighbourhood<br />has a <span>story.</span></h2><p>And the best way to find it is one small discovery at a time. Nearli brings the independent shops, brilliant makers and everyday favourites in your area into one easy place.</p><div className="value-points"><div><span className="value-icon"><Search size={17} /></span><span><b>Find what feels right</b><small>Search the places and services that make your day.</small></span></div><div><span className="value-icon"><Heart size={17} /></span><span><b>Back the businesses you love</b><small>Discover independent locals and help them thrive.</small></span></div><div><span className="value-icon"><MapPin size={17} /></span><span><b>Keep it close to home</b><small>Explore your street, your city, your way.</small></span></div></div></div></div></section>
      <PricingSection />
      <section className="owner-cta-section"><div className="content-width owner-cta"><div className="cta-decoration">N.</div><div className="eyebrow">A BUSINESS WITH A STORY?</div><h2>Your next regular<br />might be <span>right nearby.</span></h2><p>Help more people discover what you do. Start with a simple introduction to your business, and we’ll take it from there.</p><div><Link to="/promote" className="button button-light">Introduce your business <ArrowRight size={16} /></Link><span className="cta-small">No online payment. Our team will be in touch.</span></div><div className="cta-orb orb-one" /><div className="cta-orb orb-two" /></div></section>
    </>
  )
}

function HomePromotionSections({ profile }: { profile: Profile | null }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['home-promotions'],
    queryFn: async () => {
      const [firstPage, secondPage] = await Promise.all([
        fetchPosts({ page: 0 }),
        fetchPosts({ page: 1 }),
      ])
      const uniquePosts = [...new Map([...firstPage, ...secondPage].map((post) => [post.id, post])).values()]
      return {
        elite: uniquePosts.filter((post) => post.subscription_plan === 'elite').slice(0, 6),
        promotions: uniquePosts.filter((post) => post.subscription_plan !== 'elite').slice(0, 20),
      }
    },
    enabled: isSupabaseConfigured,
  })

  return <div className="home-promotions">
    <section className="section content-width home-elite-section">
      <div className="section-heading"><div><div className="eyebrow"><BadgeCheck size={13} /> ELITE SPOTLIGHT</div><h2>Standout finds, <span>nearby.</span></h2><p>Discover featured offers from businesses promoting across Nearli.</p></div><Link className="text-link" to="/explore">Explore all offers <ArrowRight size={16} /></Link></div>
      {isError ? <div className="empty-state"><p>Elite promotions couldn’t be loaded. Please try again later.</p></div>
        : isLoading ? <FeedGrid posts={[]} loading profile={null} page={0} />
          : data?.elite.length ? <div className="post-grid">{data.elite.map((post, index) => <PostCard post={post} key={post.id} index={index} profile={profile} />)}</div>
            : <div className="home-promotion-empty"><Sparkles size={17} /><span>Elite promotions will appear here as businesses are featured.</span></div>}
    </section>
    <section className="section content-width home-all-promotions">
      <div className="section-heading"><div><div className="eyebrow">FRESH LOCAL FINDS</div><h2>More offers to <span>explore.</span></h2><p>Browse the latest promotions from local businesses.</p></div><Link className="text-link" to="/explore">Find your offer <ArrowRight size={16} /></Link></div>
      {isError ? <div className="empty-state"><p>Promotions couldn’t be loaded. Please try again later.</p></div>
        : isLoading ? <FeedGrid posts={[]} loading profile={null} page={0} />
          : data?.promotions.length ? <div className="post-grid">{data.promotions.map((post, index) => <PostCard post={post} key={post.id} index={index} profile={profile} />)}</div>
            : <div className="home-promotion-empty"><Search size={17} /><span>No additional promotions are available yet. Check back soon.</span></div>}
      {data?.promotions.length ? <div className="home-more-link"><Link className="button button-outline" to="/explore">Explore all promotions <ArrowRight size={14} /></Link></div> : null}
    </section>
  </div>
}

function ExploreSearch({ initialSearch = '' }: { initialSearch?: string }) {
  const [value, setValue] = useState(initialSearch)
  const navigate = useNavigate()
  const submit = (event: React.FormEvent) => { event.preventDefault(); navigate(`/explore${value ? `?q=${encodeURIComponent(value)}` : ''}`) }
  return <form className="hero-search" onSubmit={submit}><span className="search-icon"><Search size={19} /></span><input value={value} onChange={(event) => setValue(event.target.value)} placeholder="Find an offer, place or service" aria-label="Find a local offer" /><span className="search-divider" /><button type="button" className="location-mini" onClick={() => navigate('/explore')}><MapPin size={16} /><span>Everywhere</span><ChevronDown size={14} /></button><button className="search-submit" aria-label="Find offers"><ArrowRight size={19} /></button></form>
}

function CategoryGrid() {
  const { data: categories = [] } = useQuery({ queryKey: ['categories'], queryFn: fetchCategories, enabled: isSupabaseConfigured })
  const fallbacks = ['Restaurants', 'Fashion', 'Electronics', 'Grocery', 'Fitness', 'Beauty', 'Real estate', 'Healthcare']
  const items = categories.length ? categories.slice(0, 8) : fallbacks.map((name) => ({ id: name, name, slug: name.toLowerCase().replaceAll(' ', '-'), icon: null }))
  const colors = ['peach', 'blue', 'green', 'lavender', 'yellow', 'rose', 'sand', 'mint']
  return <div className="category-grid">{items.map((category, index) => <Link className="category-tile" to={`/explore?category=${encodeURIComponent(category.slug)}`} key={category.id}><span className={`category-art ${colors[index % colors.length]}`}><span className="category-number">{categoryIcons[category.slug] ?? String(index + 1).padStart(2, '0')}</span><span className="category-shape">{category.name.slice(0, 1)}</span><ArrowUpRight size={16} className="category-arrow" /></span><span className="category-name">{category.name}<ArrowRight size={13} /></span></Link>)}</div>
}

function ExplorePage({ profile }: { profile: Profile | null }) {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [debounced, setDebounced] = useState(search)
  const [locationId, setLocationId] = useState(params.get('districtId') || params.get('stateId') || '')
  const [category, setCategory] = useState(params.get('category') ?? '')
  const [page, setPage] = useState(0)
  useEffect(() => { const timer = window.setTimeout(() => setDebounced(search), 350); return () => window.clearTimeout(timer) }, [search])
  useEffect(() => { setParams((current) => { if (debounced) current.set('q', debounced); else current.delete('q'); if (category) current.set('category', category); else current.delete('category'); return current }, { replace: true }) }, [debounced, category, setParams])
  const filters = useMemo<FeedFilters>(() => ({ search: debounced, category, locationId, page }), [debounced, category, locationId, page])
  const { data: posts = [], isLoading, isError } = useQuery({ queryKey: ['posts', filters], queryFn: () => fetchPosts(filters), enabled: isSupabaseConfigured })
  return <div className="explore-page content-width"><div className="page-kicker"><span>NEARLI / DISCOVER</span><span><MapPin size={14} /> Around you</span></div><div className="explore-title-row"><div><div className="eyebrow">THE GOOD STUFF, NEARBY</div><h1>Find something <span>local.</span></h1><p>Discover independent businesses and special finds around your neighbourhood.</p></div><div className="explore-count"><span>01</span><small>YOUR LOCAL<br />DISCOVERY GUIDE</small></div></div><div className="explore-controls"><label className="explore-input"><Search size={18} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }} placeholder="Search a business, service or something you need" /><kbd>↵</kbd></label><LocationPicker initialStateId={params.get('stateId') ?? ''} initialDistrictId={params.get('districtId') ?? ''} onChange={(id, stateId, districtId) => { setLocationId(id ?? ''); setPage(0); setParams((current) => { if (stateId) current.set('stateId', stateId); else current.delete('stateId'); if (districtId) current.set('districtId', districtId); else current.delete('districtId'); return current }, { replace: true }) }} /><label className="category-select"><Filter size={16} /><select value={category} onChange={(event) => { setCategory(event.target.value); setPage(0) }}><option value="">All categories</option><CategoryOptions /></select><ChevronDown size={15} /></label></div><div className="explore-chips"><button className={!category ? 'active' : ''} onClick={() => setCategory('')}>Everything</button><CategoryChips onSelect={(value) => { setCategory(value); setPage(0) }} selected={category} /><span className="chips-end"><span className="open-dot" /> Live discoveries</span></div><FeedGrid posts={posts} loading={isLoading} error={isError} profile={profile} onNext={() => setPage((p) => p + 1)} page={page} /></div>
}

function CategoryOptions() {
  const { data = [] } = useQuery({ queryKey: ['categories'], queryFn: fetchCategories, enabled: isSupabaseConfigured })
  return <>{data.map((category) => <option value={category.slug} key={category.id}>{category.name}</option>)}</>
}

function CategoryChips({ onSelect, selected }: { onSelect: (value: string) => void; selected: string }) {
  const { data = [] } = useQuery({ queryKey: ['categories'], queryFn: fetchCategories, enabled: isSupabaseConfigured })
  return <>{data.slice(0, 5).map((category) => <button key={category.id} className={selected === category.slug ? 'active' : ''} onClick={() => onSelect(selected === category.slug ? '' : category.slug)}>{category.name}</button>)}</>
}

function AreaDiscoverySection() {
  const [stateId, setStateId] = useState('')
  const navigate = useNavigate()
  const statesQuery = useQuery({
    queryKey: ['locations', 'states'],
    queryFn: () => fetchLocationsByType('state'),
    enabled: isSupabaseConfigured,
  })
  const placesQuery = useQuery({
    queryKey: ['locations', 'districts', stateId],
    queryFn: () => fetchLocationsByType('district', stateId),
    enabled: isSupabaseConfigured && Boolean(stateId),
  })
  const states = statesQuery.data ?? []
  const places = placesQuery.data ?? []

  return <section className="area-discovery-section">
    <div className="content-width area-discovery-inner">
      <div className="area-discovery-heading">
        <div className="eyebrow">START SOMEWHERE CLOSE</div>
        <h2>Find your <span>place.</span></h2>
        <p>Choose a state to see the places we cover.</p>
      </div>
      <div className="area-discovery-content">
        <div className="area-discovery-label"><MapPin size={15} /> Pick a state</div>
        {statesQuery.isLoading
          ? <p className="area-discovery-hint">Loading locations…</p>
          : statesQuery.isError
            ? <p className="area-discovery-hint">Locations couldn’t be loaded. Please try again later.</p>
            : states.length
              ? <div className="area-discovery-options" aria-label="Available states">
                {states.map((state) => <button
                  type="button"
                  key={state.id}
                  className={stateId === state.id ? 'active' : ''}
                  aria-pressed={stateId === state.id}
                  onClick={() => setStateId(state.id)}
                >{state.name}</button>)}
              </div>
              : <p className="area-discovery-hint">No locations have been added yet.</p>}
        {stateId && <div className="area-discovery-places">
          <div className="area-discovery-label">{placesQuery.isLoading ? 'Loading places…' : `Places in ${states.find((state) => state.id === stateId)?.name ?? 'this state'}`}</div>
          {placesQuery.isError
            ? <p className="area-discovery-hint">Places couldn’t be loaded. Please try again later.</p>
            : places.length
              ? <div className="area-discovery-options area-discovery-place-options">
                {places.map((place) => <button
                  type="button"
                  className="area-discovery-place"
                  key={place.id}
                  aria-label={`Show promotions in ${place.name}`}
                  onClick={() => navigate(`/explore?stateId=${encodeURIComponent(stateId)}&districtId=${encodeURIComponent(place.id)}`)}
                ><MapPin size={13} />{place.name}</button>)}
              </div>
              : !placesQuery.isLoading && <p className="area-discovery-hint">No places listed for this state yet.</p>}
        </div>}
      </div>
    </div>
  </section>
}

function LocationPicker({ onChange, initialStateId = '', initialDistrictId = '' }: { onChange: (id: string | null, stateId: string, districtId: string) => void; initialStateId?: string; initialDistrictId?: string }) {
  const [stateId, setStateId] = useState(initialStateId)
  const [districtId, setDistrictId] = useState(initialDistrictId)
  useEffect(() => {
    setStateId(initialStateId)
    setDistrictId(initialDistrictId)
  }, [initialStateId, initialDistrictId])
  const statesQuery = useQuery({
    queryKey: ['locations', 'states'],
    queryFn: () => fetchLocationsByType('state'),
    enabled: isSupabaseConfigured,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
  const districtsQuery = useQuery({
    queryKey: ['locations', 'districts', stateId],
    queryFn: () => fetchLocationsByType('district', stateId),
    enabled: isSupabaseConfigured && Boolean(stateId),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
  const statePlaceholder = !isSupabaseConfigured
    ? 'Connect Supabase'
    : statesQuery.isLoading
      ? 'Loading states…'
      : statesQuery.isError && !statesQuery.data?.length
        ? 'States unavailable'
        : statesQuery.data?.length
          ? 'State'
          : 'No states added yet'
  const districtPlaceholder = !stateId
    ? 'Choose state first'
    : districtsQuery.isLoading
      ? 'Loading districts…'
      : districtsQuery.isError && !districtsQuery.data?.length
        ? 'Districts unavailable'
        : districtsQuery.data?.length
          ? 'District'
          : 'No districts added'

  return <div className="location-control">
    <MapPin size={16} />
    <select value={stateId} aria-label="Filter by state" disabled={!statesQuery.data?.length && statesQuery.isError} onChange={(event) => {
      const nextStateId = event.target.value
      setStateId(nextStateId)
      setDistrictId('')
      onChange(nextStateId || null, nextStateId, '')
    }}>
      <option value="">{statePlaceholder}</option>
      {(statesQuery.data ?? []).map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
    </select>
    <ChevronDown size={13} />
    <select value={districtId} aria-label="Filter by district" disabled={!stateId || (districtsQuery.isError && !districtsQuery.data?.length)} onChange={(event) => {
      const nextDistrictId = event.target.value
      setDistrictId(nextDistrictId)
      onChange(nextDistrictId || stateId || null, stateId, nextDistrictId)
    }}>
      <option value="">{districtPlaceholder}</option>
      {(districtsQuery.data ?? []).map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
    </select>
    <ChevronDown size={13} />
    <button title="Reset location" aria-label="Reset location" onClick={() => { setStateId(''); setDistrictId(''); onChange(null, '', '') }}><X size={13} /></button>
  </div>
}

function ProfilePage({ profile, loading, onLogout, onProfileUpdated }: {
  profile: Profile | null
  loading: boolean
  onLogout: () => Promise<void>
  onProfileUpdated: () => Promise<void>
}) {
  const [fullName, setFullName] = useState(profile?.full_name ?? '')
  useEffect(() => { setFullName(profile?.full_name ?? '') }, [profile?.id, profile?.full_name])

  const { data: likedPosts = [], isLoading, isError } = useQuery({
    queryKey: ['profile-liked-posts', profile?.id],
    queryFn: fetchMyLikedPosts,
    enabled: Boolean(profile && isSupabaseConfigured),
  })
  const saveName = useMutation({
    mutationFn: () => {
      if (!profile) throw new Error('Sign in to update your profile.')
      return updateProfileName(profile.id, fullName)
    },
    onSuccess: async (savedName) => {
      setFullName(savedName)
      await onProfileUpdated()
      toast.success('Your name has been updated.')
    },
    onError: (error) => toast.error(error.message),
  })

  if (loading) return <div className="page-loading"><LoaderCircle size={18} className="spin" /> Loading your profile…</div>
  if (!profile) return <Navigate to="/login" replace />

  return <div className="profile-page content-width">
    <div className="profile-page-heading">
      <div className="eyebrow">YOUR ACCOUNT</div>
      <h1>Your <span>profile.</span></h1>
      <p>Manage your details and revisit the promotions you’ve liked.</p>
    </div>
    <div className="profile-layout">
      <section className="profile-card profile-account-card">
        <div className="profile-card-heading"><span className="profile-avatar">{profile.full_name.trim().slice(0, 1).toUpperCase() || <UserRound size={23} />}</span><div><h2>Account details</h2><p>{profile.email}</p></div></div>
        <form className="profile-name-form" onSubmit={(event) => { event.preventDefault(); saveName.mutate() }}>
          <label htmlFor="profile-full-name">Your name</label>
          <input id="profile-full-name" value={fullName} onChange={(event) => setFullName(event.target.value)} maxLength={100} autoComplete="name" required />
          <button type="submit" className="button button-dark" disabled={saveName.isPending || !fullName.trim() || fullName.trim() === profile.full_name}>
            {saveName.isPending ? <LoaderCircle size={15} className="spin" /> : 'Save name'}
          </button>
        </form>
        <div className="profile-role"><span>Account type</span><b>{profile.role.replaceAll('_', ' ')}</b></div>
        <button type="button" className="profile-logout" onClick={() => void onLogout()}><LogOut size={16} /> Log out</button>
      </section>
      <section className="profile-card profile-liked-card">
        <div className="profile-liked-heading"><div><div className="eyebrow"><Heart size={13} /> YOUR COLLECTION</div><h2>Posts you’ve liked</h2><p>Promotions you’ve saved a little love for.</p></div><span className="profile-liked-count">{likedPosts.length}</span></div>
        {!isSupabaseConfigured
          ? <div className="empty-state profile-liked-empty"><div className="empty-icon"><Heart size={20} /></div><h3>Connect your account</h3><p>Connect Supabase to see the promotions you’ve liked.</p></div>
          : isLoading
            ? <div className="post-grid">{[1, 2, 3].map((n) => <div className="post-skeleton" key={n}><div /><span /><span /></div>)}</div>
            : isError
              ? <div className="empty-state profile-liked-empty"><div className="empty-icon"><CircleHelp size={20} /></div><h3>Couldn’t load your liked posts.</h3><p>Please try again in a moment.</p></div>
              : likedPosts.length
                ? <div className="post-grid profile-liked-grid">{likedPosts.map((post, index) => <PostCard post={post} key={post.id} index={index} profile={profile} />)}</div>
                : <div className="empty-state profile-liked-empty"><div className="empty-icon"><Heart size={20} /></div><h3>Your likes will live here.</h3><p>Like a promotion while exploring and it’ll be easy to find again.</p><Link className="text-link" to="/explore">Explore promotions <ArrowRight size={15} /></Link></div>}
      </section>
    </div>
  </div>
}

function FeedGrid({ posts, loading, error, profile, onNext, page }: { posts: DiscoveryPost[]; loading: boolean; error?: boolean; profile: Profile | null; onNext?: () => void; page: number }) {
  if (!isSupabaseConfigured) return <div className="empty-state"><div className="empty-icon"><MapPin size={22} /></div><h3>Your next local find is waiting.</h3><p>Connect Supabase to see live businesses, offers and discoveries in your area.</p></div>
  if (loading) return <div className="post-grid">{[1, 2, 3].map((n) => <div className="post-skeleton" key={n}><div /><span /><span /></div>)}</div>
  if (error) return <div className="empty-state"><div className="empty-icon"><CircleHelp size={22} /></div><h3>We couldn’t load discoveries.</h3><p>Check your connection or Supabase policies and try again.</p></div>
  if (!posts.length) return <div className="empty-state"><div className="empty-icon"><Search size={22} /></div><h3>No local discoveries just yet.</h3><p>Try a different search or location. New promotions will show up here once published.</p></div>
  return <><div className="post-grid">{posts.map((post, index) => <PostCard post={post} key={post.id} index={index} profile={profile} />)}</div>{posts.length === 24 && onNext && <div className="pagination"><button onClick={onNext}>Show more nearby <ArrowDownRight size={15} /></button><span>Page {page + 1}</span></div>}</>
}

function PostCard({ post, index, profile }: { post: DiscoveryPost; index: number; profile: Profile | null }) {
  const [liked, setLiked] = useState(false)
  const [saved, setSaved] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { data: likedIds = [] } = useQuery({ queryKey: ['likes'], queryFn: fetchMyLikes, enabled: Boolean(profile && isSupabaseConfigured) })
  const { data: savedIds = [] } = useQuery({ queryKey: ['saved-posts'], queryFn: fetchMySavedPosts, enabled: Boolean(profile && isSupabaseConfigured) })
  useEffect(() => { setLiked(likedIds.includes(post.id)) }, [likedIds, post.id])
  useEffect(() => { setSaved(savedIds.includes(post.id)) }, [savedIds, post.id])
  useEffect(() => { void recordAnalytics(post.id, 'impression').catch((error) => console.error(error)) }, [post.id])
  const likeMutation = useMutation({
    mutationFn: () => togglePostLike(post.id, liked),
    onMutate: async () => { const previous = liked; setLiked(!previous); return { previous } },
    onError: (error, _variables, context) => { setLiked(context?.previous ?? false); toast.error(profile ? error.message : 'Sign in to save a little love for this place.') },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['likes'] }); void queryClient.invalidateQueries({ queryKey: ['profile-liked-posts'] }); void queryClient.invalidateQueries({ queryKey: ['posts'] }); void queryClient.invalidateQueries({ queryKey: ['home-promotions'] }) },
  })
  const saveMutation = useMutation({
    mutationFn: () => toggleSavedPost(post.id, saved),
    onMutate: () => { const previous = saved; setSaved(!previous); return { previous } },
    onError: (error, _variables, context) => { setSaved(context?.previous ?? false); toast.error(profile ? error.message : 'Sign in to save this post.') },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['saved-posts'] }); toast.success(saved ? 'Removed from saved posts' : 'Saved for later') },
  })
  const url = `${window.location.origin}/post/${post.slug}`
  const trackShare = async () => {
    try { await recordAnalytics(post.id, 'share'); await queryClient.invalidateQueries({ queryKey: ['posts'] }) }
    catch (error) { console.error('Share tracking failed:', error) }
  }
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: `${post.title} · ${post.business_name}`, text: post.description, url }); await trackShare() } catch (error) { if ((error as Error).name !== 'AbortError') toast.error('Could not share this post.') }
    } else setShareOpen(true)
  }
  const openPost = () => { void recordAnalytics(post.id, 'view').catch((error) => console.error(error)); navigate(`/post/${post.slug}`) }
  return <motion.article className="post-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * .045, duration: .28 }}><button className="post-image-button" onClick={openPost} aria-label={`View ${post.title}`}><img className="post-image" src={post.image_url} alt={post.title} loading="lazy" /><span className={`plan-badge ${post.subscription_plan}`}>{post.subscription_plan === 'elite' ? <BadgeCheck size={12} /> : post.subscription_plan === 'premium' ? <Sparkles size={12} /> : <span className="badge-dot" />}{post.subscription_plan}</span><span className="image-location"><MapPin size={12} />{post.location_name}</span></button><div className="post-body"><div className="post-business-row"><span className="business-monogram">{post.business_name?.slice(0, 1)}</span><span><b>{post.business_name}</b><small>{post.category_name} · {post.location_name}</small></span><span className="sponsored-label">Sponsored</span></div><button className="post-title-button" onClick={openPost}><h3>{post.title}</h3></button><p className="post-description">{post.description}</p><div className="post-stats"><span><Eye size={14} />{formatCount(post.view_count)}</span><span><Share2 size={14} />{formatCount(post.share_count)}</span></div><div className="post-actions"><button className={`post-action ${liked ? 'liked' : ''}`} disabled={likeMutation.isPending} onClick={() => { if (!profile) { toast('Sign in to like local businesses.', { action: { label: 'Sign in', onClick: () => navigate('/login') } }); return }; likeMutation.mutate() }} aria-label={liked ? 'Unlike post' : 'Like post'}><Heart size={17} fill={liked ? 'currentColor' : 'none'} />{liked ? 'Liked' : 'Like'}</button><button className={`post-action ${saved ? 'liked' : ''}`} onClick={() => { if (!profile) { toast('Sign in to save local businesses.', { action: { label: 'Sign in', onClick: () => navigate('/login') } }); return }; saveMutation.mutate() }} aria-label={saved ? 'Remove saved post' : 'Save post'}><Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />{saved ? 'Saved' : 'Save'}</button><button className="post-action" onClick={() => navigator.share ? void share() : setShareOpen(true)}><Share2 size={16} />Share</button><button className="post-action post-view" onClick={openPost}>View <ArrowRight size={15} /></button></div></div>{shareOpen && <ShareDialog post={post} onClose={() => setShareOpen(false)} onShared={() => void trackShare()} />}</motion.article>
}

function ShareDialog({ post, onClose, onShared }: { post: DiscoveryPost; onClose: () => void; onShared: () => void }) {
  const url = `${window.location.origin}/post/${post.slug}`
  const message = `${post.title} — ${post.business_name}`
  const encoded = encodeURIComponent(`${message} ${url}`)
  const platforms = [
    { name: 'WhatsApp', icon: MessageCircle, url: `https://wa.me/?text=${encoded}`, color: 'whatsapp' },
    { name: 'Facebook', icon: Facebook, url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, color: 'facebook' },
    { name: 'Telegram', icon: Navigation, url: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(message)}`, color: 'telegram' },
    { name: 'X', icon: ExternalLink, url: `https://twitter.com/intent/tweet?text=${encodeURIComponent(message)}&url=${encodeURIComponent(url)}`, color: 'x' },
  ]
  const copy = async () => { try { await navigator.clipboard.writeText(url); onShared(); toast.success('Link copied to clipboard.'); onClose() } catch { toast.error('Could not copy the link. Copy it from the address bar instead.') } }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><motion.div className="share-modal" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}><button className="modal-close" onClick={onClose}><X size={17} /></button><div className="eyebrow">PASS THE GOOD STUFF ON</div><h3>Share a local find.</h3><p>{post.title} · {post.business_name}</p><div className="share-options">{platforms.map(({ name, icon: Icon, url: target, color }) => <a className="share-option" href={target} target="_blank" rel="noreferrer" key={name} onClick={onShared}><span className={`share-icon ${color}`}><Icon size={18} /></span><span>{name}</span></a>)}</div><button className="copy-link-button" onClick={() => void copy()}><span>{url}</span><span>Copy link</span></button></motion.div></div>
}

function PostPage({ profile }: { profile: Profile | null }) {
  const { slug = '' } = useParams()
  const [liked, setLiked] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: post, isLoading } = useQuery({ queryKey: ['post', slug], queryFn: () => fetchPostBySlug(slug), enabled: isSupabaseConfigured })
  const { data: likedIds = [] } = useQuery({ queryKey: ['likes'], queryFn: fetchMyLikes, enabled: Boolean(profile && isSupabaseConfigured) })
  const likeMutation = useMutation({
    mutationFn: () => togglePostLike(post!.id, liked),
    onMutate: () => { setLiked(!liked) },
    onError: (error) => { setLiked(liked); toast.error(error.message) },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['likes'] }); void queryClient.invalidateQueries({ queryKey: ['post', slug] }); void queryClient.invalidateQueries({ queryKey: ['posts'] }); void queryClient.invalidateQueries({ queryKey: ['home-promotions'] }) },
  })
  const reportMutation = useMutation({
    mutationFn: ({ reason, description }: { reason: string; description: string }) => reportPost(post!.id, reason, description),
    onSuccess: () => { toast.success('Thanks. Your report has been sent to our team.'); setReportOpen(false) },
    onError: (error) => toast.error(error.message),
  })
  useEffect(() => {
    if (!post) return
    void recordAnalytics(post.id, 'view').catch((error) => console.error(error))
    document.title = `${post.title} | ${post.business_name} — Nearli`
    setMeta('description', post.description)
    setMeta('og:title', `${post.title} | ${post.business_name}`, 'property')
    setMeta('og:description', post.description, 'property')
    setMeta('og:image', post.image_url, 'property')
    setMeta('og:url', window.location.href, 'property')
    setCanonical(window.location.href)
    return () => { document.title = 'Nearli — discover your neighbourhood'; setCanonical(`${window.location.origin}/`) }
  }, [post])
  useEffect(() => {
    if (post) setLiked(likedIds.includes(post.id))
  }, [post?.id, likedIds])
  if (isLoading) return <div className="page-loading"><LoaderCircle className="spin" /> Finding this local spot…</div>
  if (!isSupabaseConfigured) return <div className="page-loading">Connect Supabase to open live promotions.</div>
  if (!post) return <NotFound />
  const trackShare = async () => {
    try { await recordAnalytics(post.id, 'share'); await queryClient.invalidateQueries({ queryKey: ['post', slug] }) }
    catch (error) { console.error('Share tracking failed:', error) }
  }
  const share = async () => {
    const url = window.location.href
    if (navigator.share) {
      try { await navigator.share({ title: `${post.title} · ${post.business_name}`, text: post.description, url }); await trackShare() }
      catch (error) { if ((error as Error).name !== 'AbortError') toast.error('Could not share this post.') }
    } else setShareOpen(true)
  }
  const shopLocation = [post.business_address, post.business_location_name].filter(Boolean).join(', ')
  const mapQuery = post.business_latitude != null && post.business_longitude != null
    ? `${post.business_latitude},${post.business_longitude}`
    : [post.business_name, shopLocation].filter(Boolean).join(', ')
  const mapUrl = mapQuery ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}` : null
  return <div className="post-detail content-width"><Link to="/explore" className="back-link"><ChevronLeft size={16} /> Back to discoveries</Link><div className="detail-grid"><img className="detail-image" src={post.image_url} alt={post.title} /><div className="detail-copy"><span className={`plan-badge ${post.subscription_plan}`}>{post.subscription_plan} · Sponsored</span><div className="eyebrow">{post.category_name} / {post.location_name}</div><h1>{post.title}</h1><p className="detail-description">{post.description}</p><div className="detail-business"><span className="business-monogram large">{post.business_name.slice(0, 1)}</span><span><b>{post.business_name}</b><small><MapPin size={13} />{post.business_location_name || post.location_name}</small></span></div>{shopLocation && <div className="detail-shop-location"><span className="detail-shop-location-icon"><MapPin size={17} /></span><span className="detail-shop-location-copy"><b>Shop location</b><small>{shopLocation}</small></span>{mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer">Open in Maps <ExternalLink size={13} /></a>}</div>}<div className="detail-metrics"><span><Eye size={16} />{formatCount(post.view_count)} views</span><span><Share2 size={16} />{formatCount(post.share_count)} shares</span></div><div className="detail-buttons"><button className={`button ${liked ? 'button-liked' : 'button-outline'}`} onClick={() => { if (!profile) { toast('Sign in to like local businesses.', { action: { label: 'Sign in', onClick: () => navigate('/login') } }); return }; likeMutation.mutate() }} disabled={likeMutation.isPending}><Heart size={15} fill={liked ? 'currentColor' : 'none'} />{liked ? 'Liked' : 'Like'}</button><button className="button button-outline" onClick={() => void share()}><Share2 size={15} />Share</button><button className="button button-outline" onClick={() => { if (!profile) { toast('Sign in to report a post.', { action: { label: 'Sign in', onClick: () => navigate('/login') } }); return }; setReportOpen(true) }}>Report</button>{post.website_url && <a className="button button-dark" href={post.website_url} target="_blank" rel="noreferrer" onClick={() => void recordAnalytics(post.id, 'website_click')}>Visit website <ExternalLink size={15} /></a>}{post.business_phone && <a className="button button-outline" href={`tel:${post.business_phone}`} onClick={() => void recordAnalytics(post.id, 'phone_click')}>Call business</a>}{post.whatsapp_number && <a className="button button-outline" href={`https://wa.me/${post.whatsapp_number.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" onClick={() => void recordAnalytics(post.id, 'whatsapp_click')}>WhatsApp</a>}<Link className="button button-outline" to={`/explore?category=${post.category_slug}`}>More like this</Link></div>{!profile && <div className="sign-in-nudge"><LockKeyhole size={15} /> Sign in to like and save local businesses. <Link to="/login">Sign in</Link></div>}</div></div>{shareOpen && <ShareDialog post={post} onClose={() => setShareOpen(false)} onShared={() => void trackShare()} />}{reportOpen && <ReportDialog onClose={() => setReportOpen(false)} onSubmit={(values) => reportMutation.mutate(values)} submitting={reportMutation.isPending} />}</div>
}

function setMeta(key: string, value: string, attribute = 'name') {
  let element = document.querySelector(`meta[${attribute}="${key}"]`)
  if (!element) { element = document.createElement('meta'); element.setAttribute(attribute, key); document.head.appendChild(element) }
  element.setAttribute('content', value)
}

function setCanonical(url: string) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link) }
  link.href = url
}

function AuthPage({ onAuthenticated }: { onAuthenticated: () => Promise<void> }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [role, setRole] = useState<'customer' | 'business_owner'>('business_owner')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const signInWithGoogle = async () => {
    if (!supabase) { toast.error('Add Supabase credentials to .env before signing in.'); return }
    setLoading(true)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/explore` },
      })
      if (error) throw error
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Google sign-in failed.')
      setLoading(false)
    }
  }
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) { toast.error('Add Supabase credentials to .env before signing in.'); return }
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    setLoading(true)
    try {
      if (mode === 'register') {
        const fullName = String(form.get('name') ?? '').trim()
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName, role } } })
        if (error) throw error
        if (!data.session) { toast.success('Check your email to confirm your account, then sign in.'); setMode('login'); return }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
      await onAuthenticated()
      toast.success(mode === 'register' ? 'Your account is ready.' : 'Welcome back.')
      navigate(role === 'customer' ? '/explore' : '/dashboard')
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Authentication failed.') }
    finally { setLoading(false) }
  }
  return <div className="auth-page content-width"><div className="auth-decoration"><div className="auth-decoration-circle" /><span>GOOD THINGS<br />HAPPEN NEARBY</span><div className="auth-decoration-pin"><Navigation size={22} fill="currentColor" /></div></div><div className="auth-card"><div className="eyebrow">{mode === 'login' ? 'WELCOME BACK' : 'A GOOD PLACE TO BEGIN'}</div><h1>{mode === 'login' ? 'Come on in.' : 'Find your people.'}</h1><p>{mode === 'login' ? 'Your neighbourhood has something new.' : 'Create your Nearli account to get started.'}</p>{mode === 'register' && <div className="role-choice"><button className={role === 'business_owner' ? 'selected' : ''} onClick={() => setRole('business_owner')} type="button"><Store size={16} /> Business owner</button><button className={role === 'customer' ? 'selected' : ''} onClick={() => setRole('customer')} type="button"><Users size={16} /> Customer</button></div>}<form onSubmit={submit} className="auth-form">{mode === 'register' && <label>Your name<input name="name" required placeholder="What should we call you?" autoComplete="name" /></label>}<label>Email address<input name="email" required type="email" placeholder="you@example.com" autoComplete="email" /></label><label>Password<input name="password" required type="password" minLength={8} placeholder="At least 8 characters" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label><button className="button button-dark auth-submit" disabled={loading}>{loading ? <LoaderCircle className="spin" size={17} /> : mode === 'login' ? 'Sign in' : 'Create account'}<ArrowRight size={16} /></button></form>{mode === 'login' && <><div className="auth-or"><span>or continue with</span></div><button className="google-sign-in" type="button" onClick={() => void signInWithGoogle()} disabled={loading}><svg aria-hidden="true" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 38.05 46.98 31.91 46.98 24.55Z" /><path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.55 2.56 10.78l7.97-6.19Z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.14 1.45-4.88 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" /></svg>Continue with Google</button><p className="google-account-note">New Google accounts are created as customer accounts.</p></>}<div className="auth-switch">{mode === 'login' ? 'New to Nearli?' : 'Already have an account?'} <button onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create an account' : 'Sign in'}</button></div><div className="auth-safety"><ShieldCheck size={15} /> Your account role is assigned securely when you sign up. Admin access can only be granted by an existing administrator.</div></div></div>
}

const requestSchema = z.object({
  ownerName: z.string().min(2, 'Enter your name.'),
  ownerPhone: z.string().min(7, 'Enter a contact number.').max(20),
  businessName: z.string().min(2, 'Enter a business name.'),
  categoryId: z.string().min(1, 'Choose a category.'),
  locationId: z.string().min(1, 'Choose a district.'),
  address: z.string().min(5, 'Enter a business address.'),
  websiteUrl: z.string().url('Enter a valid website URL.').or(z.literal('')).refine((value) => !value || /^https?:\/\//i.test(value), 'Use an HTTP or HTTPS website link.').default(''),
  mobileAppUrl: z.string().url('Enter a valid app link.').or(z.literal('')).refine((value) => !value || /^https?:\/\//i.test(value), 'Use an HTTP or HTTPS app link.').default(''),
  whatsappNumber: z.string().default(''),
  title: z.string().min(3, 'Add a title for your promotion.').max(100),
  description: z.string().min(10, 'Tell customers a little more.').max(1000),
  plan: z.enum(['normal', 'premium', 'elite']),
  image: z.custom<File>((value) => value instanceof File && value.size > 0, 'Choose an image.').refine((file) => file.size <= 8 * 1024 * 1024, 'Image must be 8 MB or smaller.').refine((file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type), 'Use a JPG, PNG or WebP image.'),
})
type RequestValues = z.output<typeof requestSchema>

function RequestPage({ profile }: { profile: Profile | null }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: categories = [] } = useQuery({ queryKey: ['categories'], queryFn: fetchCategories, enabled: isSupabaseConfigured })
  const methods = useForm<z.input<typeof requestSchema>, unknown, RequestValues>({
    resolver: zodResolver(requestSchema),
    defaultValues: { ownerName: profile?.full_name ?? '', ownerPhone: profile?.phone ?? '', plan: 'normal' },
  })
  const mutation = useMutation({
    mutationFn: submitMarketingRequest,
    onSuccess: () => { toast.success('Request sent. Our team will be in touch.'); void queryClient.invalidateQueries({ queryKey: ['owner-requests'] }); navigate('/dashboard') },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Your request could not be submitted.'),
  })
  if (!profile) return <div className="request-gate content-width"><div className="request-gate-card"><span className="eyebrow">ONE SMALL STEP</span><h1>Introduce your business.</h1><p>Sign in or create a business owner account to tell us about your business and promotion.</p><Link className="button button-dark" to="/login">Sign in to get started <ArrowRight size={16} /></Link></div></div>
  if (profile.role !== 'business_owner' && profile.role !== 'admin') return <div className="request-gate content-width"><div className="request-gate-card"><span className="eyebrow">BUSINESS OWNERS</span><h1>This space is for local businesses.</h1><p>Your account is registered as a customer. Sign up with a separate business owner account to request a promotion.</p><Link className="button button-dark" to="/login">Switch account <ArrowRight size={16} /></Link></div></div>
  const { register, handleSubmit, setValue, watch, formState: { errors } } = methods
  const chosenPlan = watch('plan')
  const selectedFile = watch('image')
  return <div className="request-page content-width"><div className="request-heading"><div className="eyebrow">GROWING TOGETHER, LOCALLY</div><h1>Let’s introduce your <span>business.</span></h1><p>Tell us what makes your place special. Our team will be in touch to talk through the next steps.</p></div><div className="request-layout"><form className="request-form" onSubmit={handleSubmit((values) => mutation.mutate(values))}><div className="form-section"><span className="form-step">01</span><div className="form-section-copy"><h2>A little about you.</h2><p>So we know who to get in touch with.</p></div><div className="form-fields two-col"><FormInput label="Your name" error={errors.ownerName?.message}><input {...register('ownerName')} placeholder="Full name" /></FormInput><FormInput label="Phone number" error={errors.ownerPhone?.message}><input {...register('ownerPhone')} type="tel" placeholder="+91 98765 43210" /></FormInput></div></div><div className="form-section"><span className="form-step">02</span><div className="form-section-copy"><h2>Your local business.</h2><p>Help nearby customers find their way to you.</p></div><div className="form-fields two-col"><FormInput label="Business name" error={errors.businessName?.message}><input {...register('businessName')} placeholder="The name people know you by" /></FormInput><FormInput label="Category" error={errors.categoryId?.message}><select {...register('categoryId')}><option value="">Choose a category</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></FormInput><FormInput label="District" error={errors.locationId?.message}><RequestLocationSelect register={register} setValue={setValue} /></FormInput><FormInput label="Full address" error={errors.address?.message}><input {...register('address')} placeholder="Street, area, city" /></FormInput></div></div><div className="form-section"><span className="form-step">03</span><div className="form-section-copy"><h2>What would you like to share?</h2><p>A promotion, a new product, or what makes your place worth a visit.</p></div><div className="form-fields"><FormInput label="Promotion title" error={errors.title?.message}><input {...register('title')} placeholder="Make it warm, clear and inviting" /></FormInput><FormInput label="A short introduction" error={errors.description?.message}><textarea {...register('description')} rows={4} placeholder="What should a customer know before they stop by?" /></FormInput><div className="optional-links-heading"><b>Have a website or mobile app?</b><small>Add a link if you have one. Both fields are optional.</small></div><FormInput label="Website URL (optional)" error={errors.websiteUrl?.message}><input {...register('websiteUrl')} type="url" placeholder="https://yourbusiness.com" /></FormInput><FormInput label="Mobile app link (optional)" error={errors.mobileAppUrl?.message}><input {...register('mobileAppUrl')} type="url" placeholder="https://app-store-or-play-store-link" /></FormInput><FormInput label="Marketing image" hint="JPG, PNG or WebP · up to 8 MB" error={errors.image?.message}><label className="upload-field"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => methods.setValue('image', event.target.files?.[0] as File, { shouldValidate: true })} /><span className="upload-placeholder"><Plus size={18} />{selectedFile instanceof File ? selectedFile.name : 'Choose a promotional image'}</span></label></FormInput></div></div><div className="form-section plan-form-section"><span className="form-step">04</span><div className="form-section-copy"><h2>Choose how you’d like to show up.</h2><p>Pick a starting plan. Our team will confirm the details with you personally.</p></div><div className="plan-options">{plans.map((plan) => <label key={plan.id} className={`plan-option ${plan.className} ${chosenPlan === plan.id ? 'chosen' : ''}`}><input type="radio" value={plan.id} {...register('plan')} /><span className="plan-option-top"><span><plan.icon size={16} /> {plan.name}</span><span>₹{plan.price}<small> / mo</small></span></span><span className="plan-option-copy">{plan.detail}</span></label>)}</div><p className="manual-payment-note"><WalletCards size={16} /> No online payment. Our team will contact you about payment and confirm it manually before your promotion is published.</p></div><button className="button button-dark request-submit" disabled={mutation.isPending}>{mutation.isPending ? <LoaderCircle size={17} className="spin" /> : 'Send my introduction'}<ArrowRight size={16} /></button></form><aside className="request-aside"><div className="aside-note"><span className="aside-icon"><MessageCircle size={18} /></span><h3>People, not payment screens.</h3><p>After you send your request, a real member of our team will be in touch to discuss your promotion and arrange payment offline.</p></div><div className="aside-steps"><div className="eyebrow">WHAT HAPPENS NEXT</div>{['Your introduction reaches our team', 'We’ll call or email to learn more', 'Payment is arranged directly', 'Your promotion goes live after approval'].map((step, index) => <div className="aside-step" key={step}><span>{index + 1}</span><p>{step}</p></div>)}</div><div className="aside-footer"><ShieldCheck size={15} /> You stay in control of your business account.</div></aside></div></div>
}

function RequestLocationSelect({ register, setValue }: { register: UseFormRegister<z.input<typeof requestSchema>>; setValue: UseFormSetValue<z.input<typeof requestSchema>> }) {
  const [country, setCountry] = useState('')
  const [state, setState] = useState('')
  const [district, setDistrict] = useState('')
  const levels = [country, state, district]
  const localRegistration = register('locationId')
  return <div className="location-field"><div className="location-levels">{levels.map((selectedId, level) => <LocationLevel key={level} level={level} parentId={level === 0 ? null : levels[level - 1] || null} value={selectedId} registration={level === 2 ? localRegistration : undefined} onSelect={(id) => { const setters = [setCountry, setState, setDistrict]; setters[level](id); setters.slice(level + 1).forEach((setter) => setter('')); if (level < 2) setValue('locationId', '', { shouldValidate: true }) }} />)}</div></div>
}

function LocationLevel({ level, parentId, value, onSelect, registration }: { level: number; parentId: string | null; value: string; onSelect: (id: string) => void; registration?: UseFormRegisterReturn }) {
  const titles = ['Country', 'State', 'District']
  const enabled = isSupabaseConfigured && (level === 0 || Boolean(parentId))
  const listNames = ['countries', 'states', 'districts']
  const { data = [], isPending, isError } = useQuery({
    queryKey: ['locations', parentId, level],
    queryFn: () => fetchLocations(parentId),
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
  const placeholder = !enabled
    ? `Choose ${titles[level - 1]?.toLowerCase()} first`
    : isPending
    ? `Loading ${listNames[level]}…`
      : isError && !data.length
        ? `${titles[level]} list unavailable`
        : !data.length
        ? `No ${listNames[level]} added yet`
          : titles[level]
  return <select {...registration} value={value} disabled={!enabled || (isPending && !data.length) || (isError && !data.length)} onChange={(event) => { onSelect(event.target.value); if (registration) void registration.onChange(event) }}><option value="">{placeholder}</option>{data.map((item: { id: string; name: string }) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
}

function FormInput({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return <label className={`form-control ${error ? 'has-error' : ''}`}><span>{label}{hint && <small>{hint}</small>}</span>{children}{error && <small className="field-error">{error}</small>}</label>
}

function OwnerDashboard({ profile, loading }: { profile: Profile | null; loading: boolean }) {
  const [days, setDays] = useState(30)
  const { data: requests = [], isLoading } = useQuery({ queryKey: ['owner-requests'], queryFn: fetchOwnerRequests, enabled: profile?.role === 'business_owner' })
  const endDate = new Date()
  const startDate = new Date()
  startDate.setDate(endDate.getDate() - days + 1)
  const toDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  const dateFrom = toDateKey(startDate)
  const dateTo = toDateKey(endDate)
  const { data: analytics = [], isLoading: analyticsLoading, isError: analyticsError, refetch: refetchAnalytics } = useQuery({
    queryKey: ['owner-analytics', profile?.id, dateFrom, dateTo],
    queryFn: () => fetchOwnerAnalytics(dateFrom, dateTo),
    enabled: profile?.role === 'business_owner',
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  })
  if (loading) return <div className="page-loading"><LoaderCircle size={18} className="spin" /> Loading your account…</div>
  if (!profile) return <Navigate to="/login" replace />
  if (profile.role !== 'business_owner') return <Navigate to={profile.role === 'admin' ? '/admin' : '/explore'} replace />
  const published = requests.filter((request: { status: string }) => request.status === 'published').length
  const pending = requests.filter((request: { status: string }) => !['published', 'rejected', 'cancelled'].includes(request.status)).length
  return <div className="dashboard-page content-width">
    <div className="dashboard-welcome"><div><div className="eyebrow">YOUR LOCAL BUSINESS SPACE</div><h1>Good to see you, <span>{profile.full_name.split(' ')[0]}.</span></h1><p>Here’s how your Nearli introductions are coming along.</p></div><Link className="button button-dark" to="/promote"><Plus size={17} /> New promotion</Link></div>
    <div className="dashboard-stats"><StatCard icon={TicketPercent} value={requests.length} label="Introductions" /><StatCard icon={Eye} value={published} label="Published" /><StatCard icon={TrendingUp} value={pending} label="In progress" /><StatCard icon={WalletCards} value="Manual" label="Payment method" /></div>
    <Suspense fallback={<div className="analytics-panel analytics-loading">Loading your analytics…</div>}><OwnerAnalyticsChart data={analytics} days={days} onDaysChange={setDays} loading={analyticsLoading} error={analyticsError} onRetry={() => void refetchAnalytics()} /></Suspense>
    <section className="dashboard-panel"><div className="panel-heading"><div><div className="eyebrow">YOUR PROMOTIONS</div><h2>Every introduction, in one place.</h2></div><span className="panel-count">{requests.length} total</span></div>{isLoading ? <div className="dashboard-loading">Loading your requests…</div> : !requests.length ? <div className="empty-state dashboard-empty"><div className="empty-icon"><Building2 size={21} /></div><h3>Your first introduction starts here.</h3><p>Share what makes your business special with the people who live nearby.</p><Link to="/promote" className="text-link">Introduce your business <ArrowRight size={15} /></Link></div> : <div className="request-list">{requests.map((request: any) => <div className="request-row" key={request.id}><div className="request-row-icon"><Store size={17} /></div><div className="request-row-title"><b>{request.business_profiles?.business_name ?? request.marketing_title}</b><small>{request.marketing_title} · {new Date(request.submitted_at).toLocaleDateString()}</small></div><span className={`status-pill status-${request.status}`}>{request.status.replaceAll('_', ' ')}</span><span className={`plan-badge ${request.requested_plan}`}>{request.requested_plan}</span>{request.rejection_reason && <span className="reason-text">{request.rejection_reason}</span>}</div>)}</div>}</section>
    <div className="dashboard-bottom-note"><ShieldCheck size={16} /> Payment and publication are managed securely by Nearli administrators. You can’t publish or change your approved promotions directly.</div>
  </div>
}

function StatCard({ icon: Icon, value, label }: { icon: typeof Eye; value: string | number; label: string }) {
  return <div className="stat-card"><span className="stat-icon"><Icon size={17} /></span><strong>{value}</strong><span>{label}</span></div>
}

function AdminBusinessDirectory() {
  const [search, setSearch] = useState('')
  const [expandedBusiness, setExpandedBusiness] = useState<string | null>(null)
  const { data: businesses = [], isLoading, isError } = useQuery({
    queryKey: ['admin-business-directory'],
    queryFn: fetchAdminBusinessDirectory,
  })
  const normalizedSearch = search.trim().toLowerCase()
  const filteredBusinesses = businesses.filter((business: any) => [
    business.business_name,
    business.profiles?.full_name,
    business.profiles?.email,
    business.phone,
    business.email,
    business.categories?.name,
  ].some((value) => String(value ?? '').toLowerCase().includes(normalizedSearch)))

  return <section className="dashboard-panel business-directory" id="admin-businesses">
    <div className="panel-heading"><div><div className="eyebrow">BUSINESS DIRECTORY</div><h2>Shop and promotion records.</h2></div><span className="panel-count">{businesses.length} businesses</span></div>
    <label className="business-directory-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search business, owner, email or phone" /></label>
    {isLoading ? <div className="dashboard-loading">Loading business records…</div>
      : isError ? <div className="empty-state"><p>Business records could not be loaded. Check Supabase connectivity and administrator access.</p></div>
        : !filteredBusinesses.length ? <div className="empty-state"><p>{businesses.length ? 'No businesses match this search.' : 'No business profiles have been submitted yet.'}</p></div>
          : <div className="business-directory-list">{filteredBusinesses.map((business: any) => {
            const isExpanded = expandedBusiness === business.id
            return <article className="business-directory-card" key={business.id}>
              <div className="business-directory-row">
                <div className="business-directory-mark"><Store size={17} /></div>
                <div className="business-directory-title">
                  <b>{business.business_name}</b>
                  <small>{business.categories?.name ?? 'Uncategorized'} · {business.profiles?.full_name ?? 'Owner not available'} · {business.phone ?? 'No phone'}</small>
                </div>
                <span className={`status-pill ${business.is_suspended ? 'status-rejected' : 'status-published'}`}>{business.is_suspended ? 'Suspended' : 'Active'}</span>
                <button className="button button-outline" aria-expanded={isExpanded} onClick={() => setExpandedBusiness(isExpanded ? null : business.id)}>{isExpanded ? 'Hide details' : 'View all details'}</button>
              </div>
              {isExpanded && <AdminBusinessDetails business={business} />}
            </article>
          })}</div>}
  </section>
}

function AdminBusinessDetails({ business }: { business: any }) {
  const locationName = (id: string | null) => id ? business.locationMap.get(id)?.name ?? 'Location unavailable' : null
  const locationPath = business.locations.map((location: { name: string }) => location.name).join(' → ')
  const ownerEmail = business.profiles?.email ?? business.email
  return <div className="business-detail-body">
    <div className="business-profile-details">
      {business.logo_url && <SecureBusinessLogo imageUrl={business.logo_url} />}
      <div className="business-detail-grid">
        <DetailValue label="Business" value={business.business_name} />
        <DetailValue label="Category" value={business.categories?.name} />
        <DetailValue label="Owner" value={business.profiles?.full_name} />
        <DetailValue label="Owner account email" value={business.profiles?.email} />
        <DetailValue label="Business email" value={business.email} />
        <DetailValue label="Owner phone" value={business.profiles?.phone} />
        <DetailValue label="Business phone" value={business.phone} />
        <DetailValue label="WhatsApp" value={business.whatsapp_number} />
        <DetailValue label="Website" value={business.website_url ? <a href={business.website_url} target="_blank" rel="noreferrer">{business.website_url} <ExternalLink size={11} /></a> : null} />
        <DetailValue label="Mobile app link" value={business.mobile_app_url ? <a href={business.mobile_app_url} target="_blank" rel="noreferrer">{business.mobile_app_url} <ExternalLink size={11} /></a> : null} />
        <DetailValue label="Location hierarchy" value={locationPath || 'Not set'} />
        <DetailValue label="Complete address" value={business.full_address} />
        <DetailValue label="Coordinates" value={business.latitude != null && business.longitude != null ? `${business.latitude}, ${business.longitude}` : null} />
        <DetailValue label="Business ID" value={business.id} />
        <DetailValue label="Created" value={formatAdminDate(business.created_at)} />
        <DetailValue label="Last updated" value={formatAdminDate(business.updated_at)} />
      </div>
      {business.description && <div className="business-description-detail"><b>Business description</b><p>{business.description}</p></div>}
    </div>

    <section className="business-detail-section">
      <div className="business-subheading"><h3>Marketing requests</h3><span>{business.requests.length}</span></div>
      {business.requests.length ? business.requests.map((request: any) => <article className="business-promotion-detail" key={request.id}>
        <div className="business-promotion-header"><b>{request.marketing_title}</b><span className={`status-pill status-${request.status}`}>{request.status.replaceAll('_', ' ')}</span><span className={`plan-badge ${request.requested_plan}`}>{request.requested_plan}</span></div>
        {request.image_url && <SecureMarketingImage imageUrl={request.image_url} />}
        <p>{request.description}</p>
        <div className="business-detail-grid compact">
          <DetailValue label="Request ID" value={request.id} />
          <DetailValue label="Approval" value={request.approval_status} />
          <DetailValue label="Payment status" value={request.payment_status} />
          <DetailValue label="Target location" value={locationName(request.target_location_id)} />
          <DetailValue label="Submitted" value={formatAdminDate(request.submitted_at)} />
          <DetailValue label="Reviewed" value={formatAdminDate(request.reviewed_at)} />
          <DetailValue label="Reviewed by" value={request.reviewed_by} />
          <DetailValue label="Rejection / change reason" value={request.rejection_reason} />
          <DetailValue label="Admin notes" value={request.admin_notes} />
        </div>
      </article>) : <p className="business-detail-empty">No marketing requests.</p>}
    </section>

    <section className="business-detail-section">
      <div className="business-subheading"><h3>Promotions</h3><span>{business.posts.length}</span></div>
      {business.posts.length ? business.posts.map((post: any) => <article className="business-promotion-detail" key={post.id}>
        <div className="business-promotion-header"><b>{post.title}</b><span className={`status-pill status-${post.publication_status}`}>{post.publication_status}</span><span className={`plan-badge ${post.subscription_plan}`}>{post.subscription_plan}</span></div>
        {post.image_url && <SecureMarketingImage imageUrl={post.image_url} />}
        <p>{post.description}</p>
        <div className="business-detail-grid compact">
          <DetailValue label="Post ID" value={post.id} />
          <DetailValue label="Public slug" value={post.slug} />
          <DetailValue label="Request ID" value={post.request_id} />
          <DetailValue label="Subscription ID" value={post.subscription_id} />
          <DetailValue label="Target location" value={locationName(post.target_location_id)} />
          <DetailValue label="Approval" value={post.approval_status} />
          <DetailValue label="Featured" value={post.is_featured ? 'Yes' : 'No'} />
          <DetailValue label="Published" value={formatAdminDate(post.published_at)} />
          <DetailValue label="Expires" value={formatAdminDate(post.expires_at)} />
          <DetailValue label="Impressions" value={post.engagement.impression ?? 0} />
          <DetailValue label="Views" value={post.engagement.view ?? 0} />
          <DetailValue label="Shares" value={post.engagement.share ?? 0} />
          <DetailValue label="Website clicks" value={post.engagement.website_click ?? 0} />
          <DetailValue label="Phone clicks" value={post.engagement.phone_click ?? 0} />
          <DetailValue label="WhatsApp clicks" value={post.engagement.whatsapp_click ?? 0} />
        </div>
      </article>) : <p className="business-detail-empty">No promotion posts have been published or drafted.</p>}
    </section>

    <section className="business-detail-section">
      <div className="business-subheading"><h3>Subscriptions</h3><span>{business.subscriptions.length}</span></div>
      {business.subscriptions.length ? business.subscriptions.map((subscription: any) => <div className="business-record-row" key={subscription.id}>
        <b>{subscription.subscription_plans?.name ?? 'Plan'}</b><span>{subscription.status}</span><span>{subscription.payment_status}</span><span>{subscription.subscription_plans?.currency ?? 'INR'} {subscription.subscription_plans?.monthly_price ?? '—'}</span><span>{formatAdminDate(subscription.start_date)} – {formatAdminDate(subscription.expiry_date)}</span><small>ID {subscription.id}{subscription.is_complimentary ? ` · Complimentary: ${subscription.complimentary_reason ?? 'reason not supplied'}` : ''}</small>
      </div>) : <p className="business-detail-empty">No subscriptions.</p>}
    </section>

    <section className="business-detail-section">
      <div className="business-subheading"><h3>Manual payment history</h3><span>{business.payments.length}</span></div>
      {business.payments.length ? business.payments.map((payment: any) => <div className="business-record-row" key={payment.id}>
        <b>{payment.currency} {payment.amount}</b><span>{payment.payment_method ?? '—'}</span><span>{payment.payment_status}</span><span>{formatAdminDate(payment.received_at)}</span><small>Reference: {payment.transaction_reference ?? '—'} · Confirmed by: {payment.confirmed_by ?? '—'} · Payment ID: {payment.id}</small>
        {payment.admin_notes && <small>Admin notes: {payment.admin_notes}</small>}
      </div>) : <p className="business-detail-empty">No manual payments recorded.</p>}
    </section>
    {ownerEmail && <div className="business-contact-actions"><a className="button button-outline" href={`mailto:${ownerEmail}`}>Email owner <ExternalLink size={13} /></a>{business.phone && <a className="button button-outline" href={`tel:${business.phone}`}>Call business</a>}</div>}
  </div>
}

function DetailValue({ label, value }: { label: string; value: React.ReactNode }) {
  const displayValue = value === null || value === undefined || value === '' ? '—' : value
  return <div className="business-detail-value"><span>{label}</span><b>{displayValue}</b></div>
}

function SecureBusinessLogo({ imageUrl }: { imageUrl: string }) {
  const { data: previewUrl } = useQuery({
    queryKey: ['business-logo-preview', imageUrl],
    queryFn: () => createBusinessLogoPreview(imageUrl),
  })
  return previewUrl ? <img className="business-logo-preview" src={previewUrl} alt="Business logo" loading="lazy" /> : null
}

function formatAdminDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : '—'
}

function AdminDashboard({ profile, loading, queryClient }: { profile: Profile | null; loading: boolean; queryClient: ReturnType<typeof useQueryClient> }) {
  const location = useLocation()
  const [paymentRequest, setPaymentRequest] = useState<string | null>(null)
  const [requestTab, setRequestTab] = useState<'new' | 'published' | 'cancelled'>('new')
  const { data: requests = [], isLoading } = useQuery({ queryKey: ['admin-requests'], queryFn: fetchAdminRequests, enabled: profile?.role === 'admin' })
  const { data: stats } = useQuery({ queryKey: ['admin-stats'], queryFn: fetchAdminStats, enabled: profile?.role === 'admin' })
  const review = useMutation({ mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' }) => reviewRequest(id, action), onSuccess: () => { toast.success('Request review saved.'); void queryClient.invalidateQueries({ queryKey: ['admin-requests'] }); void queryClient.invalidateQueries({ queryKey: ['admin-business-directory'] }) }, onError: (error) => toast.error(error.message) })
  const publish = useMutation({ mutationFn: publishRequest, onSuccess: () => { toast.success('Promotion published.'); void queryClient.invalidateQueries({ queryKey: ['admin-requests'] }); void queryClient.invalidateQueries({ queryKey: ['admin-business-directory'] }); void queryClient.invalidateQueries({ queryKey: ['admin-stats'] }) }, onError: (error) => toast.error(error.message) })
  const cancel = useMutation({ mutationFn: cancelAdminRequest, onSuccess: () => { toast.success('Request cancelled and any published promotion unpublished.'); setPaymentRequest(null); void queryClient.invalidateQueries({ queryKey: ['admin-requests'] }); void queryClient.invalidateQueries({ queryKey: ['admin-business-directory'] }); void queryClient.invalidateQueries({ queryKey: ['admin-stats'] }) }, onError: (error) => toast.error(error.message) })
  useEffect(() => {
    if (profile?.role !== 'admin' || !location.hash) return
    const targetId = location.hash.slice(1)
    const frame = window.requestAnimationFrame(() => document.getElementById(targetId)?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    }))
    return () => window.cancelAnimationFrame(frame)
  }, [location.hash, profile?.role])
  if (loading) return <div className="page-loading"><LoaderCircle size={18} className="spin" /> Verifying administrator access…</div>
  if (!profile) return <Navigate to="/login" replace />
  if (profile.role !== 'admin') return <div className="access-denied content-width"><ShieldCheck size={26} /><h1>Administrator access only.</h1><p>This area is protected by Supabase row-level security as well as account checks.</p><Link to="/" className="text-link">Back to Nearli <ArrowRight size={15} /></Link></div>
  const pending = requests.filter((request: any) => ['submitted', 'under_review', 'contacted', 'payment_pending'].includes(request.status)).length
  const requestGroups = {
    new: requests.filter((request: any) => !['published', 'rejected', 'cancelled'].includes(request.status)),
    published: requests.filter((request: any) => request.status === 'published'),
    cancelled: requests.filter((request: any) => ['rejected', 'cancelled'].includes(request.status)),
  }
  const visibleRequests = requestGroups[requestTab]
  const tabLabels = { new: 'New requests', published: 'Published', cancelled: 'Cancelled / rejected' }
  return (
    <div className="dashboard-page content-width admin-page">
      <div className="dashboard-welcome" id="admin-dashboard"><div><div className="eyebrow"><ShieldCheck size={14} /> ADMINISTRATION / OVERVIEW</div><h1>Platform <span>desk.</span></h1><p>Review new introductions and manage manual promotion payments.</p></div></div>
      <div className="dashboard-stats">
        <StatCard icon={Users} value={stats?.registered_users ?? '—'} label="Registered users" />
        <StatCard icon={Building2} value={stats?.businesses ?? '—'} label="Local businesses" />
        <StatCard icon={TicketPercent} value={stats?.requests ?? requests.length} label="Promotion requests" />
        <StatCard icon={WalletCards} value={stats?.pending_payments ?? pending} label="Awaiting payment" />
      </div>
      <AdminBusinessDirectory />
      <AdminLocationManager queryClient={queryClient} />
      <section className="dashboard-panel" id="admin-requests">
        <div className="panel-heading"><div><div className="eyebrow">REQUEST MANAGEMENT</div><h2>Introductions from local businesses.</h2></div><span className="panel-count">{requests.length} total</span></div>
        <div className="admin-request-tabs" role="tablist" aria-label="Promotion request status">
          {(Object.keys(tabLabels) as Array<keyof typeof tabLabels>).map((tab) => (
            <button key={tab} type="button" role="tab" aria-selected={requestTab === tab} className={requestTab === tab ? 'active' : ''} onClick={() => { setRequestTab(tab); setPaymentRequest(null) }}>
              {tabLabels[tab]}<span>{requestGroups[tab].length}</span>
            </button>
          ))}
        </div>
        {!isSupabaseConfigured ? <div className="empty-state"><p>Connect Supabase to load platform requests.</p></div>
          : isLoading ? <div className="dashboard-loading">Loading requests…</div>
            : !visibleRequests.length ? <div className="empty-state dashboard-empty"><div className="empty-icon"><Check size={21} /></div><h3>{requestTab === 'new' ? 'All caught up.' : `No ${tabLabels[requestTab].toLowerCase()} promotions.`}</h3><p>{requestTab === 'new' ? 'New business introductions will appear here when submitted.' : 'Promotions will appear here when their status changes.'}</p></div>
              : <div className="admin-request-list">{visibleRequests.map((request: any) => (
                <article className="admin-request-card" key={request.id}>
                  <div className="admin-request-top"><div className="request-row-icon"><Store size={17} /></div><div className="request-row-title"><b>{request.business_profiles?.business_name ?? 'Business'}</b><small>{request.marketing_title} · {new Date(request.submitted_at).toLocaleDateString()}</small></div><span className={`status-pill status-${request.status}`}>{request.status.replaceAll('_', ' ')}</span><span className={`plan-badge ${request.requested_plan}`}>{request.requested_plan}</span></div>
                  <div className="admin-request-content">{request.image_url && <SecureMarketingImage imageUrl={request.image_url} />}<div><p>{request.description}</p><small>{request.business_profiles?.profiles?.full_name ?? 'Owner'} · {request.business_profiles?.profiles?.email ?? ''} · {request.business_profiles?.phone ?? ''}</small>{request.business_profiles?.categories?.name && <small>{request.business_profiles.categories.name}</small>}{request.rejection_reason && <small className="admin-request-reason">Note: {request.rejection_reason}</small>}</div></div>
                  {requestTab !== 'cancelled' && <div className="admin-actions">
                    {requestTab === 'new' && <>
                      <button className="button button-outline" onClick={() => setPaymentRequest(paymentRequest === request.id ? null : request.id)}><WalletCards size={15} /> Payment management</button>
                      <button className="button button-outline admin-reject-action" onClick={() => { if (window.confirm(`Reject the request for “${request.marketing_title}”?`)) review.mutate({ id: request.id, action: 'reject' }) }} disabled={review.isPending}>Reject request</button>
                      <button className="button button-dark" onClick={() => review.mutate({ id: request.id, action: 'approve' })} disabled={review.isPending}><Check size={15} /> Approve request</button>
                      <button className="button button-outline admin-cancel-action" onClick={() => { if (window.confirm(`Cancel the request for “${request.marketing_title}”?`)) cancel.mutate(request.id) }} disabled={cancel.isPending}>Cancel request</button>
                      <button className="button button-outline" onClick={() => publish.mutate(request.id)} disabled={publish.isPending || request.status !== 'approved'}><ArrowUpRight size={15} /> Publish</button>
                    </>}
                    {requestTab === 'published' && <button className="button button-outline admin-cancel-action" onClick={() => { if (window.confirm(`Cancel “${request.marketing_title}” and take it offline?`)) cancel.mutate(request.id) }} disabled={cancel.isPending}>Cancel promotion</button>}
                  </div>}
                  {requestTab === 'new' && paymentRequest === request.id && <ManualPaymentForm request={request} onClose={() => setPaymentRequest(null)} queryClient={queryClient} />}
                </article>
              ))}</div>}
      </section>
      <div className="dashboard-bottom-note"><ShieldCheck size={16} /> Payment confirmation, subscription activation and publication are enforced by database functions and admin-only policies.</div>
    </div>
  )
}

const locationLevels: { value: LocationKind; label: string; parentType: LocationKind | null }[] = [
  { value: 'country', label: 'Country', parentType: null },
  { value: 'state', label: 'State', parentType: 'country' },
  { value: 'district', label: 'District', parentType: 'state' },
]

function AdminLocationManager({ queryClient }: { queryClient: ReturnType<typeof useQueryClient> }) {
  const [locationType, setLocationType] = useState<LocationKind>('country')
  const [parentId, setParentId] = useState('')
  const [name, setName] = useState('')
  const [countryCode, setCountryCode] = useState('')
  const { data: locations = [], isLoading, isError } = useQuery({
    queryKey: ['admin-locations'],
    queryFn: fetchAdminLocations,
  })
  const level = locationLevels.find((item) => item.value === locationType)!
  const parentOptions = locations.filter((location) => location.location_type === level.parentType && location.is_active)
  const createLocation = useMutation({
    mutationFn: () => createAdminLocation({
      name,
      locationType,
      parentId: level.parentType ? parentId : null,
      countryCode: countryCode || null,
    }),
    onSuccess: async () => {
      toast.success(`${level.label} added.`)
      setName('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-locations'] }),
        queryClient.invalidateQueries({ queryKey: ['locations'] }),
      ])
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Location could not be added.'),
  })
  const locationById = new Map(locations.map((location) => [location.id, location]))

  return <section className="dashboard-panel location-manager" id="admin-locations">
    <div className="panel-heading"><div><div className="eyebrow">LOCATION MANAGEMENT</div><h2>Build your location directory.</h2></div><span className="panel-count">{locations.length} locations</span></div>
    <p className="location-manager-intro">Add locations from the top down. Each state and district must be linked to its parent.</p>
    <form className="location-form" onSubmit={(event) => { event.preventDefault(); createLocation.mutate() }}>
      <label>Location level<select value={locationType} onChange={(event) => { setLocationType(event.target.value as LocationKind); setParentId('') }}>{locationLevels.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
      {level.parentType && <label>Parent {locationLevels.find((item) => item.value === level.parentType)?.label.toLowerCase()}<select required value={parentId} onChange={(event) => setParentId(event.target.value)}><option value="">Select parent</option>{parentOptions.map((location) => <option value={location.id} key={location.id}>{location.name}</option>)}</select></label>}
      <label>{level.label} name<input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder={`Enter ${level.label.toLowerCase()} name`} /></label>
      {locationType === 'country' && <label>Country code <input maxLength={2} minLength={2} pattern="[A-Za-z]{2}" value={countryCode} onChange={(event) => setCountryCode(event.target.value.toUpperCase())} placeholder="e.g. IN" /></label>}
      <button className="button button-dark" disabled={createLocation.isPending || !name.trim() || Boolean(level.parentType && !parentId) || (locationType === 'country' && Boolean(countryCode) && !/^[A-Z]{2}$/.test(countryCode))}>
        {createLocation.isPending ? <LoaderCircle size={15} className="spin" /> : <Plus size={15} />} Add {level.label.toLowerCase()}
      </button>
    </form>
    {locationType !== 'country' && parentOptions.length === 0 && <p className="location-manager-hint">Add an active {level.parentType} before adding a {level.label.toLowerCase()}.</p>}
    {isError ? <div className="dashboard-loading">Could not load locations. Check your Supabase connection and admin access.</div>
      : isLoading ? <div className="dashboard-loading">Loading locations…</div>
        : locations.length ? <div className="location-list">{locations.map((location: AdminLocation) => <div className="location-list-row" key={location.id}><span className="location-kind">{location.location_type.replace('_', ' ')}</span><b>{location.name}</b><small>{location.parent_id ? `Under ${locationById.get(location.parent_id)?.name ?? 'unknown parent'}` : location.country_code || 'Top level'}</small></div>)}</div>
          : <div className="empty-state location-empty"><p>No locations yet. Add a country to begin building your directory.</p></div>}
  </section>
}

function SecureMarketingImage({ imageUrl }: { imageUrl: string }) {
  const { data: previewUrl, isLoading, isError } = useQuery({
    queryKey: ['marketing-image-preview', imageUrl],
    queryFn: () => createMarketingImagePreview(imageUrl),
  })
  if (isLoading) return <div className="private-image-loading">Loading image…</div>
  if (isError || !previewUrl) return <div className="private-image-loading">Image preview unavailable</div>
  return <img src={previewUrl} alt="Submitted promotion" loading="lazy" />
}

function ManualPaymentForm({ request, onClose, queryClient }: { request: any; onClose: () => void; queryClient: ReturnType<typeof useQueryClient> }) {
  const [plan, setPlan] = useState(request.requested_plan)
  const [method, setMethod] = useState<'upi' | 'cash' | 'bank_transfer' | 'other'>('upi')
  const [amount, setAmount] = useState<number>(plans.find((item) => item.id === plan)?.price ?? 250)
  const [reference, setReference] = useState('')
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10))
  const [complimentary, setComplimentary] = useState(false)
  const [reason, setReason] = useState('')
  const mutation = useMutation({
    mutationFn: () => confirmManualPayment({ requestId: request.id, amount, method, reference, plan, startDate, expiryDate: datePlusDays(startDate, 30), complimentary, reason }),
    onSuccess: () => { toast.success('Manual payment recorded.'); void queryClient.invalidateQueries({ queryKey: ['admin-requests'] }); void queryClient.invalidateQueries({ queryKey: ['admin-business-directory'] }); onClose() },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Payment could not be recorded.'),
  })
  return <div className="payment-form"><div className="payment-form-heading"><div><div className="eyebrow">MANUAL PAYMENT</div><h3>Confirm receipt & subscription.</h3></div><button className="icon-button" onClick={onClose}><X size={16} /></button></div><div className="payment-fields"><label>Plan<select value={plan} onChange={(event) => { const value = event.target.value as typeof plan; setPlan(value); setAmount(plans.find((item) => item.id === value)?.price ?? 250) }}><option value="normal">Normal — ₹250 / month</option><option value="premium">Premium — ₹300 / month</option><option value="elite">Elite — ₹450 / month</option></select></label><label>Received amount (₹)<input type="number" min="0" value={amount} onChange={(event) => setAmount(Number(event.target.value))} disabled={complimentary} /></label><label>Payment method<select value={method} onChange={(event) => setMethod(event.target.value as typeof method)}><option value="upi">UPI</option><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="other">Other</option></select></label><label>Receipt / transaction reference<input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Optional reference" /></label><label>Subscription starts<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label></div><label className="complimentary-check"><input type="checkbox" checked={complimentary} onChange={(event) => setComplimentary(event.target.checked)} /> Mark as a complimentary promotion</label>{complimentary && <label className="complimentary-reason">Audit reason<input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Required: reason for complimentary promotion" /></label>}<p className="amount-validation">Must match the selected plan price (₹{plans.find((item) => item.id === plan)?.price}) unless explicitly marked complimentary.</p><div className="payment-form-footer"><button className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-dark" onClick={() => mutation.mutate()} disabled={mutation.isPending || (complimentary && !reason.trim()) || (!complimentary && amount !== plans.find((item) => item.id === plan)?.price)}>{mutation.isPending ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />} Confirm and activate</button></div></div>
}

function PricingSection() {
  return <section className="pricing-section content-width" id="pricing"><div className="pricing-heading"><div className="eyebrow">SIMPLE, HUMAN, LOCAL</div><h2>Good things grow<br />with <span>a little help.</span></h2><p>Choose the kind of local reach that feels right for your business.</p><span className="pricing-hand">A good place to begin <ArrowDownRight size={15} /></span></div><div className="pricing-cards">{plans.map((plan, index) => <article className={`pricing-card ${plan.className}`} key={plan.id} style={{ marginTop: index === 1 ? 0 : 26 }}><div className="pricing-card-top"><span className="pricing-icon"><plan.icon size={18} /></span><span className="pricing-plan-label">{plan.name.toUpperCase()}</span></div><h3>₹{plan.price}<small> / month</small></h3><p>{plan.detail}</p><div className="pricing-rule" /><ul>{(plan.id === 'normal' ? ['Your own business profile', 'Reach people in your area', 'Website & contact details'] : plan.id === 'premium' ? ['Everything in Normal', 'Priority within your target area', 'Premium discovery badge'] : ['Everything in Premium', 'Discovery across all locations', 'Priority in general search']).map((item) => <li key={item}><Check size={14} />{item}</li>)}</ul><Link to="/promote" className={`button ${plan.id === 'elite' ? 'button-dark' : 'button-outline'}`}>Request promotion <ArrowRight size={15} /></Link><small className="manual-plan-note">Payment arranged directly with our team</small></article>)}</div></section>
}

function Footer() {
  return <footer className="site-footer"><div className="content-width footer-main"><Link className="brand footer-brand" to="/"><span className="brand-mark"><Navigation size={17} fill="currentColor" /></span>nearli<span className="brand-dot">.</span></Link><p>A little closer to the places<br />and people around you.</p><div className="footer-links"><Link to="/explore">Discover</Link><Link to="/promote">For businesses</Link><Link to="/#pricing">Plans</Link><Link to="/login">Your account</Link></div><span className="footer-coordinate">12°55' N&nbsp; 79°08' E</span></div><div className="content-width footer-bottom"><span>© {new Date().getFullYear()} Nearli. Made for local.</span><span>Rooted nearby. Open to everywhere.</span></div></footer>
}

function NotFound() {
  return <div className="not-found content-width"><span className="eyebrow">A SMALL DETOUR</span><h1>This place doesn’t seem to be here.</h1><p>That link may have moved. Let’s find something nearby instead.</p><Link className="button button-dark" to="/explore">Explore local places <ArrowRight size={15} /></Link></div>
}

function datePlusDays(start: string, days: number) {
  const result = new Date(`${start}T00:00:00`)
  result.setDate(result.getDate() + days)
  return result.toISOString().slice(0, 10)
}

function formatCount(value: number) {
  return new Intl.NumberFormat(undefined, { notation: value > 999 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value ?? 0)
}

export default App
