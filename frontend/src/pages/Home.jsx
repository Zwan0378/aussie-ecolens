import { useState } from 'react'
import Nav from '../components/Nav'
import UploadBand from '../components/UploadBand'
import MediaGrid from '../components/MediaGrid'
import { mockMedia } from '../data/mockMedia'
import '../styles/home.css'

function Home() {
  const [searchQuery, setSearchQuery] = useState('')

  const getSectionTitle = () => {
    const q = searchQuery.trim()
    if (!q) return 'Recent observations'
    if (q.startsWith('{')) return 'Tag search results'
    return `Results for "${q}"`
  }

  return (
    <div className="home-page">
      <Nav />

      <main className="container page-top">
        <UploadBand />

        <header className="section-header">
          <h2 className="section-title">{getSectionTitle()}</h2>
        </header>

        <MediaGrid media={mockMedia} />

        <footer className="footer">
          <div className="footer-brand">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6.5 6.5h.01" />
              <path d="M17.5 6.5h.01" />
              <path d="M12 16c-3 0-5-2-5-4.5 0-1.5 1-2.5 2-2.5s1.5.5 3 .5 2-.5 3-.5 2 1 2 2.5c0 2.5-2 4.5-5 4.5" />
            </svg>
            Aussie EcoLens · FIT5225 2026 S1
          </div>
          <div>Multi-cloud · AWS + GCP · Serverless</div>
        </footer>
      </main>
    </div>
  )
}

export default Home