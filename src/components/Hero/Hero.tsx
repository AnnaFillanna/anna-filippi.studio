import { imageProps } from "../../data/responsiveImage";
import { useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import styles from "./Hero.module.scss";
export default function Hero() {
  const section = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const intro = (delay: number) => ({
    initial: reduced ? false : { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 1.1, delay, ease: [0.22, 1, 0.36, 1] as const },
  });
  return (
    <>
    <section
      id="start"
      ref={section}
      className={styles.hero}
      aria-labelledby="hero-title"
    >
      <div className={styles.portrait}>
        <img
          {...imageProps("/images/anna-laptop-original.jpg", "(max-width: 760px) 90vw, 45vw")}
          alt="Anna Filippi im schwarzen Blazer mit einem Laptop."
          fetchPriority="high"
        decoding="async" />
      </div>
      <div className={styles.copy}>
        <motion.p {...intro(0.1)} className={styles.eyebrow}>
          Webdesign · Entwicklung · E-Commerce
        </motion.p>
        <div className={styles.titleGroup}>
        <motion.h1 id="hero-title"
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}>
          Deine Vision. Meine Kreativität.
        </motion.h1>

        </div>
        <motion.p {...intro(0.4)} className={styles.description}>
          Ich gestalte und entwickle <strong>Websites und Onlineshops</strong> für Selbstständige und Unternehmen. Aus Andernach bei Koblenz, für Kundinnen und Kunden in ganz Deutschland.
        </motion.p>
        <motion.div {...intro(0.55)} className={styles.actions}>
          <a href="/kontakt" className={styles.servicesLink}>Projekt besprechen</a>
          <a href="/preise#rechner" className={styles.projectLink}>Preis berechnen</a>
        </motion.div>
        <motion.p {...intro(0.7)} className={styles.heroNote}>Vom ersten Gespräch bis zum Launch bin ich deine Ansprechpartnerin.</motion.p>
      </div>
    </section>
    <nav className={styles.paths} aria-labelledby="paths-title">
      <h2 id="paths-title">Was hast du vor?</h2>
      <div>
        <a href="/#webdesign">Ich brauche eine Website<small>Webdesign entdecken</small></a>
        <a href="/#ausgewaehlte-projekte">Ich möchte meine Website erneuern<small>Projekte ansehen</small></a>
        <a href="/#e-commerce">Ich möchte online verkaufen<small>Onlineshops entdecken</small></a>
      </div>
    </nav>
    </>
  );
}
