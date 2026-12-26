import type { ReactNode } from "react";
import { useEffect, useLayoutEffect } from "react";
import { connectionNotice } from "#app/derive/connection.ts";
import type { Health } from "#app/derive/health.ts";
import { Link } from "#app/ui/link.tsx";
import { useSettle } from "#app/ui/settle.ts";
import { APP_NAME } from "#shared/app-name.ts";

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
  /** For the browser, when the heading is not the name of the screen. */
  readonly pageTitle?: string;
  readonly theme: Theme;
  /** Every theme this screen can turn to, so one sky fades into the next. */
  readonly skies?: readonly Theme[];
  readonly health: Health;
  /** Right side of the header: a short note or a button. */
  readonly aside?: ReactNode;
  readonly before?: ReactNode;
  /** Replaces the line about the connection. */
  readonly notice?: ReactNode;
  /** The part painted on the coloured sky. */
  readonly hero: ReactNode;
  /** White cards below it. */
  readonly children?: ReactNode;
};

function useTheme(theme: Theme) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset["theme"] = theme;
    const top = getComputedStyle(root).getPropertyValue("--sky-top").trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", top);
  }, [theme]);
}

function usePageTitle(name: string) {
  useLayoutEffect(() => {
    document.title = `${name} · ${APP_NAME}`;
  }, [name]);
}

/** Tells the styles which end of the page is nearer, because that is where it can bounce. */
function useNearEnd() {
  useEffect(() => {
    const root = document.documentElement;
    const mark = () => {
      const middle = (root.scrollHeight - window.innerHeight) / 2;
      root.toggleAttribute("data-near-end", middle > 0 && window.scrollY > middle);
    };
    mark();
    window.addEventListener("scroll", mark, { passive: true });
    return () => window.removeEventListener("scroll", mark);
  }, []);
}

function Notice({ health, isOnSettings }: { health: Health; isOnSettings: boolean }) {
  const notice = connectionNotice(health, isOnSettings);
  if (!notice) return null;
  if (isOnSettings || !notice.isForSettings) return <p className="notice">{notice.text}</p>;
  return (
    <Link to="/cai-dat" className="notice">
      {notice.text}
    </Link>
  );
}

export function Screen(props: Props) {
  const { title, theme, skies = [], health, aside, before, notice, hero, children } = props;
  usePageTitle(props.pageTitle ?? title);
  useTheme(theme);
  useNearEnd();
  return (
    <main className="screen" data-theme={theme}>
      {skies.map((sky, index) => (
        <div
          key={sky}
          className="sky"
          data-theme={sky}
          style={{ opacity: index <= skies.indexOf(theme) ? 1 : 0 }}
        />
      ))}
      <section className="hero" aria-label={title}>
        <header className="header">
          {before}
          <h1 tabIndex={-1}>{title}</h1>
          {health.snapshot.source === "sample" && <span className="sample-mark">Số liệu mẫu</span>}
          <span className="aside">{aside}</span>
        </header>
        {notice ?? <Notice health={health} isOnSettings={theme === "settings"} />}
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
  /** What the card is about, so its content eases in when that changes. */
  readonly about?: string;
};

export function Card({ title, note, children, className = "", about }: CardProps) {
  const box = useSettle(about);
  return (
    <section ref={box} className={`card ${className}`}>
      <h2>{title}</h2>
      {note && <p className="card-note">{note}</p>}
      {children}
    </section>
  );
}
