import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { AppBootSkeleton } from './AppLoader';

global.IS_REACT_ACT_ENVIRONMENT = true;

function renderBoot() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(<AppBootSkeleton />));
  const labels = [...el.querySelectorAll('[role="status"]')].map((n) => n.getAttribute('aria-label'));
  act(() => root.unmount());
  el.remove();
  return labels;
}

afterEach(() => localStorage.clear());

test('client accounts boot into the support skeleton', () => {
  localStorage.setItem('user', JSON.stringify({ id: 'c1', roles: ['client'] }));
  const labels = renderBoot();
  expect(labels).toContain('Loading support');
  expect(labels).not.toContain('Loading workspace');
});

test('workspace users still boot into the workspace skeleton', () => {
  localStorage.setItem('user', JSON.stringify({ id: 'u1', roles: ['admin'] }));
  const labels = renderBoot();
  expect(labels).toContain('Loading workspace');
  expect(labels).not.toContain('Loading support');
});

test('first-time visitors get a plain frame', () => {
  expect(renderBoot()).toEqual(['Loading']);
});
