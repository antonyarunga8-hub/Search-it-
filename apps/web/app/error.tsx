'use client';
import { Brand } from '@/components/site';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) { return <main id="main" className="narrow page stack"><Brand /><h1>This page could not load</h1><p>Our service did not answer. Your data has not been changed. Try again in a moment.</p><div><button className="btn primary" onClick={reset}>Try again</button></div></main>; }
