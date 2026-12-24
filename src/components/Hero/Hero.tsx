import { imageProps } from "../../data/responsiveImage";
import { formatPrice, packages } from "../../data/pricing";
import styles from "./Hero.module.scss";
export default function Hero() {
  const startingPrice = packages.find(item => item.id === 'mini');
  if (!startingPrice) throw new Error('Das Einstiegspaket fehlt.');
  return (
    <section
      id="start"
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
        <p className={styles.eyebrow}>Deine Vision. Meine Kreativität.</p>
        <div className={styles.titleGroup}>
        <h1 id="hero-title">Moderne Websites für dein Business.</h1>

        </div>
        <p className={styles.description}>
          Individuelles Webdesign, Onlineshops und digitale Lösungen für Selbstständige und Unternehmen. Aus Andernach bei Koblenz – deutschlandweit.
        </p>
        <div className={styles.actions}>
          <a href="/kontakt" className={styles.servicesLink}>Projekt besprechen</a>
          <a href="/preise#rechner" className={styles.projectLink}>Preis berechnen</a>
        </div>
        <p className={styles.heroNote}>Websites ab {formatPrice(startingPrice.price)} netto / {formatPrice(startingPrice.price, true)} inkl. MwSt.</p>
      </div>
    </section>
  );
}
