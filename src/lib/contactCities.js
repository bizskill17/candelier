// Match the server's city comparison while preserving a readable display name.
export function contactCityName(value) {
  return String(value ?? '').replace(/[\u200B\uFEFF]/gu, '').replace(/[\p{Z}\s\u0085]+/gu, ' ').trim();
}

export function contactCityOptions(values) {
  const cities = new Map();
  for (const value of values) {
    const name = contactCityName(value);
    if (name && !cities.has(name.toLowerCase())) cities.set(name.toLowerCase(), name);
  }
  return [...cities.values()].sort((a, b) => a.localeCompare(b)).map(name => ({ value: name, label: name }));
}
