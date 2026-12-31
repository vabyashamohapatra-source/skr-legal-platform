import { useState, useEffect, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { motion } from 'motion/react';
import { format } from 'date-fns';
import { ChevronLeft, Link2, Check } from 'lucide-react';
import Navbar from '../components/Navbar';
import Markdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import { sanitizeBlogContent, safeMarkdownComponents } from '../utils/sanitize';
import { isSafeHttpsUrl } from '../utils/media';

interface BlogPost {
  id: string;
  title: string;
  content: string;
  coverImageUrl?: string;
  createdAt: any;
  published: boolean;
}

function getPlainText(htmlOrMarkdown: string): string {
  return htmlOrMarkdown
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`>~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function estimateReadingMinutes(content: string): number {
  const words = getPlainText(content).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

function setMetaProperty(property: string, content: string): () => void {
  const selector = `meta[property="${property}"]`;
  const existing = document.querySelector<HTMLMetaElement>(selector);
  if (existing) {
    const prev = existing.getAttribute('content');
    existing.setAttribute('content', content);
    return () => {
      if (prev !== null) {
        existing.setAttribute('content', prev);
      } else {
        existing.removeAttribute('content');
      }
    };
  }
  const el = document.createElement('meta');
  el.setAttribute('property', property);
  el.setAttribute('content', content);
  document.head.appendChild(el);
  return () => el.remove();
}

function setMetaName(name: string, content: string): () => void {
  const selector = `meta[name="${name}"]`;
  const existing = document.querySelector<HTMLMetaElement>(selector);
  if (existing) {
    const prev = existing.getAttribute('content');
    existing.setAttribute('content', content);
    return () => {
      if (prev !== null) {
        existing.setAttribute('content', prev);
      } else {
        existing.removeAttribute('content');
      }
    };
  }
  const el = document.createElement('meta');
  el.setAttribute('name', name);
  el.setAttribute('content', content);
  document.head.appendChild(el);
  return () => el.remove();
}

const articleMarkdownComponents = {
  ...safeMarkdownComponents,
  img: ({ src, alt, node, ...props }: any) => {
    const safeSrc = typeof src === 'string' && isSafeHttpsUrl(src) ? src : '';
    if (!safeSrc) return null;
    return (
      <img
        {...props}
        src={safeSrc}
        alt={typeof alt === 'string' ? alt : ''}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="block w-auto max-w-full h-auto mx-auto my-9 sm:my-11 rounded-[2px] border border-[#E6E1D7] bg-[#EFECE4]"
      />
    );
  },
  a: ({ href, children, node, ...props }: any) => {
    const rawHref = typeof href === 'string' ? href.trim() : '';
    const isSafeLink =
      rawHref.startsWith('https://') ||
      rawHref.startsWith('http://') ||
      rawHref.startsWith('/') ||
      rawHref.startsWith('#') ||
      rawHref.startsWith('mailto:') ||
      rawHref.startsWith('tel:');
    const isExternal = rawHref.startsWith('https://') || rawHref.startsWith('http://');

    if (!isSafeLink) {
      return <span>{children}</span>;
    }

    return (
      <a
        {...props}
        href={rawHref}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noopener noreferrer' : undefined}
      >
        {children}
      </a>
    );
  },
};

export default function BlogPost() {
  const { id } = useParams<{ id: string }>();
  const [post, setPost] = useState<BlogPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [coverImageFailed, setCoverImageFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    const fetchPost = async () => {
      if (!id) return;
      setLoading(true);
      setError('');
      setCoverImageFailed(false);
      try {
        const docRef = doc(db, 'posts', id);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          const data = docSnap.data() as BlogPost;
          if (data.published) {
            setPost({ id: docSnap.id, ...data });
          } else {
            setError('Post not found or unavailable.');
          }
        } else {
          setError('Post not found.');
        }
      } catch (err) {
        console.error('Error fetching post:', err);
        setError('Failed to load post.');
      } finally {
        setLoading(false);
      }
    };

    fetchPost();
  }, [id]);

  // Preserve and enrich SEO & Open Graph tags for individual articles
  useEffect(() => {
    if (!post) return;
    const prevTitle = document.title;
    const cleanExcerpt = getPlainText(post.content).slice(0, 160);
    const description = cleanExcerpt || 'Legal insights and analysis from SKR Legal.';
    const canonicalUrl = window.location.href;

    document.title = `${post.title} | SKR Legal`;
    const cleanups = [
      setMetaName('description', description),
      setMetaProperty('og:title', post.title),
      setMetaProperty('og:description', description),
      setMetaProperty('og:type', 'article'),
      setMetaProperty('og:url', canonicalUrl),
    ];

    if (post.coverImageUrl && isSafeHttpsUrl(post.coverImageUrl)) {
      cleanups.push(setMetaProperty('og:image', post.coverImageUrl));
    }

    return () => {
      document.title = prevTitle;
      cleanups.forEach((fn) => fn());
    };
  }, [post]);

  // Subtle top hairline reading progress indicator
  useEffect(() => {
    if (!post) return;
    const handleScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setScrollProgress(0);
        return;
      }
      setScrollProgress(Math.min(1, Math.max(0, scrollTop / docHeight)));
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [post]);

  const sanitizedContent = useMemo(
    () => (post?.content ? sanitizeBlogContent(post.content) : ''),
    [post?.content]
  );

  const readMinutes = useMemo(
    () => (post?.content ? estimateReadingMinutes(post.content) : 1),
    [post?.content]
  );

  const formattedDate = useMemo(() => {
    if (post?.createdAt?.toDate) {
      return format(post.createdAt.toDate(), 'MMMM d, yyyy');
    }
    return 'Recent';
  }, [post?.createdAt]);

  const hasValidCover =
    Boolean(post?.coverImageUrl && isSafeHttpsUrl(post.coverImageUrl)) && !coverImageFailed;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F5EF] text-[#292824] selection:bg-[#d4af37]/30 selection:text-[#050a30]">
      <Navbar />

      {/* Whisper-thin reading progress hairline directly below the navbar */}
      {post && scrollProgress > 0.01 && (
        <div
          aria-hidden="true"
          className="fixed top-[65px] left-0 w-full h-[2px] z-40 pointer-events-none bg-transparent"
        >
          <div
            className="h-full bg-[#B59430]/75 origin-left transition-transform duration-100 ease-out"
            style={{ transform: `scaleX(${scrollProgress})` }}
          />
        </div>
      )}

      <main className="pt-28 sm:pt-32 md:pt-36 pb-20 sm:pb-28 px-5 sm:px-8 md:px-12">
        <div className="max-w-[740px] mx-auto">
          <Link
            to="/blog"
            className="inline-flex items-center min-h-[40px] text-[13px] font-medium text-[#77736A] hover:text-[#050a30] transition-colors mb-10 sm:mb-12 focus-visible:outline-2 focus-visible:outline-[#8B6D1B] focus-visible:outline-offset-2 rounded-sm whitespace-nowrap"
          >
            <ChevronLeft size={16} className="mr-1.5" aria-hidden="true" />
            Back to Blog
          </Link>
        </div>

        {loading ? (
          <div
            className="max-w-[740px] mx-auto py-8 animate-pulse"
            role="status"
            aria-label="Loading article"
          >
            <div className="h-3.5 w-40 bg-[#E6E1D7] rounded-sm mb-6" />
            <div className="h-10 sm:h-12 w-full bg-[#E6E1D7] rounded-sm mb-3" />
            <div className="h-10 sm:h-12 w-3/4 bg-[#E6E1D7] rounded-sm mb-10" />
            <div className="flex items-center gap-3 pb-10 border-b border-[#E6E1D7] mb-10">
              <div className="w-11 h-11 rounded-full bg-[#E6E1D7]" />
              <div className="space-y-2">
                <div className="h-3.5 w-32 bg-[#E6E1D7] rounded-sm" />
                <div className="h-3 w-24 bg-[#E6E1D7] rounded-sm" />
              </div>
            </div>
            <div className="space-y-4">
              <div className="h-4 w-full bg-[#E6E1D7]/80 rounded-sm" />
              <div className="h-4 w-full bg-[#E6E1D7]/80 rounded-sm" />
              <div className="h-4 w-11/12 bg-[#E6E1D7]/80 rounded-sm" />
              <div className="h-4 w-4/5 bg-[#E6E1D7]/80 rounded-sm" />
            </div>
          </div>
        ) : error || !post ? (
          <div className="max-w-[600px] mx-auto text-center py-20 px-6 border-t border-b border-[#E6E1D7] my-8">
            <h1 className="font-serif text-3xl text-[#1F1E1A] font-normal mb-4 text-balance">
              {error || 'Article not found'}
            </h1>
            <p className="text-[15px] text-[#77736A] mb-8">
              The article you are looking for may have been unpublished or moved.
            </p>
            <Link
              to="/blog"
              className="inline-flex items-center justify-center min-h-[42px] px-5 py-2 text-sm font-medium text-[#050a30] border border-[#cfc8ba] hover:border-[#050a30] transition-colors rounded-sm"
            >
              Return to Blog
            </Link>
          </div>
        ) : (
          <motion.article
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Editorial Article Header */}
            <header className="max-w-[740px] mx-auto mb-10 sm:mb-12 pb-8 sm:pb-10 border-b border-[#E6E1D7]">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[#77736A] mb-5 tabular-nums">
                <time dateTime={post.createdAt?.toDate ? post.createdAt.toDate().toISOString() : undefined}>
                  {formattedDate}
                </time>
                <span aria-hidden="true" className="text-[#C9C2B3]">·</span>
                <span>{readMinutes} min read</span>
              </div>

              <h1 className="font-serif text-[2rem] sm:text-[2.6rem] md:text-[3.05rem] font-normal leading-[1.18] tracking-[-0.016em] text-[#1F1E1A] mb-8 text-balance">
                {post.title}
              </h1>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-full bg-[#EFECE4] border border-[#E6E1D7] flex items-center justify-center overflow-hidden shrink-0">
                    <img
                      src="/file_00000000a67872098bfee02714bfa0a7.png"
                      alt="Saswat Kumar Rout"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="leading-snug">
                    <p className="text-sm font-medium text-[#292824]">Saswat Kumar Rout</p>
                    <p className="text-[13px] text-[#77736A]">Advocate · SKR Legal</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-[13px] font-medium text-[#77736A] hover:text-[#050a30] border border-[#E6E1D7] hover:border-[#C9C2B3] bg-transparent rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#8B6D1B] focus-visible:outline-offset-2"
                  aria-label="Copy link to this article"
                >
                  {copied ? (
                    <>
                      <Check size={14} className="text-[#7D6116]" aria-hidden="true" />
                      <span className="text-[#292824]">Link copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 size={14} aria-hidden="true" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
              </div>
            </header>

            {/* Cover Image — slightly wider editorial frame preserving natural aspect ratio */}
            {hasValidCover && (
              <figure className="max-w-[920px] mx-auto mb-12 sm:mb-14">
                <div className="w-full overflow-hidden rounded-[2px] border border-[#E6E1D7] bg-[#EFECE4]">
                  <img
                    src={post.coverImageUrl}
                    alt={post.title}
                    referrerPolicy="no-referrer"
                    onError={() => setCoverImageFailed(true)}
                    className="block w-full h-auto max-h-[75vh] object-contain mx-auto"
                  />
                </div>
              </figure>
            )}

            {/* Long-Form Reading Body */}
            <div className="max-w-[720px] mx-auto">
              <div className="skr-article-prose">
                <Markdown rehypePlugins={[rehypeRaw]} components={articleMarkdownComponents}>
                  {sanitizedContent}
                </Markdown>
              </div>

              {/* Quiet Editorial Article Closing */}
              <footer className="mt-14 sm:mt-16 pt-8 sm:pt-10 border-t border-[#E6E1D7]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                  <div>
                    <p className="text-[13px] text-[#77736A] mb-1">Published by</p>
                    <p className="font-serif text-lg text-[#1F1E1A]">Saswat Kumar Rout</p>
                    <p className="text-[13px] text-[#77736A]">Advocate · SKR Legal</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-[13px] font-medium text-[#292824] border border-[#E6E1D7] hover:border-[#050a30] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#8B6D1B] focus-visible:outline-offset-2"
                    >
                      {copied ? (
                        <>
                          <Check size={14} className="text-[#7D6116]" aria-hidden="true" />
                          <span>Link copied</span>
                        </>
                      ) : (
                        <>
                          <Link2 size={14} aria-hidden="true" />
                          <span>Share link</span>
                        </>
                      )}
                    </button>

                    <Link
                      to="/blog"
                      className="inline-flex items-center min-h-[42px] px-4 py-2 text-[13px] font-medium text-[#F7F5EF] bg-[#050a30] hover:bg-[#0d1652] rounded-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#8B6D1B] focus-visible:outline-offset-2"
                    >
                      All Articles
                    </Link>
                  </div>
                </div>
              </footer>
            </div>
          </motion.article>
        )}
      </main>
    </div>
  );
}

