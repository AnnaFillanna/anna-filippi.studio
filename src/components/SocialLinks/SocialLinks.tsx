import styles from './SocialLinks.module.scss';

const profiles = [
  {
    name: 'GitHub',
    href: 'https://github.com/AnnaFillanna',
    label: 'GitHub-Profil von Anna Filippi (öffnet in neuem Tab)',
    icon: 'github',
  },
  {
    name: 'LinkedIn',
    href: 'https://www.linkedin.com/in/anna-filippi-studio/',
    label: 'LinkedIn-Profil von Anna Filippi (öffnet in neuem Tab)',
    icon: 'linkedin',
  },
  {
    name: 'XING',
    href: 'https://www.xing.com/profile/Anna_Filippi085827',
    label: 'XING-Profil von Anna Filippi (öffnet in neuem Tab)',
    icon: 'xing',
  },
  {
    name: 'Instagram',
    href: 'https://www.instagram.com/_fillanna_/',
    label: 'Instagram-Profil von Anna Filippi (öffnet in neuem Tab)',
    icon: 'instagram',
  },
] as const;

type Props = {
  iconsOnly?: boolean;
  className?: string;
  ariaLabel?: string;
};

export default function SocialLinks({
  iconsOnly = false,
  className,
  ariaLabel = 'Social-Media-Profile von Anna Filippi',
}: Props) {
  const classes = [
    styles.links,
    iconsOnly ? styles.iconsOnly : styles.withLabels,
    className,
  ].filter(Boolean).join(' ');

  return (
    <nav className={classes} aria-label={ariaLabel}>
      {profiles.map((profile) => (
        <a
          key={profile.name}
          className={styles.link}
          href={profile.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={profile.label}
        >
          <ProfileIcon name={profile.icon} />
          <span className={styles.label}>{profile.name}</span>
        </a>
      ))}
    </nav>
  );
}

function ProfileIcon({ name }: { name: (typeof profiles)[number]['icon'] }) {
  if (name === 'instagram') {
    return (
      <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <g fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="2" y="2" width="20" height="20" rx="6" />
          <circle cx="12" cy="12" r="4.5" />
        </g>
        <circle cx="18" cy="6" r="1.25" fill="currentColor" />
      </svg>
    );
  }

  if (name === 'github') {
    return (
      <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M12 .296c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.387.6.111.82-.261.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.083-.729.083-.729 1.205.084 1.84 1.237 1.84 1.237 1.07 1.834 2.807 1.304 3.492.997.108-.775.418-1.305.762-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.4 3-.405 1.02.005 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.37.81 1.096.81 2.22 0 1.604-.015 2.894-.015 3.29 0 .315.21.69.825.57C20.565 22.09 24 17.59 24 12.296c0-6.627-5.373-12-12-12" />
      </svg>
    );
  }

  if (name === 'linkedin') {
    return (
      <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.35V9h3.414v1.561h.049c.476-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124ZM3.56 9h3.56v11.452H3.56V9Z" />
      </svg>
    );
  }

  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M18.188 0c-.517 0-.741.325-.927.66 0 0-7.455 13.224-7.702 13.657.015.024 4.919 9.023 4.919 9.023.17.308.436.66.967.66h3.454c.211 0 .375-.078.463-.22.089-.151.089-.346-.009-.536l-4.879-8.916c-.004-.006-.004-.016 0-.022L22.139.756c.095-.191.097-.387.006-.535C22.056.078 21.894 0 21.686 0h-3.498zM3.648 4.74c-.211 0-.385.074-.473.216-.09.149-.078.339.02.531l2.34 4.05c.004.01.004.016 0 .021L1.86 16.051c-.099.188-.093.381 0 .529.085.142.239.234.45.234h3.461c.518 0 .766-.348.945-.667l3.734-6.609-2.378-4.155c-.172-.315-.434-.659-.962-.659H3.648v.016z" />
    </svg>
  );
}
