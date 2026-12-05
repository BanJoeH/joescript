import { Link } from "react-router";

const sections = [
  { href: "/#case-studies", label: "Case studies" },
  { href: "/#work", label: "Projects" },
  { href: "/#contact", label: "Contact" },
] as const;

export function SiteHeader({ cvHref }: { cvHref: string | null }) {
  return (
    <header className="site-header">
      <div className="site-shell site-header-bar">
        <Link className="wordmark" to="/">
          Joe Harrison
        </Link>
        <nav aria-label="Main" className="site-nav">
          <ul className="site-nav-sections">
            {sections.map((section) => (
              <li key={section.href}>
                <a className="nav-link" href={section.href}>
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
          {cvHref ? (
            <a className="text-link cv-link" href={cvHref} download>
              Download CV
            </a>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
