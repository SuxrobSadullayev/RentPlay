/** "Kod {phone} raqamiga yuborildi" + {phone: "+998..."} → tayyor matn. */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
