import { Shell } from '@/components/shell';
export const metadata = { title: 'My account', robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return <Shell area="app">{children}</Shell>; }
