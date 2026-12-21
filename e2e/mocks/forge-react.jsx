// Local Playwright harness stand-in for @forge/react (UI Kit).
//
// This is NOT Atlassian UI Kit and renders nothing like it visually.
// Each component maps to plain semantic DOM (real <button>, headings,
// sections with accessible names) so Playwright can drive the REAL
// src/frontend/index.jsx the way a user drives the panel: read the
// heading, click the button, read the verdict banner. What is under
// test is the frontend's own logic and text; what is mocked is only
// the Forge rendering surface. Live Atlassian rendering is proven by
// the dated live evidence in docs/EVIDENCE.md, never by this harness.
import React from 'react';
import { createRoot } from 'react-dom/client';

export function Button({ children, onClick, isDisabled, appearance }) {
  return (
    <button type="button" onClick={onClick} disabled={Boolean(isDisabled)} data-appearance={appearance ?? 'default'}>
      {children}
    </button>
  );
}

export function Text({ children, weight }) {
  return <p style={weight === 'bold' ? { fontWeight: 700 } : undefined}>{children}</p>;
}

export function Heading({ as: Tag = 'h2', children }) {
  return <Tag>{children}</Tag>;
}

export function Lozenge({ children, appearance, isBold }) {
  return (
    <span data-lozenge={appearance ?? 'default'} style={isBold ? { fontWeight: 700 } : undefined}>
      {children}
    </span>
  );
}

// SectionMessage carries the loudest states (verdict banner, gate
// outcome). Rendered as a named region so tests assert on the exact
// banner title a user reads, e.g. role=region name="Verdict: HOLD".
export function SectionMessage({ appearance, title, children }) {
  return (
    <section role="region" aria-label={title} data-appearance={appearance ?? 'information'}>
      <h4>{title}</h4>
      {children}
    </section>
  );
}

export function Stack({ children }) {
  return <div>{children}</div>;
}

export function Inline({ children }) {
  return <div>{children}</div>;
}

export function Code({ children }) {
  return <code>{children}</code>;
}

export function EmptyState({ header, description }) {
  return (
    <section role="region" aria-label={header}>
      <h3>{header}</h3>
      <p>{description}</p>
    </section>
  );
}

export function Spinner({ label }) {
  return <span role="status" aria-label={label} />;
}

// ForgeReconciler.render(<App />) in the real frontend mounts into the
// Forge iframe; here it mounts into the harness page's #root.
const ForgeReconciler = {
  render(element) {
    createRoot(document.getElementById('root')).render(element);
  },
};

export default ForgeReconciler;
