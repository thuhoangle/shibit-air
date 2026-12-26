import type { ComponentProps, MouseEvent } from "react";
import { type Path, navigate } from "#app/ui/router.ts";

type Props = Omit<ComponentProps<"a">, "href" | "onClick"> & {
  readonly to: Path;
  readonly search?: string | undefined;
};

export function Link({ to, search = "", children, ...rest }: Props) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    navigate(to, search, event.currentTarget);
  };
  return (
    <a {...rest} href={`${to}${search}`} onClick={follow}>
      {children}
    </a>
  );
}
