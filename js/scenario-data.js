const SCENARIO_TYPES = [
  { name: 'Rassicurante', min: 4, max: 5 },
  { name: 'Moderato', min: 6, max: 8 },
  { name: 'Critico', min: 9, max: 12 },
  { name: 'Estremo', min: 13, max: 16 },
];

function classifyScenario({ salute, economia, energia, ambiente }) {
  const total = salute + economia + energia + ambiente;
  const { name } = SCENARIO_TYPES.find(({ max }) => total <= max);
  return { total, type: name };
}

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
  { id: 'TCI-128', salute: 3, economia: 3, energia: 4, ambiente: 3 },
  { id: 'TCI-136', salute: 4, economia: 4, energia: 4, ambiente: 4 },
  { id: 'TCI-142', salute: 2, economia: 3, energia: 3, ambiente: 3 },
  { id: 'TCI-149', salute: 2, economia: 1, energia: 2, ambiente: 1 },
  { id: 'TCI-155', salute: 4, economia: 1, energia: 1, ambiente: 2 },
  { id: 'TCI-161', salute: 1, economia: 4, energia: 2, ambiente: 4 },
  { id: 'TCI-168', salute: 1, economia: 2, energia: 4, ambiente: 1 },
  { id: 'TCI-174', salute: 4, economia: 4, energia: 4, ambiente: 4 },
  { id: 'TCI-181', salute: 2, economia: 3, energia: 3, ambiente: 3 },
  { id: 'TCI-182', salute: 1, economia: 1, energia: 1, ambiente: 4 },
  { id: 'TCI-183', salute: 1, economia: 2, energia: 2, ambiente: 4 },
  { id: 'TCI-184', salute: 1, economia: 3, energia: 4, ambiente: 4 },
  { id: 'TCI-185', salute: 1, economia: 4, energia: 3, ambiente: 4 },
  { id: 'TCI-186', salute: 1, economia: 1, energia: 4, ambiente: 4 },
  { id: 'TCI-187', salute: 2, economia: 1, energia: 3, ambiente: 4 },
  { id: 'TCI-188', salute: 2, economia: 2, energia: 1, ambiente: 4 },
  { id: 'TCI-189', salute: 2, economia: 3, energia: 2, ambiente: 4 },
  { id: 'TCI-190', salute: 2, economia: 4, energia: 4, ambiente: 4 },
  { id: 'TCI-191', salute: 2, economia: 4, energia: 1, ambiente: 4 },
  { id: 'TCI-192', salute: 3, economia: 1, energia: 2, ambiente: 4 },
  { id: 'TCI-193', salute: 3, economia: 2, energia: 4, ambiente: 4 },
  { id: 'TCI-194', salute: 3, economia: 3, energia: 1, ambiente: 4 },
  { id: 'TCI-195', salute: 3, economia: 4, energia: 3, ambiente: 4 },
  { id: 'TCI-196', salute: 3, economia: 1, energia: 4, ambiente: 4 },
  { id: 'TCI-197', salute: 4, economia: 1, energia: 4, ambiente: 4 },
  { id: 'TCI-198', salute: 4, economia: 2, energia: 3, ambiente: 4 },
  { id: 'TCI-199', salute: 4, economia: 3, energia: 1, ambiente: 4 },
  { id: 'TCI-200', salute: 4, economia: 4, energia: 2, ambiente: 4 },
  { id: 'TCI-201', salute: 4, economia: 3, energia: 4, ambiente: 4 }
].map(record => ({ ...record, ...classifyScenario(record) }));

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
