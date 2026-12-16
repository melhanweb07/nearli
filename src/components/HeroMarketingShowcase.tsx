import { useQuery } from '@tanstack/react-query'
import { BadgeCheck, MapPin, ShoppingBag, Sparkles, Store, TicketPercent } from 'lucide-react'
import { fetchPosts } from '../lib/api'
import { isSupabaseConfigured } from '../lib/supabase'

type GalleryCard = {
  id: string
  title: string
  businessName: string
  categoryName: string
  imageUrl: string
}

const previewCards: GalleryCard[] = [
  { id: 'preview-1', title: 'Little things, lovely finds', businessName: 'Nearli discoveries', categoryName: 'LOCAL FINDS', imageUrl: '' },
  { id: 'preview-2', title: 'Made for your everyday', businessName: 'Independent favorites', categoryName: 'AROUND THE CORNER', imageUrl: '' },
  { id: 'preview-3', title: 'Good things grow nearby', businessName: 'Explore your neighborhood', categoryName: 'MADE CLOSE BY', imageUrl: '' },
  { id: 'preview-4', title: 'A new place to love', businessName: 'Find your next favorite', categoryName: 'LOCAL STORIES', imageUrl: '' },
  { id: 'preview-5', title: 'Something worth sharing', businessName: 'Nearli discoveries', categoryName: 'FRESH IN YOUR AREA', imageUrl: '' },
  { id: 'preview-6', title: 'Your neighborhood, in focus', businessName: 'Discover what is nearby', categoryName: 'GOOD THINGS, CLOSE BY', imageUrl: '' },
]

export default function HeroMarketingShowcase() {
  const { data: posts = [] } = useQuery({
    queryKey: ['hero-marketing-showcase'],
    queryFn: () => fetchPosts({ page: 0 }),
    enabled: isSupabaseConfigured,
    staleTime: 5 * 60 * 1000,
  })

  const cards: GalleryCard[] = posts.length
    ? posts.slice(0, 12).map((post) => ({
      id: post.id,
      title: post.title,
      businessName: post.business_name,
      categoryName: post.category_name,
      imageUrl: post.image_url,
    }))
    : previewCards
  const columns = Array.from({ length: 3 }, (_, columnIndex) => {
    const columnCards = cards.filter((_, index) => index % 3 === columnIndex)
    const sourceCards = columnCards.length ? columnCards : cards
    return Array.from({ length: Math.max(3, sourceCards.length) }, (_, index) => sourceCards[index % sourceCards.length])
  })

  return <div className="hero-art hero-marketing-gallery" role="img" aria-label="Scrolling showcase of local business promotions">
    <div className="hero-showcase-header" aria-hidden="true">
      <span className="hero-showcase-brand"><Sparkles size={13} /> LOCAL SPOTLIGHT</span>
      <span className="hero-showcase-live"><i />{posts.length ? `${posts.length} LOCAL FINDS` : 'DISCOVER NEARBY'}</span>
    </div>
    <div className="hero-gallery-columns" aria-hidden="true">
      {columns.map((column, columnIndex) => <div className={`hero-gallery-column column-${columnIndex + 1}`} key={columnIndex}>
        <div className="hero-gallery-track">
          {[0, 1].map((loopIndex) => <div className="hero-gallery-loop" key={loopIndex}>
            {column.map((card, cardIndex) => {
              const variant = (columnIndex * 3 + cardIndex) % 6
              return <article className={`hero-marketing-card variant-${variant}`} key={`${card.id}-${loopIndex}-${cardIndex}`}>
                <div className={`hero-marketing-artwork artwork-${variant}`} aria-hidden="true">
                  <span className="hero-artwork-orbit" />
                  <span className="hero-artwork-mark">{card.categoryName.slice(0, 1)}</span>
                </div>
                {card.imageUrl && <img className="hero-marketing-image" src={card.imageUrl} alt="" loading={loopIndex === 0 && cardIndex === 0 ? 'eager' : 'lazy'} decoding="async" onError={(event) => { event.currentTarget.style.display = 'none' }} />}
                <span className="hero-marketing-wash" />
                <span className="hero-marketing-category">{card.categoryName}</span>
                <span className="hero-marketing-copy"><b>{card.title}</b><small>{card.businessName}</small></span>
                <span className="hero-marketing-arrow"><BadgeCheck size={14} /></span>
              </article>
            })}
          </div>)}
        </div>
      </div>)}
    </div>
    <div className="hero-floating-objects" aria-hidden="true">
      <span className="hero-floating-object hero-floating-brand"><Store size={14} /><b>LOCAL<br />BRANDS</b></span>
      <span className="hero-floating-object hero-floating-offer"><TicketPercent size={14} /><b>FRESH<br />FINDS</b></span>
      <span className="hero-floating-object hero-floating-bag"><ShoppingBag size={15} /></span>
      <span className="hero-floating-sparkle"><Sparkles size={16} /></span>
      <span className="hero-floating-orbit" />
    </div>
    <div className="hero-showcase-footer">
      <span className="hero-showcase-pin"><MapPin size={16} /></span>
      <span className="hero-showcase-footer-copy"><b>Good things, close by</b><small>Stories and offers from your area</small></span>
      <span className="hero-showcase-footer-mark">NEARLI <i /> LOCAL</span>
    </div>
  </div>
}
