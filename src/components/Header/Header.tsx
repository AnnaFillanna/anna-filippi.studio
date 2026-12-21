import { useEffect, useRef, useState } from "react";
import styles from "./Header.module.scss";

export default function Header() {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const closeMenu = () => {
    if (menu.current) menu.current.open = false;
    setOpen(false);
  };
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target) && menu.current) {
        menu.current.open = false;
      }
      if (open && event.target instanceof Node
        && !navigation.current?.contains(event.target) && !toggle.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  return (
    <header data-site-header className={`${styles.header} ${styles.atelier}`} onKeyDown={(event) => {
      if (event.key !== "Escape") return;
      if (menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      } else if (open) {
        closeMenu();
        toggle.current?.focus();
      }
    }}>
      <a
        href="/#start"
        className={styles.monogram}
        aria-label="Anna Filippi – Startseite"
      >
        <img
          className={styles.logo}
          src="/images/anna-filippi-studio-logo-neu.png"
          width="570"
          height="460"
          alt=""
        />
      </a>

      <button
        type="button"
        data-menu-toggle
        className={styles.menuToggle}
        ref={toggle}
        aria-controls="hauptnavigation"
        aria-expanded={open}
        onClick={() => open ? closeMenu() : setOpen(true)}
      >
        {open ? "SCHLIESSEN −" : "MENÜ +"}
      </button>

      <nav
        id="hauptnavigation"
        ref={navigation}
        aria-label="Hauptnavigation"
        className={`${styles.nav} ${open ? styles.open : ""}`}
      >
        <details ref={menu} className={styles.servicesMenu} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }}>
          <summary>Leistungen</summary>
          <div>
            <a href="/#leistungen" onClick={closeMenu}>Alle Leistungen</a>
            <a href="/#webdesign" onClick={closeMenu}>Webdesign &amp; Redesign</a>
            <a href="/#e-commerce" onClick={closeMenu}>Onlineshops</a>
            <a href="/softwareentwicklung" onClick={closeMenu}>Softwareentwicklung</a>
            <a href="/#seo-geo" onClick={closeMenu}>SEO, AEO &amp; GEO</a>
            <a href="/#ki-integrationen" onClick={closeMenu}>KI &amp; Automatisierung</a>
            <a href="/preise#rechner" onClick={closeMenu}>Preis berechnen</a>
          </div>
        </details>
        <a href="/projekte" onClick={closeMenu}>
          Projekte
        </a>

        <a href="/preise" onClick={closeMenu}>Preise</a>
        <a href="/ueber-mich" onClick={closeMenu}>Über mich</a>
        <a href="/insights" onClick={closeMenu}>Insights</a>
        <a href="/kontakt" onClick={closeMenu}>Kontakt</a>
        <a className={styles.mobileInquiry} href="/kontakt" onClick={closeMenu}>Projekt besprechen</a>
      </nav>
      <a className={styles.inquiry} href="/kontakt">Projekt besprechen</a>
    </header>
  );
}
