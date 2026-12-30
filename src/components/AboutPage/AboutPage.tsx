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
              <p><strong>Technologie, Business und Kreativität</strong> – drei Bereiche, die mich begeistern und die ich bei Anna Filippi Studio miteinander verbinde.</p>
            </div>
          </div>
          <motion.div className={styles.copy} {...reveal(-30)}>
            <div className={styles.text}>
              <p>Mich interessiert, wie digitale Technologien den Unternehmensalltag erleichtern und neue Geschäftsmöglichkeiten eröffnen können. Durch mein <strong>eigenes E-Commerce-Projekt</strong> kenne ich viele Fragen und Herausforderungen beim Aufbau eines Online-Business aus eigener Erfahrung.</p>
              <p>Dabei habe ich gelernt: Eine ansprechende Website ist ein wichtiger Anfang. Damit sie ein Unternehmen sinnvoll unterstützt, müssen <strong>Gestaltung, Technik und Marketing zusammenpassen</strong> – und zu den Menschen, die man erreichen möchte.</p>
              <p>Mit Anna Filippi Studio bringe ich <strong>Webentwicklung, E-Commerce und digitales Marketing</strong> zusammen. <strong>KI und Automatisierung</strong> interessieren mich besonders dort, wo sie Abläufe vereinfachen und mehr Zeit für das eigentliche Geschäft schaffen.</p>
              <p>Ich lerne kontinuierlich dazu und setze neue Kenntnisse in eigenen Projekten um. Mein Anspruch ist es, <strong>durchdachte digitale Lösungen</strong> zu entwickeln, die gut aussehen, im Alltag funktionieren und zu den Zielen eines Unternehmens passen.</p>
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
                <div className={styles.trainingProgram}>
                  <h4>Full-Stack-Webentwicklung</h4>
                  <p>Yandex Practicum – Extended Program</p>
                  <ul>
                    <li>Februar 2026 – Oktober 2027</li>
                    <li>1.016 akademische Unterrichtsstunden</li>
                    <li className={styles.completedModule}><strong>Frontend-Module erfolgreich abgeschlossen</strong></li>
                    <li>Backend-Entwicklung: laufende Weiterbildung</li>
                    <li>Abschlusszertifikat voraussichtlich im Oktober 2027</li>
                  </ul>
                </div>
                <div className={styles.trainingProgram}>
                  <h4>E-Commerce Management</h4>
                  <ul>
                    <li>10-monatige Weiterbildung</li>
                    <li>Angestrebter Abschluss: IHK-Zertifikat</li>
                  </ul>
                </div>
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
