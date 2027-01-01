'use client';
import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { findLookalikes, tryNormalize } from '@search-it/shared';

/** Shows which part of an address decides who you reach. Runs in the browser; nothing is sent while typing. */
export function Dissect({ value }: { value: string }) {
  const n = tryNormalize(value), typed = value.trim();
  if (!n) return <div className="dissect" aria-live="polite">{typed.length > 3 && <p className="muted small">{/\s/.test(typed) ? 'We will search for these words among checked domains.' : 'Keep typing. A full address looks like example.com.'}</p>}</div>;
  const at = typed.toLowerCase().indexOf(n.registrable), look = findLookalikes(n.hostname)[0];
  return <div className="dissect stack tight" aria-live="polite"><div className="addr">{at >= 0 ? <>{typed.slice(0, at)}<b>{typed.slice(at, at + n.registrable.length)}</b>{typed.slice(at + n.registrable.length).slice(0, 80)}</> : <b>{n.unicode}</b>}</div><p className="small">{look && look.severity !== 'LOW' ? <><strong>Look closely.</strong> {look.explanation}</> : <span className="muted">Whoever controls <strong>{n.registrable}</strong> controls this page.</span>}</p></div>;
}
export function AddressField({ initial = '', autoFocus = false }: { initial?: string; autoFocus?: boolean }) {
  const [v, setV] = useState(initial), router = useRouter(), id = useId();
  return <div><form role="search" className="reader" onSubmit={(e) => { e.preventDefault(); const t = v.trim(); if (!t) return; const n = tryNormalize(t); router.push(n ? `/report/${n.hostname}?check=1` : `/search?q=${encodeURIComponent(t)}`); }}><label className="sr" htmlFor={id}>Web address or words to search</label><input id={id} value={v} onChange={(e) => setV(e.target.value)} placeholder="Paste a web address" autoFocus={autoFocus} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={2048} /><button className="btn accent">Check address</button></form><Dissect value={v} /></div>;
}
