import type { AnchorHTMLAttributes } from 'react';
/** Plain anchors. Clicks are turned into in-app navigation by the listener in navigation.ts. */
export default function Link({ href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) { return <a href={href} {...rest} />; }
