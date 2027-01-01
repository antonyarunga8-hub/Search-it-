import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '@search-it/contracts';
const push = vi.fn(); vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/' }));
import { AddressField, Dissect } from '@/components/address';
import { Action, Daily, Form, Loaded, Risk, Table } from '@/components/ui';
afterEach(() => { cleanup(); push.mockReset(); });
describe('address field', () => {
  it('points out the domain that is really in control', () => { const { container } = render(<Dissect value="https://paypal.com.account-check.net/login" />); expect(container.querySelector('b')?.textContent).toBe('account-check.net'); expect(container.textContent).toContain('Look closely'); });
  it('opens a report for an address and a search for words', async () => { const u = userEvent.setup(); render(<AddressField />); const f = screen.getByRole('textbox'); await u.type(f, 'https://Example.com/path{enter}'); expect(push).toHaveBeenLastCalledWith('/report/example.com?check=1'); await u.clear(f); await u.type(f, 'kenyan banks{enter}'); expect(push).toHaveBeenLastCalledWith('/search?q=kenyan%20banks'); });
});
describe('forms', () => {
  it('labels fields, converts values and reports success', async () => { const u = userEvent.setup(), action = vi.fn().mockResolvedValue({}); render(<Form submit="Save" done="Saved." action={action} fields={[{ name: 'n', label: 'Count', type: 'number', required: true }, { name: 't', label: 'Tags', type: 'tags' }, { name: 'c', label: 'Agree', type: 'checkbox' }]} />); await u.type(screen.getByLabelText('Count'), '3'); await u.type(screen.getByLabelText(/Tags/), 'a, b'); await u.click(screen.getByLabelText('Agree')); await u.click(screen.getByRole('button', { name: 'Save' })); expect(action).toHaveBeenCalledWith({ n: 3, t: ['a', 'b'], c: true }); await screen.findByText('Saved.'); });
  it('shows the reason when saving fails', async () => { const u = userEvent.setup(); render(<Form submit="Save" done="Saved." action={async () => { throw new ApiClientError(400, 'X', 'That name is taken.'); }} fields={[]} />); await u.click(screen.getByRole('button')); expect((await screen.findByRole('alert')).textContent).toContain('That name is taken.'); expect(screen.queryByText('Saved.')).toBeNull(); });
});
it('a failed action shows its error and allows another try', async () => { const u = userEvent.setup(); render(<Action run={async () => { throw new ApiClientError(500, 'X', 'It did not work.'); }}>Go</Action>); await u.click(screen.getByRole('button')); await screen.findByText('It did not work.'); await waitFor(() => expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false)); });
it('covers loading, error and ready states', () => { const q = { data: null as string | null, error: null as ApiClientError | null, loading: true, reload: () => undefined }; const { rerender } = render(<Loaded q={q}>{(d) => <p>{d}</p>}</Loaded>); screen.getByText('Loading'); rerender(<Loaded q={{ ...q, error: new ApiClientError(503, 'X', 'Offline.') }}>{(d) => <p>{d}</p>}</Loaded>); screen.getByText('Offline.'); rerender(<Loaded q={{ ...q, data: 'Ready' }}>{(d) => <p>{d}</p>}</Loaded>); screen.getByText('Ready'); });
it('uses words as well as colour for results', () => { render(<Risk level="HIGH_RISK" />); screen.getByText('High risk'); });
it('tables have captions and an empty state', () => { const { rerender } = render(<Table caption="People" rows={[{ id: '1' }]} cols={[{ head: 'Id', cell: (r) => r.id }]} empty={<p>None</p>} />); screen.getByRole('table', { name: 'People' }); rerender(<Table caption="People" rows={[]} cols={[]} empty={<p>None</p>} />); screen.getByText('None'); });
it('charts have a text summary', () => { render(<Daily title="Checks" unit="checks" days={7} rows={[{ day: new Date().toISOString(), n: 4 }]} />); expect(screen.getByRole('img').getAttribute('aria-label')).toContain('4 checks in 7 days'); });
