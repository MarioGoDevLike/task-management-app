import { parseUnreadCount } from './googleChat';

test.each([
  ['Chat', 0],
  ['Chat (3)', 3],
  ['Google Chat (12)', 12],
  ['(99+) Chat', 99],
  ['Chat - 5 unread messages', 5],
  ['', 0],
  [undefined, 0],
])('parseUnreadCount(%p) is %p', (title, expected) => {
  expect(parseUnreadCount(title)).toBe(expected);
});
