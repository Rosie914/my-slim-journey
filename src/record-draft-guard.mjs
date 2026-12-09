// Shared, read-only guard for unsaved weight and activity forms.
const fields = Object.freeze({
  weight: ['weight_kg', 'body_fat_pct', 'notes'],
  activity: ['activity_type', 'calories_burned', 'steps', 'notes']
});
export function hasRecordDraft(form, kind) {
  if (!form || !Object.hasOwn(fields, kind)) throw new TypeError('Invalid record form');
  if (form.dataset?.editId) return true;
  const elements = form.elements;
  if (fields[kind].some(name => {
    const field = elements?.[name];
    return Boolean(field?.validity?.badInput) || String(field?.value ?? '').trim() !== '';
  })) return true;
  if (kind === 'activity') {
    // Hidden input value assignment also changes its defaultValue in browsers.
    const duration = elements?.duration_minutes;
    if (duration && String(duration.value ?? '') !== '30') return true;
  }
  return false;
}
// No mutation or confirmation for a pristine form. A declined confirmation
// must leave the form, wheel and selected date untouched.
export function allowRecordReplace(form, kind, confirmDiscard, message) {
  if (!hasRecordDraft(form, kind)) return true;
  return typeof confirmDiscard === 'function' && confirmDiscard(message) === true;
}
