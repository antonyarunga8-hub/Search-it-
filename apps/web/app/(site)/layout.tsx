import { Footer, Top, Visit } from '@/components/site';
export default function SiteLayout({ children }: { children: React.ReactNode }) { return <><Top /><main id="main">{children}</main><Footer /><Visit /></>; }
