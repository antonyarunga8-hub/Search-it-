import Link from 'next/link';
import { Brand } from '@/components/site';
export default function NotFound() { return <main id="main" className="narrow page stack"><Brand /><h1>That page is not here</h1><p>The address may be mistyped, or the page was removed.</p><div className="row"><Link className="btn primary" href="/">Go to the home page</Link><Link className="btn" href="/help">Open help</Link></div></main>; }
