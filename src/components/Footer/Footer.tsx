import { imageProps } from "../../data/responsiveImage";
import { legal } from "../../config/legal";
import { contact } from "../../config/contact";
import styles from "./Footer.module.scss";
import AnimatedLetters from "../Animation/AnimatedLetters";
import SocialLinks from "../SocialLinks/SocialLinks";


export default function Footer() {
  const links = [
    { label: "Impressum", href: legal.impressumUrl },
    { label: "Datenschutz", href: legal.privacyUrl || contact.privacyUrl },
  ];
  const navigation = [
    { label: "Startseite", href: "/" },
    { label: "Über mich", href: "/ueber-mich" },
    { label: "Portfolio", href: "/projekte" },
    { label: "Preise", href: "/preise" },
    { label: "Preis berechnen", href: "/preise#rechner" },
    { label: "Kontakt", href: "/kontakt" },
  ];
  const services = [
    { label: "Webdesign", href: "/#webdesign" },
    { label: "Webentwicklung", href: "/softwareentwicklung" },
    { label: "E-Commerce & Shopify", href: "/#e-commerce" },
    { label: "KI-Integrationen", href: "/#ki-integrationen" },
    { label: "SEO & GEO", href: "/#seo-geo" },
    { label: "Wartung & Betreuung", href: "/preise#care-title" },
  ];
  const regions = ["Andernach", "Koblenz", "Neuwied", "Mayen", "Bonn", "Bad Ems"];
  return (
    <footer className={styles.footer} aria-label="Seitenabschluss">
      <img
        className={styles.background}
        {...imageProps("/images/footer.png", "100vw")}
        alt=""
        loading="lazy"
      decoding="async" />
      <div className={styles.inner} data-nosnippet="">
        <div className={styles.topline}>
          <span>DIGITAL ATELIER</span>
          <span className={styles.location}>ANDERNACH · DE</span>
        </div>
        <div className={styles.content}>
          <a
            href="/#start"
            className={styles.wordmark}
            aria-label="Anna Filippi – Startseite"
          >
            <AnimatedLetters text="ANNA FILIPPI" />
          </a>
          <h2 className={styles.invitation}>
            Deine Idee.<br />
            <em>Meine Kreativität.</em>
          </h2>
          <p className={styles.personalNote}>Mit Kreativität, Technologie und einem Blick fürs Detail entwickle ich digitale Lösungen für dein Business.</p>
          <p className={styles.businessDescription}>Individuelles Webdesign, moderne Webentwicklung, E-Commerce und KI-Integrationen aus Andernach. Persönliche Beratung in der Region Mittelrhein und deutschlandweite Zusammenarbeit.</p>
          <p className={styles.signature}>Mit Liebe,<br /><span>Anna Filippi</span></p>
          <SocialLinks
            iconsOnly
            className={styles.socialProfiles}
            ariaLabel="Anna Filippi auf GitHub, LinkedIn und XING"
          />
        </div>
        <div className={styles.linkGrid}>
          <nav aria-labelledby="footer-navigation">
            <h2 id="footer-navigation">Navigation</h2>
            <ul>{navigation.map(link => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}</ul>
          </nav>
          <nav aria-labelledby="footer-services">
            <h2 id="footer-services">Leistungen</h2>
            <ul>{services.map(link => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}</ul>
          </nav>
          <section aria-labelledby="footer-regions">
            <h2 id="footer-regions">Webdesign in der Region</h2>
            <ul>{regions.map(region => <li key={region}>{region}</li>)}</ul>
          </section>
          <section aria-labelledby="footer-contact">
            <h2 id="footer-contact">Kontakt</h2>
            <a href={`mailto:${contact.email}`}>{contact.email}</a>
            <a href="/kontakt">Projekt besprechen</a>
          </section>
        </div>
        <div className={styles.bottom}>
          <span>© {new Date().getFullYear()} Anna Filippi</span>
          <nav className={styles.legal} aria-label="Rechtliche Informationen">
            {links.map((link) =>
              link.href ? (
                <a key={link.label} href={link.href}>
                  {link.label}
                </a>
              ) : (
                <span key={link.label} aria-disabled="true">
                  {link.label}
                </span>
              ),
            )}
          </nav>
          <a className={styles.up} href="/#start">
            Nach oben{" "}
          </a>
        </div>
      </div>
    </footer>
  );
}
