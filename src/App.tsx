import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import Blog from './pages/Blog';
import BlogPost from './pages/BlogPost';
import VideoInsights from './pages/VideoInsights';
import VideoInsightDetail from './pages/VideoInsightDetail';
import Admin from './pages/Admin';

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/blog" element={<Blog />} />
        <Route path="/blog/:id" element={<BlogPost />} />
        <Route path="/video-insights" element={<VideoInsights />} />
        <Route path="/video-insights/:slug" element={<VideoInsightDetail />} />
        <Route path="/admin" element={<Admin />} />
      </Routes>
    </Router>
  );
}
