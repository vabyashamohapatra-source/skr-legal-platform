import { useState, useEffect } from 'react';
import { collection, query, where, orderBy, limit, getDocs } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { Play, ChevronRight, Film } from 'lucide-react';
import { db } from '../firebase';
import Navbar from '../components/Navbar';
import { VideoInsight, formatVideoDate, isSafeHttpsUrl } from '../utils/video';

export default function VideoInsights() {
  const [videos, setVideos] = useState<VideoInsight[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Learnings | SKR Legal';

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        'content',
        'Explore legal developments, important judgments and informative discussions through our learnings.'
      );
    }

    return () => {
      document.title = previousTitle;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadVideos = async () => {
      try {
        const q = query(
          collection(db, 'videos'),
          where('status', '==', 'published'),
          orderBy('publishedAt', 'desc'),
          limit(50)
        );
        const snapshot = await getDocs(q);
        if (!active) return;

        const data = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as VideoInsight[];

        setVideos(data);
      } catch (err) {
        console.error('Error loading learnings:', err);
        if (active) {
          setError('Unable to load learnings right now. Please try again shortly.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadVideos();

    return () => {
      active = false;
    };
  }, []);

  const featuredVideo = videos.find((v) => v.featured) || null;
  const remainingVideos = featuredVideo
    ? videos.filter((v) => v.id !== featuredVideo.id)
    : videos;

  return (
    <div className="min-h-screen bg-[#050a30] text-white selection:bg-[#d4af37] selection:text-[#050a30]">
      <Navbar />

      <main className="pt-32 pb-24 px-6 md:px-12 max-w-7xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-16"
        >
          <span className="text-[#d4af37] uppercase tracking-widest text-sm font-medium block mb-4">
            Visual Briefings
          </span>
          <h1 className="font-serif text-4xl md:text-6xl mb-6">Learnings</h1>
          <p className="text-gray-400 font-light leading-relaxed max-w-2xl text-lg">
            Explore legal developments, important judgments and informative discussions through our
            learnings.
          </p>
        </motion.div>

        {loading ? (
          <div className="flex justify-center items-center py-24">
            <div className="w-8 h-8 border-2 border-[#d4af37] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="text-center py-20 bg-[#0a1142] border border-white/10 px-6">
            <p className="text-gray-300 font-light">{error}</p>
          </div>
        ) : videos.length === 0 ? (
          <div className="text-center py-24 bg-[#0a1142] border border-white/5 px-6">
            <div className="w-16 h-16 rounded-full border border-[#d4af37]/30 flex items-center justify-center text-[#d4af37] mx-auto mb-6">
              <Film size={28} />
            </div>
            <h2 className="font-serif text-2xl mb-3 text-white">No Learnings Yet</h2>
            <p className="text-gray-400 font-light max-w-md mx-auto">
              New legal video briefings will appear here once published. Please check back soon.
            </p>
          </div>
        ) : (
          <div className="space-y-20">
            {/* Featured Video Spotlight */}
            {featuredVideo && (
              <motion.section
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                aria-label="Featured Video"
              >
                <div className="flex items-center space-x-3 mb-6">
                  <div className="w-8 h-[1px] bg-[#d4af37]" />
                  <span className="text-[#d4af37] uppercase tracking-widest text-xs font-medium">
                    Featured Video
                  </span>
                </div>

                <Link
                  to={`/video-insights/${featuredVideo.slug}`}
                  className="group grid lg:grid-cols-12 bg-[#0a1142] border border-white/10 hover:border-[#d4af37]/50 transition-colors overflow-hidden"
                >
                  <div className="lg:col-span-7 relative aspect-video bg-[#020518] overflow-hidden">
                    {isSafeHttpsUrl(featuredVideo.thumbnailUrl) ? (
                      <img
                        src={featuredVideo.thumbnailUrl}
                        alt={featuredVideo.title}
                        loading="eager"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#d4af37]/60">
                        <Film size={48} />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-[#050a30]/35 group-hover:bg-[#050a30]/20 transition-colors flex items-center justify-center">
                      <span className="w-16 h-16 md:w-20 md:h-20 rounded-full bg-[#050a30]/85 border border-[#d4af37] flex items-center justify-center text-[#d4af37] group-hover:bg-[#d4af37] group-hover:text-[#050a30] transition-colors">
                        <Play size={26} className="ml-1" fill="currentColor" />
                      </span>
                    </div>
                  </div>

                  <div className="lg:col-span-5 p-8 md:p-10 flex flex-col justify-center">
                    <div className="text-[#d4af37] text-xs uppercase tracking-widest mb-4">
                      {formatVideoDate(featuredVideo.publishedAt || featuredVideo.createdAt)}
                    </div>
                    <h2 className="font-serif text-2xl md:text-3xl leading-snug mb-4 group-hover:text-[#d4af37] transition-colors">
                      {featuredVideo.title}
                    </h2>
                    {featuredVideo.description && (
                      <p className="text-gray-300 font-light text-sm md:text-base leading-relaxed mb-8 line-clamp-4">
                        {featuredVideo.description}
                      </p>
                    )}
                    <span className="inline-flex items-center text-sm uppercase tracking-widest font-medium text-white group-hover:text-[#d4af37] transition-colors mt-auto">
                      Watch Video
                      <ChevronRight size={16} className="ml-2 group-hover:translate-x-1 transition-transform" />
                    </span>
                  </div>
                </Link>
              </motion.section>
            )}

            {/* Latest Uploaded Videos Grid */}
            {remainingVideos.length > 0 && (
              <section aria-label="Latest Videos">
                <div className="flex items-center space-x-3 mb-8">
                  <div className="w-8 h-[1px] bg-[#d4af37]" />
                  <span className="text-[#d4af37] uppercase tracking-widest text-xs font-medium">
                    Latest Videos
                  </span>
                </div>

                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
                  {remainingVideos.map((video, index) => (
                    <motion.div
                      key={video.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(index * 0.06, 0.3) }}
                    >
                      <Link
                        to={`/video-insights/${video.slug}`}
                        className="group bg-[#0a1142] border border-white/5 hover:border-[#d4af37]/50 transition-colors flex flex-col h-full overflow-hidden"
                      >
                        <div className="relative aspect-video bg-[#020518] overflow-hidden">
                          {isSafeHttpsUrl(video.thumbnailUrl) ? (
                            <img
                              src={video.thumbnailUrl}
                              alt={video.title}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#d4af37]/60">
                              <Film size={36} />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-[#050a30]/35 group-hover:bg-[#050a30]/15 transition-colors flex items-center justify-center">
                            <span className="w-12 h-12 rounded-full bg-[#050a30]/85 border border-[#d4af37]/80 flex items-center justify-center text-[#d4af37] group-hover:bg-[#d4af37] group-hover:text-[#050a30] transition-colors">
                              <Play size={18} className="ml-0.5" fill="currentColor" />
                            </span>
                          </div>
                        </div>

                        <div className="p-7 flex-grow flex flex-col">
                          <div className="text-[#d4af37] text-xs uppercase tracking-widest mb-3">
                            {formatVideoDate(video.publishedAt || video.createdAt)}
                          </div>
                          <h3 className="text-xl font-serif mb-3 leading-snug group-hover:text-[#d4af37] transition-colors">
                            {video.title}
                          </h3>
                          {video.description && (
                            <p className="text-gray-400 font-light text-sm leading-relaxed mb-6 line-clamp-3 flex-grow">
                              {video.description}
                            </p>
                          )}
                          <span className="inline-flex items-center text-xs uppercase tracking-widest font-medium text-white group-hover:text-[#d4af37] transition-colors mt-auto">
                            Watch Briefing
                            <div className="w-8 h-[1px] bg-white/20 group-hover:bg-[#d4af37] ml-4 transition-all duration-300" />
                          </span>
                        </div>
                      </Link>
                    </motion.div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
