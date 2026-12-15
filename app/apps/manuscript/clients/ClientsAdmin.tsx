"use client";

import { useActionState, useState } from "react";
import { addClient, changePassword, setAccess, type ClientState } from "./actions";

export type ClientRow = { id: string; name: string; email: string; active: boolean; books: { title: string; updated: string }[] };

// A readable password to give the client: 3 groups of 4, no look-alike letters (0/O, 1/l/I).
function makePassword() {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const n = new Uint32Array(12);
  crypto.getRandomValues(n);
  const s = Array.from(n, (v) => chars[v % chars.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

export default function ClientsAdmin({ clients }: { clients: ClientRow[] }) {
  return (
    <>
      <AddClient />
      <section className="ms-c-list">
        <h6 className="ms-c-title">Your clients</h6>
        {!clients.length && <p className="text-sm-normal ms-c-muted">No clients yet. Add one above.</p>}
        {clients.map((c) => <Client key={c.id} c={c} />)}
      </section>
    </>
  );
}

function AddClient() {
  const [state, action, pending] = useActionState<ClientState, FormData>(addClient, { error: "" });
  const [password, setPassword] = useState("");
  return (
    <form action={action} className="ms-c-card ms-c-add">
      <p className="tagline">New client</p>
      <h6>Add a client</h6>
      <div className="ms-c-fields">
        <div className="field"><label htmlFor="c-name" className="text-sm-semi-bold">Name</label><input id="c-name" name="name" required autoComplete="off" /></div>
        <div className="field"><label htmlFor="c-email" className="text-sm-semi-bold">Email (their username)</label><input id="c-email" name="email" type="email" required autoComplete="off" /></div>
        <div className="field">
          <label htmlFor="c-pass" className="text-sm-semi-bold">Password</label>
          <input id="c-pass" name="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required autoComplete="new-password" />
          <button type="button" className="ms-c-link text-sm-normal" onClick={() => setPassword(makePassword())}>Make a password for me</button>
        </div>
      </div>
      {state.error && <p className="form-note-error text-sm-normal" role="alert">{state.error}</p>}
      {state.done && <p className="ms-c-done text-sm-normal" role="status">{state.done} Copy the password now: it isn&apos;t shown again.</p>}
      <button type="submit" className="button button-action" disabled={pending}>{pending ? "Making the login…" : "Create login"}</button>
    </form>
  );
}

function Client({ c }: { c: ClientRow }) {
  const [state, action, pending] = useActionState<ClientState, FormData>(changePassword, { error: "" });
  const [password, setPassword] = useState("");
  return (
    <article className={c.active ? "ms-c-card" : "ms-c-card ms-c-off"}>
      <div className="ms-c-head">
        <div>
          <h6>{c.name}{!c.active && <span className="ms-c-badge text-xs-semi-bold">Access off</span>}</h6>
          <p className="text-sm-normal ms-c-muted">{c.email}</p>
        </div>
        <a className="button button-action" href={`/apps/manuscript?as=${c.id}`}>Open their books</a>
      </div>
      <p className="text-sm-normal">
        {c.books.length ? `${c.books.length} book${c.books.length > 1 ? "s" : ""}: ` + c.books.map((b) => `${b.title} (saved ${b.updated})`).join(", ") : "No saved books yet."}
      </p>
      <div className="ms-c-actions">
        <form action={action} className="ms-c-row">
          <input type="hidden" name="id" value={c.id} />
          <input name="password" aria-label={`New password for ${c.name}`} placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required autoComplete="new-password" />
          <button type="button" className="button button-secondary" onClick={() => setPassword(makePassword())}>Make one</button>
          <button type="submit" className="button button-secondary" disabled={pending}>{pending ? "Saving…" : "Change password"}</button>
        </form>
        <form action={setAccess}>
          <input type="hidden" name="id" value={c.id} />
          {c.active ? <button type="submit" className="button button-secondary">Turn access off</button>
            : <><input type="hidden" name="active" value="on" /><button type="submit" className="button button-secondary">Turn access on</button></>}
        </form>
      </div>
      {state.error && <p className="form-note-error text-sm-normal" role="alert">{state.error}</p>}
      {state.done && <p className="ms-c-done text-sm-normal" role="status">{state.done}</p>}
    </article>
  );
}
