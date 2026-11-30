import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  AdminApiError,
  beginTotpEnrollment,
  fetchAdminSession,
  signIn,
  signOut,
  verifyTotp,
  type AdminSession,
  type TotpEnrollment,
} from './api';
import styles from './AdminApp.module.scss';

type ViewState =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'forbidden' }
  | { status: 'unavailable' }
  | { status: 'authenticated'; session: AdminSession };

const protectedPaths = [
  '/admin/analytics',
  '/admin/analytics/integrations',
  '/admin/analytics/settings',
];

const plannedSections = [
  'SEO Analytics',
  'Web Analytics',
  'AEO & GEO',
  'Technical SEO',
  'Brand Intelligence',
  'Kundenanfragen',
  'Reports',
];

function safeReturnPath(search: string): string {
  const requested = new URLSearchParams(search).get('returnTo');
  return requested && protectedPaths.includes(requested) ? requested : '/admin/analytics';
}

function PageMessage({ children, title }: { children: ReactNode; title: string }) {
  return (
    <main className={styles.messagePage}>
      <a className={styles.brand} href="/admin/login">ANNA FILIPPI STUDIO</a>
      <p className={styles.eyebrow}>ANALYTICS</p>
      <h1>{title}</h1>
      <p>{children}</p>
    </main>
  );
}

function LoginPage() {
  type LoginFlow =
    | { step: 'credentials' }
    | { step: 'mfa'; factorId: string; setupPending: boolean }
    | { step: 'setup-required' }
    | ({ step: 'enrollment' } & TotpEnrollment);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [flow, setFlow] = useState<LoginFlow>({ step: 'credentials' });
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;
    fetchAdminSession()
      .then((result) => {
        if (!active) return;
        if (result.kind === 'authenticated') {
          window.location.replace(safeReturnPath(window.location.search));
        } else if (result.kind === 'mfa_required') {
          setFlow({ step: 'mfa', factorId: result.factorId, setupPending: false });
        } else if (result.kind === 'mfa_setup_pending') {
          setFlow({ step: 'mfa', factorId: result.factorId, setupPending: true });
        } else if (result.kind === 'mfa_setup_required') {
          setFlow({ step: 'setup-required' });
        } else if (result.kind === 'forbidden') {
          setErrorMessage('Dieses Konto ist für das Analytics-Projekt nicht freigeschaltet.');
        }
      })
      .catch(() => {
        if (active) setErrorMessage('Der Login-Dienst ist momentan nicht erreichbar. Bitte versuche es später erneut.');
      });
    return () => { active = false; };
  }, []);

  function continueToDashboard() {
    setCode('');
    setFlow({ step: 'credentials' });
    window.location.assign(safeReturnPath(window.location.search));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage('');
    try {
      if (flow.step === 'credentials') {
        const result = await signIn(email, password);
        setPassword('');
        if (result.kind === 'authenticated') {
          continueToDashboard();
        } else if (result.kind === 'mfa_required') {
          setFlow({ step: 'mfa', factorId: result.factorId, setupPending: false });
        } else if (result.kind === 'mfa_setup_pending') {
          setFlow({ step: 'mfa', factorId: result.factorId, setupPending: true });
        } else {
          setFlow({ step: 'setup-required' });
        }
      } else if (flow.step === 'mfa' || flow.step === 'enrollment') {
        await verifyTotp(flow.factorId, code);
        continueToDashboard();
      }
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 403) {
        setErrorMessage('Dieses Konto ist für das Analytics-Projekt nicht freigeschaltet.');
      } else if (error instanceof AdminApiError && error.status === 401) {
        setErrorMessage('E-Mail-Adresse oder Passwort ist ungültig.');
      } else if (error instanceof AdminApiError && error.status === 429) {
        setErrorMessage('Zu viele Versuche. Bitte später erneut versuchen.');
      } else if (error instanceof AdminApiError && error.status === 401 && flow.step !== 'credentials') {
        setErrorMessage('Der MFA-Code ist ungültig oder abgelaufen.');
      } else {
        setErrorMessage('Der Login-Dienst ist momentan nicht erreichbar. Bitte versuche es später erneut.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function startEnrollment(restart = false) {
    setSubmitting(true);
    setErrorMessage('');
    try {
      const enrollment = await beginTotpEnrollment(restart);
      setCode('');
      setFlow({ step: 'enrollment', ...enrollment });
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 409) {
        try {
          const result = await fetchAdminSession();
          if (result.kind === 'mfa_setup_pending') {
            setFlow({ step: 'mfa', factorId: result.factorId, setupPending: true });
            setErrorMessage('Eine offene Einrichtung wurde gefunden. Du kannst sie bestätigen oder neu starten.');
            return;
          }
        } catch {
          setErrorMessage('Der Status der MFA-Einrichtung konnte nicht geprüft werden.');
          return;
        }
      }
      setErrorMessage('Die MFA-Einrichtung konnte nicht gestartet werden. Bitte versuche es erneut.');
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelMfa() {
    setSubmitting(true);
    setErrorMessage('');
    try {
      await signOut();
      setFlow({ step: 'credentials' });
      setCode('');
      setEmail('');
      setPassword('');
    } catch {
      setErrorMessage('Die Sitzung konnte nicht beendet werden. Bitte erneut versuchen.');
    } finally {
      setSubmitting(false);
    }
  }

  const title = flow.step === 'credentials'
    ? 'Willkommen zurück.'
    : flow.step === 'setup-required'
      ? 'Zwei-Faktor-Schutz einrichten.'
      : flow.step === 'enrollment'
        ? 'Authenticator verbinden.'
        : 'Anmeldung bestätigen.';
  const intro = flow.step === 'credentials'
    ? 'Melde dich mit deinem freigeschalteten Konto an.'
    : flow.step === 'setup-required'
      ? 'Für den geschützten Bereich ist eine zusätzliche Bestätigung erforderlich.'
      : flow.step === 'enrollment'
        ? 'Scanne den QR-Code mit einer Authenticator-App und bestätige anschließend den sechsstelligen Code.'
        : flow.setupPending
          ? 'Eine Einrichtung wurde begonnen. Gib den Code aus deiner Authenticator-App ein oder starte sie ausdrücklich neu, falls du den QR-Code nicht mehr hast.'
          : 'Gib den aktuellen sechsstelligen Code deiner Authenticator-App ein.';

  return (
    <main className={styles.loginPage}>
      <a className={styles.brand} href="/admin/login">ANNA FILIPPI STUDIO</a>
      <div className={styles.loginCard}>
        <p className={styles.eyebrow}>GESCHÜTZTER BEREICH</p>
        <h1>{title}</h1>
        <p className={styles.loginIntro}>{intro}</p>
        <form className={styles.loginForm} onSubmit={submit}>
          {flow.step === 'credentials' && (
            <>
              <label htmlFor="admin-email">E-Mail-Adresse</label>
              <input
                autoComplete="username"
                autoCapitalize="none"
                id="admin-email"
                name="email"
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
              <label htmlFor="admin-password">Passwort</label>
              <input
                autoComplete="current-password"
                id="admin-password"
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </>
          )}
          {flow.step === 'mfa' && (
            <>
              <label htmlFor="admin-totp-code">Authentifizierungscode</label>
              <input
                autoComplete="one-time-code"
                id="admin-totp-code"
                inputMode="numeric"
                maxLength={6}
                onChange={(event) => setCode(event.target.value)}
                pattern="[0-9]{6}"
                required
                type="text"
                value={code}
              />
            </>
          )}
          {flow.step === 'enrollment' && (
            <>
              <img className={styles.totpQrCode} src={flow.qrCode} alt="QR-Code zur Einrichtung des Authenticator-Faktors" />
              <p className={styles.totpSecretLabel}>Manueller Einrichtungsschlüssel</p>
              <code className={styles.totpSecret}>{flow.secret}</code>
              <label htmlFor="admin-totp-code">Authentifizierungscode</label>
              <input
                autoComplete="one-time-code"
                id="admin-totp-code"
                inputMode="numeric"
                maxLength={6}
                onChange={(event) => setCode(event.target.value)}
                pattern="[0-9]{6}"
                required
                type="text"
                value={code}
              />
            </>
          )}
          {errorMessage && <p className={styles.formError} role="alert">{errorMessage}</p>}
          {flow.step === 'setup-required' ? (
            <button
              className={styles.primaryButton}
              disabled={submitting}
              onClick={() => void startEnrollment()}
              type="button"
            >
              {submitting ? 'Einrichtung wird vorbereitet …' : 'TOTP einrichten'}
            </button>
          ) : (
            <button className={styles.primaryButton} disabled={submitting} type="submit">
              {submitting
                ? 'Bitte warten …'
                : flow.step === 'credentials'
                  ? 'Sicher anmelden'
                  : 'Code bestätigen'}
            </button>
          )}
          {flow.step === 'mfa' && flow.setupPending && (
            <button
              className={styles.secondaryButton}
              disabled={submitting}
              onClick={() => void startEnrollment(true)}
              type="button"
            >
              Offene Einrichtung verwerfen und neu starten
            </button>
          )}
          {flow.step !== 'credentials' && (
            <button className={styles.secondaryButton} disabled={submitting} onClick={() => void cancelMfa()} type="button">
              Abbrechen und abmelden
            </button>
          )}
        </form>
        {flow.step === 'credentials' && (
          <p className={styles.loginFootnote}>Der Zugang ist nur auf Einladung möglich.</p>
        )}
      </div>
    </main>
  );
}

function AdminShell({
  children,
  session,
}: {
  children: ReactNode;
  session: AdminSession;
}) {
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  async function logout() {
    setLoggingOut(true);
    setLogoutError('');
    try {
      await signOut();
      window.location.assign('/admin/login');
    } catch {
      setLogoutError('Der Logout konnte nicht abgeschlossen werden. Bitte erneut versuchen.');
      setLoggingOut(false);
    }
  }

  return (
    <div className={styles.adminLayout}>
      <a className={styles.skipLink} href="#admin-content">Zum Inhalt springen</a>
      <aside className={styles.sidebar}>
        <a className={styles.wordmark} href="/admin/analytics">
          <span>ANNA FILIPPI</span>
          <small>STUDIO / ANALYTICS</small>
        </a>
        <nav aria-label="Admin-Navigation" className={styles.navigation}>
          <p className={styles.navHeading}>ARBEITSBEREICH</p>
          <a aria-current={window.location.pathname === '/admin/analytics' ? 'page' : undefined} href="/admin/analytics">
            Übersicht
          </a>
          <p className={styles.navHeading}>GEPLANT</p>
          {plannedSections.map((item) => <span className={styles.plannedItem} key={item}>{item}<small>Geplant</small></span>)}
          <p className={styles.navHeading}>VERWALTUNG</p>
          <a
            aria-current={window.location.pathname === '/admin/analytics/integrations' ? 'page' : undefined}
            href="/admin/analytics/integrations"
          >
            Integrationen
          </a>
          <a
            aria-current={window.location.pathname === '/admin/analytics/settings' ? 'page' : undefined}
            href="/admin/analytics/settings"
          >
            Einstellungen
          </a>
        </nav>
        <div className={styles.account}>
          <span className={styles.accountLabel}>PROJEKTZUGANG</span>
          <strong>{session.projectName}</strong>
          <span className={styles.roleBadge}>{session.role}</span>
          <button className={styles.logoutButton} disabled={loggingOut} onClick={logout} type="button">
            {loggingOut ? 'Abmeldung …' : 'Abmelden'}
          </button>
          {logoutError && <p className={styles.formError} role="alert">{logoutError}</p>}
        </div>
      </aside>
      <main className={styles.mainContent} id="admin-content">
        <div className={styles.mobileBrand}>
          <a className={styles.wordmark} href="/admin/analytics">
            <span>ANNA FILIPPI</span>
            <small>STUDIO / ANALYTICS</small>
          </a>
          <span className={styles.roleBadge}>{session.role}</span>
        </div>
        <nav className={styles.mobileNavigation} aria-label="Admin-Navigation mobil">
          <a aria-current={window.location.pathname === '/admin/analytics' ? 'page' : undefined} href="/admin/analytics">Übersicht</a>
          <a
            aria-current={window.location.pathname === '/admin/analytics/integrations' ? 'page' : undefined}
            href="/admin/analytics/integrations"
          >
            Integrationen
          </a>
          <a
            aria-current={window.location.pathname === '/admin/analytics/settings' ? 'page' : undefined}
            href="/admin/analytics/settings"
          >
            Einstellungen
          </a>
          {plannedSections.map((item) => (
            <span className={styles.mobilePlanned} key={item}>
              {item}<small>Geplant</small>
            </span>
          ))}
          <button disabled={loggingOut} onClick={logout} type="button">Abmelden</button>
        </nav>
        {logoutError && <p className={styles.mobileLogoutError} role="alert">{logoutError}</p>}
        {children}
      </main>
    </div>
  );
}

function Overview() {
  return (
    <>
      <header className={styles.pageHeader}>
        <p className={styles.eyebrow}>ANALYTICS / ÜBERSICHT</p>
        <h1>Ein klarer Blick auf deine Marke.</h1>
        <p>Hier werden Kennzahlen aus verbundenen Datenquellen zusammengeführt.</p>
      </header>
      <section aria-labelledby="overview-empty-title" className={styles.emptyPanel}>
        <div className={styles.emptyMark} aria-hidden="true">—</div>
        <p className={styles.eyebrow}>DATENSTATUS</p>
        <h2 id="overview-empty-title">Keine Daten verfügbar</h2>
        <p>Es wurden noch keine Datenquellen verbunden oder synchronisiert. Sobald eine Integration eingerichtet ist, erscheinen hier ihre Kennzahlen.</p>
        <a className={styles.textLink} href="/admin/analytics/integrations">Integrationen ansehen</a>
      </section>
      <section aria-label="Kennzahlen ohne Daten" className={styles.metricGrid}>
        {['Impressionen', 'Organische Klicks', 'Klickrate', 'Durchschnittliche Position'].map((metric) => (
          <article className={styles.metricCard} key={metric}>
            <span>{metric}</span>
            <strong>Keine Daten verfügbar</strong>
          </article>
        ))}
      </section>
    </>
  );
}

function Integrations() {
  const providers = [
    ['Google Search Console', 'Suchleistung und organische Sichtbarkeit'],
    ['Google Analytics 4', 'Besuche, Sitzungen und Conversions'],
    ['Bing Webmaster Tools', 'Suchleistung und Indexierungsdaten'],
    ['PageSpeed Insights', 'Performance und Core Web Vitals'],
  ];

  return (
    <>
      <header className={styles.pageHeader}>
        <p className={styles.eyebrow}>ANALYTICS / VERWALTUNG</p>
        <h1>Integrationen</h1>
        <p>Verbindungsstatus und Aktualität der Datenquellen.</p>
      </header>
      <div className={styles.integrationList}>
        {providers.map(([name, description]) => (
          <article className={styles.integrationCard} key={name}>
            <div>
              <p className={styles.eyebrow}>DATENQUELLE</p>
              <h2>{name}</h2>
              <p>{description}</p>
            </div>
            <div className={styles.integrationStatus}>
              <span className={styles.statusDot} aria-hidden="true" />
              <span>Integration noch nicht verbunden</span>
              <small>Synchronisierung noch nicht ausgeführt</small>
            </div>
          </article>
        ))}
      </div>
      <p className={styles.note}>Verbindungen werden in einer späteren Ausbaustufe eingerichtet. Es werden hier keine Test- oder Beispieldaten angezeigt.</p>
    </>
  );
}

function Settings() {
  return (
    <>
      <header className={styles.pageHeader}>
        <p className={styles.eyebrow}>ANALYTICS / VERWALTUNG</p>
        <h1>Einstellungen</h1>
        <p>Projektzugriff und Dashboard-Konfiguration.</p>
      </header>
      <section aria-labelledby="settings-empty-title" className={styles.emptyPanel}>
        <div className={styles.emptyMark} aria-hidden="true">—</div>
        <p className={styles.eyebrow}>PROJEKT</p>
        <h2 id="settings-empty-title">Noch keine Einstellungen verfügbar</h2>
        <p>Mitgliedschaften und Rollen werden derzeit außerhalb des Dashboards verwaltet. Diese Seite enthält noch keine änderbaren Einstellungen.</p>
      </section>
    </>
  );
}

export default function AdminApp() {
  const path = window.location.pathname;
  const isLogin = path === '/admin/login';
  const isProtected = protectedPaths.includes(path);
  const [view, setView] = useState<ViewState>({ status: 'loading' });

  useEffect(() => {
    if (!isProtected) return;
    let active = true;
    fetchAdminSession()
      .then((result) => {
        if (!active) return;
        if (result.kind === 'unauthenticated') {
          setView({ status: 'unauthenticated' });
          window.location.replace(`/admin/login?returnTo=${encodeURIComponent(path)}`);
        } else if (result.kind === 'forbidden') {
          setView({ status: 'forbidden' });
        } else if (
          result.kind === 'mfa_required'
          || result.kind === 'mfa_setup_pending'
          || result.kind === 'mfa_setup_required'
        ) {
          setView({ status: 'unauthenticated' });
          window.location.replace(`/admin/login?returnTo=${encodeURIComponent(path)}&mfa=required`);
        } else {
          setView({ status: 'authenticated', session: result.session });
        }
      })
      .catch(() => {
        if (active) setView({ status: 'unavailable' });
      });
    return () => { active = false; };
  }, [isProtected, path]);

  if (isLogin) return <LoginPage />;
  if (!isProtected) return <PageMessage title="Seite nicht gefunden">Diese Admin-Seite ist nicht verfügbar.</PageMessage>;
  if (view.status === 'loading' || view.status === 'unauthenticated') {
    return <PageMessage title="Zugang wird geprüft">Deine Sitzung wird sicher überprüft.</PageMessage>;
  }
  if (view.status === 'forbidden') {
    return <PageMessage title="Kein Projektzugriff">Dieses Konto ist für das Analytics-Projekt nicht freigeschaltet.</PageMessage>;
  }
  if (view.status === 'unavailable') {
    return <PageMessage title="Admin-Dienst nicht verfügbar">Die Sitzung konnte gerade nicht überprüft werden. Bitte lade die Seite erneut.</PageMessage>;
  }

  const content = path === '/admin/analytics/integrations'
    ? <Integrations />
    : path === '/admin/analytics/settings'
      ? <Settings />
      : <Overview />;
  return <AdminShell session={view.session}>{content}</AdminShell>;
}
