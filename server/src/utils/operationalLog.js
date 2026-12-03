function event(level, name, fields = {}) {
  if (process.env.NODE_ENV === 'test') return;
  const output = JSON.stringify({ at: new Date().toISOString(), level, event: name, ...fields });
  if (level === 'error' || level === 'warn') console.error(output);
  else console.log(output);
}

module.exports = { event };
