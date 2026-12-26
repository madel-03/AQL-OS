import { localDate } from '../lib/regional';

// Keep native calendar, keyboard entry and constraint validation while editing.
export default function RegionalInput({ en, type, value, ...props }) {
  const timed = type === 'datetime-local';
  return <span className="regional-input" dir="ltr">
    <input {...props} type={type} lang={en ? 'en-GB' : 'ar-SA'} value={value} />
    <span aria-hidden="true">{value ? localDate(timed ? value : value + 'T00:00:00', en, timed)
      : en ? (timed ? 'dd/mm/yyyy · hh:mm' : 'dd/mm/yyyy') : (timed ? 'يوم / شهر / سنة · الوقت' : 'يوم / شهر / سنة')}</span>
  </span>;
}
