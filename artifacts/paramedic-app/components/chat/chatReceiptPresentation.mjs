export function getChatReceiptStatus(readerCount, recipientCount, translate) {
  const count = Number.isInteger(readerCount) && readerCount > 0 ? readerCount : 0;
  const recipients = Number.isInteger(recipientCount) && recipientCount > 0 ? recipientCount : 1;
  const fullyRead = count >= recipients;
  const partiallyRead = count > 0 && !fullyRead;
  return {
    label: partiallyRead ? `${translate('seenBy')} ${count}` : null,
    glyph: fullyRead ? '✓✓' : '✓',
    fullyRead,
    accessibilityLabel: partiallyRead || fullyRead
      ? `${translate('sent')}, ${translate('seenBy')} ${count}`
      : translate('sent'),
  };
}
