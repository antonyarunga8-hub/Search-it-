import { Plans } from '@/components/plans';
export const metadata = { title: 'Plans' };
export default function Page() { return <div className="wrap stack loose" style={{ paddingBlock: '36px 72px' }}><div className="stack tight"><h1>Plans</h1><p className="muted">Checking a website is free. Paid plans raise the limits and add tools for teams. Every plan uses the same checks and gives the same results.</p></div><Plans /></div>; }
