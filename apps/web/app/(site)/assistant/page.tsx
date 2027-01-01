import { Assistant } from '@/components/assistant';
export const metadata = { title: 'Assistant' };
export default function Page() { return <div className="narrow stack loose" style={{ paddingBlock: '36px 72px' }}><div className="stack tight"><h1>Ask the assistant</h1><p className="muted">Get help with a report or with staying safe online. Do not type passwords, card numbers or codes here.</p></div><Assistant /></div>; }
