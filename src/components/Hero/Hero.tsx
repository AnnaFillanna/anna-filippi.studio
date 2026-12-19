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
      <svg className={styles.curve} viewBox="0 0 1280 720" preserveAspectRatio="none" aria-hidden="true"><path d="M-20 515 C70 700 290 665 455 730 M1000 460 C1080 365 1160 325 1300 290" /></svg>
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
          Du hast eine Idee, möchtest dein <strong>Business online sichtbar</strong> machen oder deinen Kundinnen und Kunden etwas Besonderes bieten? Ich helfe dir dabei. Mit <strong>individuellem Webdesign</strong>, <strong>durchdachter Webentwicklung</strong> und kreativen Lösungen, die zu dir passen. Aus Andernach bei Koblenz – für dein Business, deutschlandweit.
        </motion.p>
        <motion.div {...intro(0.55)} className={styles.actions}>
          <a href="/kontakt" className={styles.servicesLink}>Projekt besprechen<span className={styles.arrow} aria-hidden="true">→</span></a>
          <a href="/preise#rechner" className={styles.projectLink}>Preis berechnen<span className={styles.arrow} aria-hidden="true">→</span></a>
        </motion.div>
        <motion.p {...intro(0.7)} className={styles.heroNote}>Persönlich begleitet. Individuell für dein Business.</motion.p>
      </div>
    </section>
    <nav className={styles.paths} aria-labelledby="paths-title">
      <h2 id="paths-title">Was hast du vor?</h2>
      <div>
        <a href="/#webdesign">Ich brauche eine Website<small>Webdesign entdecken →</small></a>
        <a href="/#ausgewaehlte-projekte">Ich möchte meine Website erneuern<small>Projekte ansehen →</small></a>
        <a href="/#e-commerce">Ich möchte online verkaufen<small>Onlineshops entdecken →</small></a>
      </div>
    </nav>
    </>
  );
}
