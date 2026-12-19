import { imageProps } from "./data/responsiveImage";
import { useEffect, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { BrowserRouter, StaticRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { pages, origin, defaultSocialImage, pageForPath, insightStructuredData, type PagePath } from "./routes";
import { getInsight } from "./data/insights";
import AboutPage from "./components/AboutPage/AboutPage";
import Header from "./components/Header/Header";
import Hero from "./components/Hero/Hero";
import FeaturedProjects from "./components/FeaturedProjects/FeaturedProjects";
import Services from "./components/Services/Services";
import ProjectProcess from "./components/ProjectProcess/ProjectProcess";
import Projects from "./components/Projects/Projects";
import Footer from "./components/Footer/Footer";
import HomeContact from "./components/HomeContact/HomeContact";
import BookingDemo from './components/BookingDemo/BookingDemo';
import FormSolutions from './components/BookingDemo/FormSolutions';
import Contact from "./components/Contact/Contact";
import Impressum from "./components/LegalPages/Impressum";
import Datenschutz from "./components/LegalPages/Datenschutz";
import Insights from "./components/Insights/Insights";
import InsightPage from "./components/Insights/InsightPage";
import Pricing, { initialPricingDraft, type PricingDraft } from "./components/Pricing/Pricing";

export type InfoTopic =
  | "Über mich"
  | "Projekte"
  | "Kontakt"
  | "WEB";
const descriptions: Record<InfoTopic, string> = {
  "Über mich":
    "Die persönliche Vorstellung folgt im nächsten Entwicklungsschritt.",
  Projekte:
    "Die Projektgalerie folgt. Hier werden künftig ausgewählte, reale Arbeiten vorgestellt.",
  Kontakt:
    "Der Kontaktbereich wird im nächsten Schritt ergänzt. Es ist noch keine Kontaktadresse hinterlegt.",
  WEB:
    "Websites, Web-Applikationen und KI-Integrationen. Weitere Informationen zu diesen Leistungen folgen.",
};
export default function App({ initialPath = '/' }: { initialPath?: PagePath }) {
  return typeof window === 'undefined'
    ? <StaticRouter location={initialPath}><Site /></StaticRouter>
    : <BrowserRouter><Site /></BrowserRouter>;
}

function Site() {
  const location = useLocation();
  const navigate = useNavigate();
  const pagePath = pageForPath(location.pathname);
  const [pricingDraft, setPricingDraft] = useState(initialPricingDraft);
  const [pricingInquiry, setPricingInquiry] = useState<{ summary: string; draft: PricingDraft } | null>(null);
  const previousPath = useRef(location.pathname);
  useEffect(() => {
    if (previousPath.current === '/kontakt' && location.pathname !== '/kontakt') setPricingInquiry(null);
    previousPath.current = location.pathname;
  }, [location.pathname]);
  useEffect(() => {
    if (location.pathname === '/' && (location.hash === '#projekte' || location.hash === '#fotografie' || location.hash === '#ueber-mich')) {
      const destination = location.hash === '#fotografie' ? '/projekte' : `/${location.hash.slice(1)}`;
      void navigate(`${destination}${location.search}`, { replace: true });
    }
  }, [location.pathname, location.hash, location.search, navigate]);
  useEffect(() => {
    if (location.hash === '#kontakt' && location.pathname !== '/' && location.pathname !== '/kontakt') {
      void navigate('/kontakt' + location.search, { replace: true });
    }
  }, [location.pathname, location.hash, location.search, navigate]);
  useEffect(() => {
    // Preserve existing anchor components while React Router handles navigation.
    const followLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a') : null;
      if (!anchor || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || !Object.hasOwn(pages, url.pathname)) return;
      event.preventDefault();
      void navigate(url.pathname + url.search + url.hash);
    };
    document.addEventListener('click', followLink);
    return () => document.removeEventListener('click', followLink);
  }, [navigate]);
  useEffect(() => {
    const meta = pages[pagePath] ?? { title: 'Artikel nicht gefunden | Anna Filippi Studio', description: 'Dieser Artikel ist nicht verfügbar.' };
    const canonical = origin + pagePath;
    const article = pagePath.startsWith('/insights/') ? getInsight(pagePath.slice('/insights/'.length)) : undefined;
    document.title = meta.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', meta.description);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', meta.title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', meta.description);
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical);
    document.querySelector('meta[property="og:type"]')?.setAttribute('content', article ? 'article' : 'website');
    const socialImage = article ? origin + article.image.src : defaultSocialImage;
    document.querySelector('meta[property="og:image"]')?.setAttribute('content', socialImage);
    document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', meta.title);
    document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', meta.description);
    document.querySelector('meta[name="twitter:image"]')?.setAttribute('content', socialImage);
    document.getElementById('insight-structured-data')?.remove();
    document.getElementById('insight-robots')?.remove();
    if (article) {
      const structuredData = document.createElement('script');
      structuredData.id = 'insight-structured-data';
      structuredData.type = 'application/ld+json';
      structuredData.textContent = JSON.stringify(insightStructuredData(article)).replaceAll('<', '\\u003c');
      document.head.append(structuredData);
    } else if (pagePath.startsWith('/insights/')) {
      const robots = document.createElement('meta');
      robots.id = 'insight-robots';
      robots.name = 'robots';
      robots.content = 'noindex, nofollow';
      document.head.append(robots);
    }
    const frame = requestAnimationFrame(() => {
      let id = location.hash.slice(1);
      try { id = decodeURIComponent(id); } catch { /* Retain malformed hashes as harmless literal anchors. */ }
      const target = id ? document.getElementById(id) : null;
      if (target) {
        target.scrollIntoView();
        if (pagePath === '/preise' && id === 'rechner') {
          document.getElementById('calculator-title')?.focus({ preventScroll: true });
        }
      }
      else {
        window.scrollTo({ top: 0, behavior: 'instant' });
        const heading = pagePath === '/kontakt' ? 'contact-title' : pagePath === '/preise' ? 'preise-title' : pagePath === '/impressum' || pagePath === '/datenschutz' ? 'legal-title' : (pagePath === '/softwareentwicklung' || pagePath === '/dana-tattoo-studio') ? 'software-title' : pagePath === '/projekte' ? 'projects-title' : pagePath === '/ueber-mich' ? 'about-page-title' : pagePath === '/insights' ? 'insights-title' : pagePath.startsWith('/insights/') ? 'insight-title' : null;
        if (heading) document.getElementById(heading)?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [pagePath, location.hash, location.key]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [topic] = useState<InfoTopic>("Kontakt");
  return (
    <MotionConfig reducedMotion="user">
      <a className="skip-link" href="#inhalt">
        Zum Inhalt springen
      </a>
      <Header />
      <main id="inhalt">
        <Routes>
          <Route path="/" element={<><Hero /><FeaturedProjects /><Services /><ProjectProcess /></>} />
          <Route path="/softwareentwicklung" element={<><Projects softwareOnly /><FormSolutions /></>} />
          <Route path="/dana-tattoo-studio" element={<Projects danaOnly />} />
          <Route path="/projekte" element={<Projects />} />
          <Route path="/fotografie" element={<Navigate to="/projekte" replace />} />
          <Route path="/ueber-mich" element={<AboutPage />} />
          <Route path="/kontakt" element={<Contact pricingSummary={pricingInquiry?.summary ?? ''} onSuccess={() => {
            if (!pricingInquiry) return;
            setPricingInquiry(current => current === pricingInquiry ? null : current);
            setPricingDraft(current => {
              if (current === pricingInquiry.draft) return initialPricingDraft();
              return current.requirements === pricingInquiry.draft.requirements ? { ...current, requirements: '' } : current;
            });
          }} />} />
          <Route path="/preise" element={<Pricing draft={pricingDraft} setDraft={setPricingDraft} onRequest={summary => {
            setPricingInquiry({ summary, draft: pricingDraft });
            void navigate('/kontakt');
          }} />} />
          <Route path="/insights" element={<Insights />} />
          <Route path="/insights/:slug" element={<InsightPage />} />
          <Route path="/impressum" element={<Impressum />} />
          <Route path="/datenschutz" element={<Datenschutz />} />
        </Routes>
        {pagePath === "/" && <HomeContact />}
      </main>
      {pagePath === '/' || pagePath === '/softwareentwicklung' ? (
        <div className="floral-closing">
          <img className="floral-closing-image" {...imageProps("/images/footer.png", "100vw")} alt="" loading="lazy" decoding="async" />
          <BookingDemo />
          <Footer />
        </div>
      ) : <Footer />}
      <dialog
        ref={dialog}
        className="dialog"
        aria-labelledby="info-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <button type="button" onClick={() => dialog.current?.close()} autoFocus>
          Schließen ×
        </button>
        <h2 id="info-title">{topic}</h2>
        <p>{descriptions[topic]}</p>
      </dialog>
    </MotionConfig>
  );
}
