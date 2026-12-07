import { ExternalLink, Menu } from 'lucide-react';
import { useLocation } from 'react-router-dom';

const TITLES: Array<[RegExp, string]> = [
  [/^\/$/, 'Dashboard'],
  [/^\/products\/new$/, 'Add product'],
  [/^\/products\/[^/]+\/edit$/, 'Edit product'],
  [/^\/products/, 'Products'],
  [/^\/services\/new$/, 'Add service'],
  [/^\/services\/[^/]+\/edit$/, 'Edit service'],
  [/^\/services/, 'Services'],
  [/^\/security$/, 'Security'],
];

export function Header({ onMenu }: { onMenu(): void }) {
  const { pathname } = useLocation();
  const title = TITLES.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'Admin';

  return (
    <header className="topbar">
      <button
        type="button"
        className="icon-btn menu-btn"
        aria-label="Open menu"
        onClick={onMenu}
      >
        <Menu size={20} />
      </button>
      <h1>{title}</h1>
      <div className="topbar-actions">
        <a
          href="https://dheera.digimaraa.in/"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost btn-sm topbar-site-link"
        >
          <span>View Live Website</span>
          <ExternalLink size={15} aria-hidden="true" />
        </a>
        <span className="topbar-hint">Cloudinary media · Session protected</span>
      </div>
    </header>
  );
}
