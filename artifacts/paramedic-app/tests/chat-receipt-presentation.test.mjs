import assert from 'node:assert/strict';
import test from 'node:test';

import { getChatReceiptStatus } from '../components/chat/chatReceiptPresentation.mjs';

const translate = (key) => ({ sent: 'Sent', seenBy: 'Seen by' })[key];

test('sent outgoing message exposes a single check and an accessible sent label', () => {
  assert.deepEqual(getChatReceiptStatus(0, 3, translate), {
    label: null,
    glyph: '✓',
    fullyRead: false,
    accessibilityLabel: 'Sent',
  });
});

test('partial group reads show the reader count without claiming everyone read it', () => {
  assert.deepEqual(getChatReceiptStatus(1, 3, translate), {
    label: 'Seen by 1',
    glyph: '✓',
    fullyRead: false,
    accessibilityLabel: 'Sent, Seen by 1',
  });
});

test('all recipient reads expose double checks and an accessible count', () => {
  assert.deepEqual(getChatReceiptStatus(2, 2, translate), {
    label: null,
    glyph: '✓✓',
    fullyRead: true,
    accessibilityLabel: 'Sent, Seen by 2',
  });
});
