import type { ReactNode } from "react";
import { useEffect } from "react";
import { connectionNotice } from "#app/derive/connection.ts";
import type { Health } from "#app/derive/health.ts";
import { Link } from "#app/ui/link.tsx";

export type Theme =
  | "today"
  | "sleep"
  | "move"
  | "hrv"
  | "resting"
  | "duration"
  | "work"
  | "settings"
  | "cycle"
  | "alerts";

type Props = {
  readonly title: string;
  readonly theme: Theme;
  readonly health: Health;
  /** Right side of the header: a short note or a button. */
  readonly aside?: ReactNode;
  readonly before?: ReactNode;
  /** The part painted on the coloured sky. */
  readonly hero: ReactNode;
  /** White cards below it. */
  readonly children?: ReactNode;
};

function useTheme(theme: Theme) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset["theme"] = theme;
    const top = getComputedStyle(root).getPropertyValue("--sky-top").trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", top);
  }, [theme]);
}

export function Screen({ title, theme, health, aside, before, hero, children }: Props) {
  useTheme(theme);
  const notice = connectionNotice(health);
  return (
    <main className="screen" data-theme={theme}>
      <section className="hero" aria-label={title}>
        <header className="header">
          {before}
          <h1>{title}</h1>
          {health.snapshot.source === "sample" && <span className="sample-mark">Số liệu mẫu</span>}
          <span className="aside">{aside}</span>
        </header>
        {notice && (
          <Link to="/cai-dat" className="notice">
            {notice}
          </Link>
        )}
        {hero}
      </section>
      {children}
    </main>
  );
}

type CardProps = {
  readonly title: ReactNode;
  readonly note?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
};

export function Card({ title, note, children, className = "" }: CardProps) {
  return (
    <section className={`card ${className}`}>
      <h2>{title}</h2>
      {note && <p className="card-note">{note}</p>}
      {children}
    </section>
  );
}
