import { Shell } from '@/components/shell';
export const metadata = { title: 'Administration', robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return <Shell area="admin">{children}</Shell>; }
