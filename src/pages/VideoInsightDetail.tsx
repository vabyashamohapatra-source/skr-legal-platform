import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { collection, query, where, orderBy, limit, getDocs } from 'firebase/firestore';
import { motion } from 'motion/react';
import { ChevronLeft, Play, Share2, Check, Film, AlertCircle } from 'lucide-react';
import { db } from '../firebase';
import Navbar from '../components/Navbar';
import { VideoInsight, formatVideoDate, isSafeHttpsUrl } from '../utils/video';

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export default function VideoInsightDetail() {
  const { slug } = useParams<{ slug: string }>();
  const [video, setVideo] = useState<VideoInsight | null>(null);
  const [relatedVideos, setRelatedVideos] = useState<VideoInsight[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playbackError, setPlaybackError] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;

    const fetchVideo = async () => {
      if (!slug) {
        setError('Video not found.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');
      setPlaybackError(false);

      try {
        const videoQuery = query(
          collection(db, 'videos'),
          where('slug', '==', slug),
          where('status', '==', 'published'),
          limit(1)
        );
        const snapshot = await getDocs(videoQuery);

        if (!active) return;

        if (snapshot.empty) {
          setVideo(null);
          setError('Video not found or unavailable.');
          setLoading(false);
          return;
        }

        const found = {
          id: snapshot.docs[0].id,
          ...snapshot.docs[0].data(),
        } as VideoInsight;

        setVideo(found);

        // Fetch related latest published videos
        const relatedQuery = query(
          collection(db, 'videos'),
          where('status', '==', 'published'),
          orderBy('publishedAt', 'desc'),
          limit(4)
        );
        const relatedSnap = await getDocs(relatedQuery);
        if (!active) return;

        const related = relatedSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as VideoInsight)
          .filter((item) => item.id !== found.id)
          .slice(0, 3);

        setRelatedVideos(related);
      } catch (err) {
        console.error('Error loading video:', err);
        if (active) setError('Unable to load this video right now.');
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchVideo();

    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!video) return;

    const prevTitle = document.title;
    const pageUrl = `${window.location.origin}/video-insights/${video.slug}`;
    const desc = (
      video.description ||
      'Explore legal developments, important judgments and informative discussions from SKR Legal.'
    ).slice(0, 160);

    document.title = `${video.title} | SKR Legal Learnings`;
    upsertMetaTag('name', 'description', desc);
    upsertMetaTag('property', 'og:type', 'video.other');
    upsertMetaTag('property', 'og:title', video.title);
    upsertMetaTag('property', 'og:description', desc);
    upsertMetaTag('property', 'og:url', pageUrl);
    if (isSafeHttpsUrl(video.thumbnailUrl)) {
      upsertMetaTag('property', 'og:image', video.thumbnailUrl);
      upsertMetaTag('name', 'twitter:image', video.thumbnailUrl);
    }
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', video.title);
    upsertMetaTag('name', 'twitter:description', desc);

    const jsonLd = document.createElement('script');
    jsonLd.type = 'application/ld+json';
    jsonLd.id = 'video-insight-jsonld';
    const uploadDate = video.publishedAt?.toDate
      ? video.publishedAt.toDate().toISOString()
      : undefined;
    jsonLd.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: video.title,
      description: desc,
      thumbnailUrl: isSafeHttpsUrl(video.thumbnailUrl) ? [video.thumbnailUrl] : undefined,
      contentUrl: isSafeHttpsUrl(video.videoUrl) ? video.videoUrl : undefined,
      uploadDate,
    });
    document.getElementById('video-insight-jsonld')?.remove();
    document.head.appendChild(jsonLd);

    return () => {
      document.title = prevTitle;
      document.getElementById('video-insight-jsonld')?.remove();
    };
  }, [video]);

  const handleCopyLink = async () => {
    const shareUrl = `${window.location.origin}/video-insights/${video?.slug || slug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/video-insights/${video?.slug || slug}` : '';
  const whatsappUrl = video
    ? `https://wa.me/?text=${encodeURIComponent(`${video.title} — ${shareUrl}`)}`
    : '';
  const linkedInUrl = shareUrl
    ? `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`
    : '';

  return (
    <div className="min-h-screen bg-[#050a30] text-white selection:bg-[#d4af37] selection:text-[#050a30]">
      <Navbar />

      <main className="pt-32 pb-24 px-6 md:px-12 max-w-5xl mx-auto">
        <Link
          to="/video-insights"
          className="inline-flex items-center text-gray-400 hover:text-[#d4af37] transition-colors mb-10 uppercase tracking-widest text-xs font-medium"
        >
          <ChevronLeft size={16} className="mr-2" /> Back to Learnings
        </Link>

        {loading ? (
          <div className="flex justify-center items-center py-24">
            <div className="w-8 h-8 border-2 border-[#d4af37] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : error || !video ? (
          <div className="text-center py-20 bg-[#0a1142] border border-white/10 px-6">
            <h1 className="text-2xl font-serif mb-4">{error || 'Video not found'}</h1>
            <Link to="/video-insights" className="text-[#d4af37] hover:underline text-sm">
              Return to Learnings
            </Link>
          </div>
        ) : (
          <motion.article initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            {/* Responsive Video Player */}
            <div className="bg-[#020518] border border-white/10 aspect-video w-full overflow-hidden mb-8">
              {playbackError || !isSafeHttpsUrl(video.videoUrl) ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-gray-300">
                  <AlertCircle size={36} className="text-[#d4af37] mb-3" />
                  <p className="font-serif text-xl mb-2">Unable to play this video</p>
                  <p className="text-sm text-gray-400 font-light max-w-md">
                    Your browser may not support this video format, or the video is temporarily unavailable.
                  </p>
                </div>
              ) : (
                <video
                  controls
                  playsInline
                  preload="metadata"
                  poster={isSafeHttpsUrl(video.thumbnailUrl) ? video.thumbnailUrl : undefined}
                  onError={() => setPlaybackError(true)}
                  className="w-full h-full bg-black"
                >
                  <source src={video.videoUrl} />
                  Your browser does not support video playback.
                </video>
              )}
            </div>

            {/* Video Metadata & Share Controls */}
            <header className="mb-10 pb-8 border-b border-white/10">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-5">
                <div className="text-[#d4af37] text-xs uppercase tracking-widest">
                  {formatVideoDate(video.publishedAt || video.createdAt)}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex items-center px-3.5 py-2 border border-white/15 hover:border-[#d4af37] text-xs uppercase tracking-widest text-gray-200 hover:text-[#d4af37] transition-colors"
                  >
                    {copied ? <Check size={14} className="mr-1.5" /> : <Share2 size={14} className="mr-1.5" />}
                    {copied ? 'Link Copied' : 'Copy Link'}
                  </button>
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center px-3.5 py-2 border border-white/15 hover:border-[#d4af37] text-xs uppercase tracking-widest text-gray-200 hover:text-[#d4af37] transition-colors"
                  >
                    WhatsApp
                  </a>
                  <a
                    href={linkedInUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center px-3.5 py-2 border border-white/15 hover:border-[#d4af37] text-xs uppercase tracking-widest text-gray-200 hover:text-[#d4af37] transition-colors"
                  >
                    LinkedIn
                  </a>
                </div>
              </div>

              <h1 className="font-serif text-3xl md:text-5xl leading-tight mb-6">{video.title}</h1>

              <div className="flex items-center space-x-4">
                <div className="w-11 h-11 rounded-full bg-[#0a1142] border border-[#d4af37]/30 flex items-center justify-center overflow-hidden">
                  <img
                    src="/file_00000000a67872098bfee02714bfa0a7.png"
                    alt="Saswat Kumar Rout"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <p className="font-medium text-sm">Saswat Kumar Rout</p>
                  <p className="text-xs text-gray-400 uppercase tracking-widest">Advocate</p>
                </div>
              </div>
            </header>

            {video.description && (
              <div className="text-gray-300 font-light text-base md:text-lg leading-relaxed whitespace-pre-line mb-16">
                {video.description}
              </div>
            )}

            {/* Related Videos */}
            {relatedVideos.length > 0 && (
              <section className="pt-12 border-t border-white/10" aria-label="Related Videos">
                <div className="flex items-center space-x-3 mb-8">
                  <div className="w-8 h-[1px] bg-[#d4af37]" />
                  <h2 className="text-[#d4af37] uppercase tracking-widest text-xs font-medium">
                    More Learnings
                  </h2>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {relatedVideos.map((item) => (
                    <Link
                      key={item.id}
                      to={`/video-insights/${item.slug}`}
                      className="group bg-[#0a1142] border border-white/5 hover:border-[#d4af37]/50 transition-colors flex flex-col overflow-hidden"
                    >
                      <div className="relative aspect-video bg-[#020518] overflow-hidden">
                        {isSafeHttpsUrl(item.thumbnailUrl) ? (
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#d4af37]/60">
                            <Film size={28} />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-[#050a30]/35 group-hover:bg-[#050a30]/15 transition-colors flex items-center justify-center">
                          <span className="w-10 h-10 rounded-full bg-[#050a30]/85 border border-[#d4af37]/80 flex items-center justify-center text-[#d4af37]">
                            <Play size={16} className="ml-0.5" fill="currentColor" />
                          </span>
                        </div>
                      </div>
                      <div className="p-5 flex-grow flex flex-col">
                        <div className="text-[#d4af37] text-[11px] uppercase tracking-widest mb-2">
                          {formatVideoDate(item.publishedAt || item.createdAt)}
                        </div>
                        <h3 className="font-serif text-lg leading-snug group-hover:text-[#d4af37] transition-colors">
                          {item.title}
                        </h3>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </motion.article>
        )}
      </main>
    </div>
  );
}
