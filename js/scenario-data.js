// Per gli scenari raccolti, usare createdAt (ISO 8601 con fuso) oppure day (YYYY-MM-DD, data locale).
const SCENARIO_RECORDS_ARE_EXAMPLES = true;
const SCENARIO_RECORDS = [
  { id: 'TCI-004', salute: 4, economia: 4, energia: 4, ambiente: 4 },
  { id: 'TCI-011', salute: 3, economia: 2, energia: 3, ambiente: 4 },
  { id: 'TCI-018', salute: 2, economia: 1, energia: 2, ambiente: 3 },
  { id: 'TCI-024', salute: 4, economia: 3, energia: 3, ambiente: 4 },
  { id: 'TCI-033', salute: 2, economia: 1, energia: 2, ambiente: 1 },
  { id: 'TCI-039', salute: 3, economia: 4, energia: 2, ambiente: 3 },
  { id: 'TCI-042', salute: 1, economia: 2, energia: 1, ambiente: 2 },
  { id: 'TCI-051', salute: 4, economia: 3, energia: 4, ambiente: 3 },
  { id: 'TCI-058', salute: 3, economia: 3, energia: 2, ambiente: 4 },
  { id: 'TCI-067', salute: 2, economia: 3, energia: 3, ambiente: 3 },
  { id: 'TCI-074', salute: 2, economia: 4, energia: 3, ambiente: 3 },
  { id: 'TCI-081', salute: 1, economia: 1, energia: 2, ambiente: 1 },
  { id: 'TCI-089', salute: 4, economia: 2, energia: 4, ambiente: 4 },
  { id: 'TCI-095', salute: 3, economia: 2, energia: 3, ambiente: 2 },
  { id: 'TCI-102', salute: 2, economia: 3, energia: 2, ambiente: 3 },
  { id: 'TCI-114', salute: 4, economia: 4, energia: 3, ambiente: 4 },
  { id: 'TCI-120', salute: 2, economia: 1, energia: 3, ambiente: 2 },
  { id: 'TCI-128', salute: 3, economia: 3, energia: 4, ambiente: 3 }
];

const scenarioDayFormatter = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const scenarioTimestampFormatter = new Intl.DateTimeFormat('it-IT', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Europe/Rome',
});

function scenarioOccurrence(record) {
  const { createdAt } = record;
  const timestamp = new Date(/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(createdAt) ? createdAt : NaN);
  if (Number.isNaN(timestamp.getTime())) return { day: record.day || '', time: '' };
  const local = Object.fromEntries(
    scenarioTimestampFormatter.formatToParts(timestamp).map(({ type, value }) => [type, value])
  );
  return { day: `${local.year}-${local.month}-${local.day}`, time: `${local.hour}:${local.minute}` };
}

function formatScenarioDay(day) {
  return scenarioDayFormatter.format(new Date(`${day}T00:00:00Z`));
}
