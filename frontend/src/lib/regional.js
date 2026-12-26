export function currencyFor(zone, locale) {
  const regions = { Riyadh:'SAR', Dubai:'AED', Kuwait:'KWD', Bahrain:'BHD', Muscat:'OMR', Qatar:'QAR', Cairo:'EGP', Amman:'JOD', London:'GBP', Tokyo:'JPY', Baghdad:'IQD' };
  const country = new Intl.Locale(locale).region;
  return regions[zone?.split('/').at(-1)] || ({SA:'SAR',AE:'AED',GB:'GBP',CA:'CAD',AU:'AUD',EG:'EGP',IN:'INR',JP:'JPY',US:'USD'})[country] || (zone?.startsWith('Europe/') ? 'EUR' : 'USD');
}
export const localDate = (value, en, time = false) => new Intl.DateTimeFormat(en ? 'en-GB' : 'ar-SA-u-ca-gregory-nu-latn', {
  day:'2-digit', month:'2-digit', year:'numeric', ...(time ? {hour:'2-digit',minute:'2-digit'} : {})
}).format(new Date(value));
