import { imageProps } from "../../data/responsiveImage";
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router';
import ExpertiseMap from '../ExpertiseMap/ExpertiseMap';
import SocialLinks from '../SocialLinks/SocialLinks';
import styles from './AboutPage.module.scss';

const expertiseAreas = ['Technical SEO', 'Automation', 'Web Analytics', 'AEO & GEO', 'E-Commerce', 'KI-Integration', 'Markt- & Wettbewerbsanalyse'];

export default function AboutPage() {
  const reduced = useReducedMotion();
  const reveal = (x: number) => ({
    initial: reduced ? false as const : { opacity: 0, x },
    whileInView: { opacity: 1, x: 0 },
    viewport: { once: true, amount: .12 },
    transition: { duration: reduced ? 0 : 1, ease: [.22, 1, .36, 1] as const },
  });
  return (
    <section className={styles.aboutPage} aria-labelledby="about-page-title">
      <Link to="/#start" className={styles.back}>ZURÜCK ZUM ATELIER</Link>
      <div className={styles.layout}>
        <div className={styles.biography}>
          <div className={styles.intro}>
            <p className={styles.eyebrow}>ANNA FILIPPI / PERSÖNLICH</p>
            <h1 id="about-page-title" tabIndex={-1}>Hallo, ich bin Anna.</h1>
            <div className={styles.text}>
              <p><strong>Technologie, Business und Kreativität</strong> – drei Bereiche, die mich begeistern und die ich miteinander verbinde.</p>
            </div>
          </div>
          <motion.div className={styles.copy} {...reveal(-30)}>
            <div className={styles.text}>
              <p>Mein beruflicher Weg begann an einer Fachoberschule mit dem Schwerpunkt <strong>Technik und Elektronik</strong>. Nach einer Familienphase, in der ich mich meinen Kindern widmete, absolvierte ich eine Ausbildung zur Verkäuferin.</p>
              <p>Durch ein sechsmonatiges Praktikum im Bereich <strong>E-Commerce und Fulfillment</strong> sowie meinen eigenen Shopify-Onlineshop <strong>FILLANNA</strong> sammelte ich praktische und unternehmerische Erfahrungen im Onlinehandel. Aktuell arbeite ich am Relaunch meines Shops.</p>
              <p>Seit Februar 2026 absolviere ich eine Weiterbildung zur <strong>Full-Stack-Webentwicklerin</strong> und parallel eine zehnmonatige Weiterbildung zur E-Commerce-Managerin mit angestrebtem IHK-Zertifikat. Ergänzend habe ich Zertifikate der HubSpot Academy erworben und beschäftige mich mit <strong>SEO, GEO und AEO</strong>.</p>
              <p>Mein Ziel ist es, Technologie und unternehmerisches Denken miteinander zu verbinden, die Herausforderungen von Unternehmen zu verstehen und passende digitale Lösungen zu entwickeln. Dafür steht Anna Filippi Studio.</p>
            </div>
          </motion.div>
        </div>
        <motion.div className={styles.portrait} {...reveal(30)}>
          <img {...imageProps("/images/about-anna-red.jpg", "(max-width: 1024px) min(86vw, 440px), 464px")} alt="Anna Filippi in einem roten Kleid vor einer hellen Wand" fetchPriority="high" decoding="async" />
        </motion.div>
        <div className={styles.expertiseBlock}>
          <ExpertiseMap title="Meine fachlichen Schwerpunkte" center="Full-Stack Webentwicklung" areas={expertiseAreas} />
        </div>
        <div className={styles.details}>
          <section id="qualifikationen" className={styles.qualifications}>
            <h2>Ausbildung &amp; Qualifikationen</h2>
            <div className={styles.qualificationGroups}>
              <section>
                <h3>Ausbildung &amp; praktische Erfahrung</h3>
                <ul>
                  <li>Abgeschlossene Berufsausbildung zur Verkäuferin (IHK)</li>
                  <li>Fachoberschule – Schwerpunkt Technik und Elektronik</li>
                  <li>Sechsmonatiges Praktikum im Bereich E-Commerce &amp; Fulfillment</li>
                  <li>Eigenes E-Commerce-Projekt FILLANNA – aktuell im Relaunch</li>
                </ul>
              </section>
              <section>
                <h3>Aktuelle Weiterbildungen</h3>
                <p className={styles.status}>In Weiterbildung</p>
                <ul>
                  <li>
                    <strong>Full-Stack-Webentwicklung</strong>
                    <span>2026–2027 · 20 Monate</span>
                    <span>Abschlussziel: internationales Zertifikat</span>
                  </li>
                  <li><strong>E-Commerce Management</strong> (10 Monate; IHK-Zertifikat als Abschlussziel)</li>
                </ul>
              </section>
              <section>
                <h3>Zusätzliche Zertifikate</h3>
                {/* Bestätigte Zertifikate können hier mit Titel und öffentlichem Nachweis ergänzt werden. */}
                <ul>
                  <li>Digitales Marketing, SEO, GEO und AEO</li>
                </ul>
              </section>
            </div>
          </section>
          <section>
            <h2>Lass uns über deine Idee sprechen.</h2>
            <div className={styles.text}>
              <p>Ob du eine neue Webseite brauchst oder deine bestehende verbessern möchtest – schreib mir einfach. Ich freue mich, von dir zu hören.</p>
            </div>
            <Link className={styles.inquiry} to="/kontakt">Projekt besprechen</Link>
            <SocialLinks
              className={styles.socialProfiles}
              ariaLabel="Profile von Anna Filippi"
            />
          </section>
        </div>
      </div>
      <motion.div className={styles.portraitDivider} aria-hidden="true"
        initial={reduced ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }}
        viewport={{ once: true, amount: 1 }} transition={{ duration: reduced ? 0 : 1.4, ease: [.22, 1, .36, 1] }} />
    </section>
  );
}
